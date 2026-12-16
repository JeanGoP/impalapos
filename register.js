const maxAmount = BigInt(Number.MAX_SAFE_INTEGER);
const secondsPerDay = 86400;
const bogotaDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Bogota',
  calendar: 'iso8601',
  era: 'short',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function localDateParts(instant) {
  const parts = Object.fromEntries(bogotaDate.formatToParts(instant).map(({ type, value }) => [type, value]));
  const year = Number(parts.year);
  return { year: parts.era === 'BC' ? 1 - year : year, month: parts.month, day: parts.day };
}

function businessDateAt(instant) {
  const { year, month, day } = localDateParts(instant);
  return `${String(year).padStart(4, '0')}-${month}-${day}`;
}

function dateKey(year, month, day) {
  return year * 10000 + Number(month) * 100 + Number(day);
}

function startOfBusinessDay(utcMidnight) {
  const date = new Date(utcMidnight * 1000);
  const wanted = dateKey(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
  let first = utcMidnight - secondsPerDay;
  let last = utcMidnight + secondsPerDay;

  // Find the first UTC second on the local date, including across offset changes.
  while (first < last) {
    const candidate = Math.floor((first + last) / 2);
    const { year, month, day } = localDateParts(candidate * 1000);
    if (dateKey(year, month, day) < wanted) first = candidate + 1;
    else last = candidate;
  }
  return first;
}

function businessDayRange(date) {
  const utcMidnight = Date.parse(`${date}T00:00:00.000Z`) / 1000;
  return { start: startOfBusinessDay(utcMidnight), end: startOfBusinessDay(utcMidnight + secondsPerDay) };
}

function prepareRegister(db, RequestError) {
  function requireDate(value) {
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= '0001-01-01') {
      const instant = new Date(`${value}T00:00:00.000Z`);
      if (Number.isFinite(instant.getTime()) && instant.toISOString().slice(0, 10) === value) return value;
    }
    throw new RequestError(400, 'Indica una fecha válida en formato AAAA-MM-DD.');
  }

  function requireCash(value, label) {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new RequestError(400, `${label} debe ser un valor entero no negativo en pesos.`);
    }
    return value;
  }

  function checkedNumber(value, message = 'Las cifras del informe superan el límite permitido.') {
    if (value < -maxAmount || value > maxAmount) throw new RequestError(409, message);
    return Number(value);
  }

  const closureByDate = db.prepare(`
    SELECT date, closed_at AS closedAt, initial_cash AS initialCash, cash_sales AS cashSales,
      expected_cash AS expectedCash, counted_cash AS countedCash, difference
    FROM register_closures WHERE date = ?
  `);
  const insertClosure = db.prepare(`
    INSERT INTO register_closures (date, closed_at, initial_cash, cash_sales, expected_cash, counted_cash, difference)
    VALUES (@date, @closedAt, @initialCash, @cashSales, @expectedCash, @countedCash, @difference)
  `);

  const salesRange = 'unixepoch(sales.created_at) >= @start AND unixepoch(sales.created_at) < @end';
  const salesForDay = db.prepare(`SELECT id, method, total FROM sales WHERE ${salesRange}`).safeIntegers();
  const cashSalesForDay = db.prepare(`SELECT total FROM sales WHERE ${salesRange} AND method = 'efectivo'`).safeIntegers();
  const linesForDay = db.prepare(`
    SELECT sale_lines.sale_id AS saleId, products.id AS productId, products.name,
      sale_lines.size, sale_lines.quantity, sale_lines.subtotal, sale_lines.cost_subtotal AS costSubtotal
    FROM sales
    JOIN sale_lines ON sale_lines.sale_id = sales.id
    JOIN products ON products.id = sale_lines.product_id
    WHERE ${salesRange}
  `).safeIntegers();
  const lowStock = db.prepare(`
    SELECT id, name, sku, stock FROM products WHERE stock <= 12 ORDER BY stock, name, id LIMIT 10
  `);

  const report = db.transaction((requestedDate) => {
    const businessDate = businessDateAt(new Date());
    const date = requestedDate === undefined ? businessDate : requireDate(requestedDate);
    const range = businessDayRange(date);
    const sales = salesForDay.all(range);
    const payments = { efectivo: 0n, tarjeta: 0n, transferencia: 0n };
    let totalSales = 0n;
    for (const sale of sales) {
      payments[sale.method] += sale.total;
      totalSales += sale.total;
    }

    const salesWithoutLines = new Set(sales.map(({ id }) => id));
    const incompleteSales = new Set();
    const products = new Map();
    let totalCost = 0n;
    for (const line of linesForDay.iterate(range)) {
      salesWithoutLines.delete(line.saleId);
      if (line.costSubtotal === null) incompleteSales.add(line.saleId);
      else totalCost += line.costSubtotal;

      if (!products.has(line.productId)) {
        products.set(line.productId, { name: line.name, units: 0n, totalSales: 0n });
      }
      const product = products.get(line.productId);
      product.units += line.size * line.quantity;
      product.totalSales += line.subtotal;
    }

    const salesWithoutCost = incompleteSales.size + salesWithoutLines.size;
    const topProducts = [...products.values()].map(({ name, units, totalSales }) => ({
      name,
      units: checkedNumber(units),
      totalSales: checkedNumber(totalSales),
    })).sort((a, b) => b.units - a.units || b.totalSales - a.totalSales || a.name.localeCompare(b.name)).slice(0, 10);

    return {
      date,
      businessDate,
      salesCount: sales.length,
      totalSales: checkedNumber(totalSales),
      payments: Object.fromEntries(Object.entries(payments).map(([method, amount]) => [method, checkedNumber(amount)])),
      grossProfit: salesWithoutCost ? null : checkedNumber(totalSales - totalCost),
      salesWithoutCost,
      topProducts,
      lowStock: lowStock.all(),
      closure: closureByDate.get(date) ?? null,
    };
  });

  function status() {
    const businessDate = businessDateAt(new Date());
    return { businessDate, closure: closureByDate.get(businessDate) ?? null };
  }

  const close = db.transaction((input) => {
    const date = requireDate(input.date);
    const initialCash = requireCash(input.initialCash, 'La base de caja');
    const countedCash = requireCash(input.countedCash, 'El efectivo contado');
    const expectedCashSales = requireCash(input.expectedCashSales, 'Las ventas esperadas en efectivo');
    const previous = closureByDate.get(date);
    if (previous) {
      if (previous.initialCash === initialCash && previous.countedCash === countedCash && previous.cashSales === expectedCashSales) {
        return previous;
      }
      throw new RequestError(409, 'La caja de esta fecha ya se cerró con otros valores.');
    }

    const now = new Date();
    if (date !== businessDateAt(now)) throw new RequestError(409, 'Solo puedes cerrar la caja del día actual.');
    let cashTotal = 0n;
    for (const { total } of cashSalesForDay.iterate(businessDayRange(date))) cashTotal += total;
    if (cashTotal !== BigInt(expectedCashSales)) {
      throw new RequestError(409, 'Las ventas en efectivo cambiaron. Actualiza el informe antes de cerrar la caja.');
    }
    const cashSales = expectedCashSales;
    const expectedCash = checkedNumber(BigInt(initialCash) + cashTotal, 'El efectivo esperado supera el límite permitido.');
    const closure = { date, closedAt: now.toISOString(), initialCash, cashSales, expectedCash, countedCash, difference: countedCash - expectedCash };
    insertClosure.run(closure);
    return closure;
  });

  function requireOpen(instant = new Date()) {
    if (closureByDate.get(businessDateAt(instant))) {
      throw new RequestError(409, 'La caja del día está cerrada.');
    }
  }

  return { report, status, close: close.immediate, requireOpen };
}

module.exports = { prepareRegister };
