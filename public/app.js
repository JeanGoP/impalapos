'use strict';

const paymentMethods = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia' };
const pages = { caja: 'Punto de venta', inventario: 'Inventario', entradas: 'Entradas de mercancía', proveedores: 'Proveedores', ventas: 'Historial de ventas', informes: 'Informes de caja' };
const demoPhotoNames = [
  'Aguardiente Antioqueño', 'Ron Medellín Añejo', 'Old Parr 12 años', 'Club Colombia Dorada',
  'Absolut Original', 'José Cuervo Especial', 'Whisky Buchanan’s Deluxe', 'Cerveza Corona Extra',
];
const cartagenaPhotoSkus = ['CE-AG-330', 'CE-AL-330', 'CE-PO-330', 'CE-CO-175', 'CE-HE-330', 'AG-AM-750', 'RO-VC-750', 'WH-JW-700'];
const photoTypes = ['image/jpeg', 'image/png', 'image/webp'];
const maxPhotoBytes = 5 * 1024 * 1024;
const currency = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
const timeZone = 'America/Bogota';
const dateFormat = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short', timeZone });
const state = {
  page: '', products: [], productsStatus: 'loading', category: '', sales: [], salesStatus: 'loading', cart: new Map(),
  receipts: [], receiptsStatus: 'loading', receiptDraft: [], receiptAttempt: null, receiptBusy: false,
  register: null, dailyReport: null,
  suppliers: [], suppliersStatus: 'loading',
};

const icons = {
  'arrow-right': '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  basket: '<path d="M3 8h18l-2 12H5L3 8Zm4 0 4-5m6 5-4-5m-4 9 1 4m5-4-1 4"/>',
  bottle: '<path d="M10 2h4m-3 0v6l-3 3a2 2 0 0 0-.6 1.4V20a2 2 0 0 0 2 2h5.2a2 2 0 0 0 2-2v-7.6A2 2 0 0 0 16 11l-3-3V2M8 14h8m-8 4h8"/>',
  boxes: '<path d="M3 9.5 7.5 7l4.5 2.5v5L7.5 17 3 14.5v-5Zm9 0L16.5 7 21 9.5v5L16.5 17 12 14.5m-9-5L7.5 12v5m4.5-7.5L7.5 12m4.5-2.5 4.5 2.5v5M21 9.5 16.5 12m-9-5V5L12 2.5 16.5 5v2M8 5.2 12 7.5l4-2.3M12 7.5v2"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4m8-4v4M3 10h18"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  delivery: '<path d="M2 6h13v11H2zM15 9h3l4 4v4h-7"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  minus: '<path d="M5 12h14"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  receipt: '<path d="M5 3h14v18l-3-2-4 2-4-2-3 2V3Zm4 5h6m-6 4h6m-6 4h3"/>',
  report: '<path d="M4 3v17h17M8 15v-4m5 4V7m5 8V4"/>',
  register: '<rect x="3" y="11" width="18" height="10" rx="2"/><path d="M7 11V4h10v7m-7-4h4m-6 9h.01M12 16h.01M16 16h.01"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',
  store: '<path d="M3 10 5 4h14l2 6a2.5 2.5 0 0 1-4.5 1.5 2.7 2.7 0 0 1-4.5 0 2.7 2.7 0 0 1-4.5 0A2.5 2.5 0 0 1 3 10Zm2 3v7h14v-7m-5 7v-5h-4v5"/>',
  suppliers: '<circle cx="9" cy="7" r="3"/><path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2H3Zm13-16a3 3 0 0 1 0 6m2 4a4 4 0 0 1 3 4v2h-3"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/>',
  wallet: '<path d="M20 8V6a2 2 0 0 0-2-2H6a3 3 0 0 0 0 6h14a1 1 0 0 1 1 1v7a2 2 0 0 1-2 2H6a3 3 0 0 1-3-3V7m18 6h-5v4h5"/>',
};

const select = (selector) => document.querySelector(selector);
const dialog = select('#dialog');
const cart = select('#cart');
const mobileCartButton = select('#mobile-cart-button');
const sidebar = select('.sidebar');
const menuToggle = select('.menu-toggle');
const formatMoney = (amount) => currency.format(amount);
const formatRecordedCost = (amount) => Number.isSafeInteger(amount) ? formatMoney(amount) : 'Sin costo completo';
const labelFor = (size) => size === 1 ? 'Unidad' : `Caja de ${size}`;
const unitsLabel = (units) => `${units} ${units === 1 ? 'unidad' : 'unidades'}`;
const countLabel = (count) => `${count} ${count === 1 ? 'producto' : 'productos'}`;
const normalize = (value) => value.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').trim();
const findProduct = (id) => state.products.find((product) => product.id === id);
const sizesFor = (product) => Object.keys(product.prices).map(Number).sort((a, b) => a - b);
const categories = () => [...new Set(state.products.map((product) => product.category))];
const saleCode = (id) => `#${id.slice(0, 8).toUpperCase()}`;

function escape(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function icon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
}

async function request(path, method = 'GET', data) {
  const response = await fetch(`/api${path}`, data === undefined ? { method } : {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error || 'No se pudo completar la operación.'), { status: response.status });
  return result;
}

function setConnection(status) {
  const indicator = select('#connection');
  indicator.classList.toggle('is-online', status === 'ready');
  indicator.classList.toggle('is-offline', status === 'error');
  indicator.lastElementChild.textContent = { ready: 'Caja conectada', error: 'Sin conexión', loading: 'Conectando' }[status];
}

let productLoad = 0;
async function loadProducts() {
  const loading = ++productLoad;
  if (state.productsStatus === 'error') {
    state.productsStatus = 'loading';
    renderProducts();
  }
  try {
    const products = await request('/products');
    if (loading !== productLoad) return;
    state.products = products;
    state.productsStatus = 'ready';
  } catch {
    if (loading !== productLoad) return;
    state.productsStatus = 'error';
  }
  if (state.category && !categories().includes(state.category)) state.category = '';
  setConnection(state.productsStatus);
  renderProducts();
}

async function loadSales() {
  state.salesStatus = 'loading';
  renderSales();
  try {
    state.sales = await request('/sales');
    state.salesStatus = 'ready';
  } catch {
    state.salesStatus = 'error';
  }
  renderSales();
}

let registerLoad = 0;
async function loadRegisterStatus() {
  const loading = ++registerLoad;
  try {
    const register = await request('/register');
    if (loading !== registerLoad) return;
    state.register = register;
    renderCart();
  } catch {
    // The server verifies that the register is open when it records a sale.
  }
}

let reportLoad = 0;
async function loadDailyReport(date = '') {
  const loading = ++reportLoad;
  const target = select('#daily-report');
  target.innerHTML = emptyState('report', 'Cargando informe…');
  try {
    const report = await request('/reports/daily' + (date ? `?date=${encodeURIComponent(date)}` : ''));
    if (loading !== reportLoad) return;
    const dateInput = select('#report-date');
    dateInput.max = report.businessDate;
    dateInput.value = report.date;
    state.dailyReport = report;
    renderDailyReport(report);
    return report;
  } catch (error) {
    if (loading !== reportLoad) return;
    state.dailyReport = null;
    target.innerHTML = emptyState('report', 'No se pudo cargar el informe', escape(error.message), 'retry-report');
  }
}

function renderDailyReport(report) {
  const { closure, payments, salesCount, totalSales, grossProfit, salesWithoutCost, topProducts, lowStock } = report;
  const moneyRow = (label, amount) => `<div><dt>${label}</dt><dd>${formatMoney(amount)}</dd></div>`;
  const saleCostNote = salesWithoutCost
    ? `<small class="form-help">${salesWithoutCost} ${salesWithoutCost === 1 ? 'venta sin costo completo' : 'ventas sin costo completo'}.</small>` : '';
  const closingDetails = closure ? `
    <p class="form-help">Cerrada el ${dateFormat.format(new Date(closure.closedAt))}</p>
    <dl>${moneyRow('Fondo inicial', closure.initialCash)}${moneyRow('Ventas en efectivo', closure.cashSales)}
    ${moneyRow('Efectivo esperado', closure.expectedCash)}${moneyRow('Efectivo contado', closure.countedCash)}
    ${moneyRow('Diferencia', closure.difference)}</dl>`
    : report.date === report.businessDate
      ? `<p class="form-help">Caja abierta</p><button type="button" class="primary-button" data-action="close-register">${icon('check')}Cerrar caja</button>`
      : '<p class="form-help">Sin cierre registrado.</p>';
  select('#daily-report').innerHTML = `
    <dl class="report-stats">
      <div class="record-panel report-card"><dt>Ventas del día</dt><dd>${formatMoney(totalSales)}</dd></div>
      <div class="record-panel report-card"><dt>Transacciones</dt><dd>${salesCount}</dd></div>
      <div class="record-panel report-card"><dt>Utilidad bruta</dt><dd>${formatRecordedCost(grossProfit)}${saleCostNote}</dd></div>
    </dl>
    <div class="report-grid">
      <section class="record-panel report-card"><h2>Medios de pago</h2><dl>
        ${Object.entries(paymentMethods).map(([method, label]) => moneyRow(label, payments[method])).join('')}
      </dl></section>
      <section class="record-panel report-card"><h2>Cierre de caja</h2>${closingDetails}</section>
      <section class="record-panel report-card"><h2>Productos más vendidos</h2>
        ${topProducts.length ? `<ul class="report-list">${topProducts.map((product) => `<li>
          <span>${escape(product.name)}<small>${unitsLabel(product.units)}</small></span><strong>${formatMoney(product.totalSales)}</strong>
        </li>`).join('')}</ul>` : '<p class="form-help">No hubo ventas en esta fecha.</p>'}
      </section>
      <section class="record-panel report-card"><h2>Existencias bajas</h2><p class="form-help">Inventario actual</p>
        ${lowStock.length ? `<ul class="report-list">${lowStock.map((product) => `<li>
          <span>${escape(product.name)}<small>${escape(product.sku)}</small></span><strong>${unitsLabel(product.stock)}</strong>
        </li>`).join('')}</ul>` : '<p class="form-help">Sin productos con 12 unidades o menos.</p>'}
      </section>
    </div>`;
}

function closeRegister() {
  const report = state.dailyReport;
  if (!report || report.closure || report.date !== report.businessDate) return;
  let cashSales = report.payments.efectivo;
  const form = showDialog('Cerrar caja', 'Al confirmar el cierre, podrás volver a vender el día siguiente.', `
    <div class="form-row">
      <label class="form-field"><span>Fondo inicial (COP)</span><input name="initialCash" type="number" min="0" step="1" value="0" required></label>
      <label class="form-field"><span>Efectivo contado (COP)</span><input name="countedCash" type="number" min="0" step="1" required autofocus></label>
    </div>
    <p class="receipt-cash"><span>Ventas en efectivo</span><strong id="closing-sales"></strong></p>
    <div class="dialog-total"><span>Efectivo esperado</span><strong id="closing-expected"></strong></div>
    <p class="receipt-cash"><span>Diferencia</span><strong id="closing-difference"></strong></p>
  `, `${cancelButton}${submitButton('Confirmar cierre')}`, async (form) => {
    const initialCash = form.elements.initialCash.valueAsNumber;
    const countedCash = form.elements.countedCash.valueAsNumber;
    if (![initialCash, countedCash, initialCash + cashSales].every(Number.isSafeInteger)) {
      formError(form, 'Revisa los valores de efectivo y del fondo inicial.');
      return;
    }
    setBusy(form, true);
    formError(form);
    try {
      const closure = await request('/register/close', 'POST', { date: report.date, initialCash, countedCash, expectedCashSales: cashSales });
      ++registerLoad;
      state.register = { businessDate: report.businessDate, closure };
      renderCart();
      dialog.close();
      toast('Caja cerrada.');
      await loadDailyReport(report.date);
    } catch (error) {
      let updated;
      if (error.status === 409) updated = await loadDailyReport(report.date);
      setBusy(form, false);
      formError(form, error.message);
      if (updated?.closure || (updated && updated.date !== updated.businessDate)) {
        form.querySelector('[type="submit"]').disabled = true;
      } else if (updated) {
        cashSales = updated.payments.efectivo;
        updateCashPreview();
      }
    }
  });

  function updateCashPreview() {
    const initialCash = form.elements.initialCash.valueAsNumber;
    const countedCash = form.elements.countedCash.valueAsNumber;
    const expected = initialCash + cashSales;
    select('#closing-sales').textContent = formatMoney(cashSales);
    select('#closing-expected').textContent = Number.isSafeInteger(expected) ? formatMoney(expected) : '—';
    select('#closing-difference').textContent = Number.isSafeInteger(expected) && Number.isSafeInteger(countedCash)
      ? formatMoney(countedCash - expected) : '—';
  }
  form.addEventListener('input', updateCashPreview);
  updateCashPreview();
}

let receiptLoad = 0;
async function loadReceipts() {
  const loading = ++receiptLoad;
  state.receiptsStatus = 'loading';
  renderReceiptHistory();
  try {
    const receipts = await request('/receipts');
    if (loading !== receiptLoad) return;
    state.receipts = receipts;
    state.receiptsStatus = 'ready';
  } catch {
    if (loading !== receiptLoad) return;
    state.receiptsStatus = 'error';
  }
  renderReceiptHistory();
}

let supplierLoad = 0;
async function loadSuppliers() {
  const loading = ++supplierLoad;
  if (state.suppliersStatus !== 'ready') {
    state.suppliersStatus = 'loading';
    renderSuppliers();
    renderReceivingSuppliers();
  }
  try {
    const suppliers = await request('/suppliers');
    if (loading !== supplierLoad) return;
    state.suppliers = suppliers;
    state.suppliersStatus = 'ready';
  } catch {
    if (loading !== supplierLoad) return;
    state.suppliersStatus = 'error';
  }
  renderSuppliers();
  renderReceivingSuppliers();
}

function changePage() {
  closeMobileMenu();
  const destination = location.hash.slice(1);
  const page = Object.hasOwn(pages, destination) ? destination : 'caja';
  if (state.page === page) return;
  const firstVisit = !state.page;
  state.page = page;
  document.title = `${pages[page]} · Impala POS`;
  select('#breadcrumb-page').textContent = pages[page];
  for (const link of document.querySelectorAll('[data-page]')) {
    if (link.dataset.page === page) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  for (const section of document.querySelectorAll('.page')) section.hidden = section.id !== `page-${page}`;
  if (!firstVisit) window.scrollTo(0, 0);
  if (page === 'ventas') loadSales();
  else if (page === 'informes') {
    const requested = select('#report-date').value;
    loadDailyReport(requested === state.dailyReport?.businessDate ? '' : requested);
  } else if (page !== 'proveedores' && !firstVisit) loadProducts();
  if (page === 'caja') loadRegisterStatus();
  if (page === 'entradas') loadReceipts();
  if (page === 'entradas' || page === 'proveedores') loadSuppliers();
}

function closeMobileMenu(restoreFocus = false) {
  if (menuToggle.getAttribute('aria-expanded') !== 'true') return;
  menuToggle.setAttribute('aria-expanded', 'false');
  if (restoreFocus) menuToggle.focus({ preventScroll: true });
}

function closeMenuOutsideSidebar(event) {
  if (!sidebar.contains(event.target)) closeMobileMenu();
}

function emptyState(symbol, title, description, retry) {
  return `<div class="empty-state">${icon(symbol)}<h3>${title}</h3>${description ? `<p>${description}</p>` : ''}${retry ? `<button type="button" class="secondary-button" data-action="${retry}">Reintentar</button>` : ''}</div>`;
}

function productsUnavailable() {
  return state.productsStatus === 'error'
    ? emptyState('boxes', 'No se pudo cargar el inventario', 'Comprueba que Impala POS esté en ejecución.', 'retry-products')
    : emptyState('boxes', 'Cargando inventario…');
}

function stockPill(stock) {
  const status = stock === 0 ? 'empty' : (stock <= 12 ? 'low' : '');
  return `<span class="stock-pill ${status}"><i></i>${stock === 0 ? 'Agotado' : unitsLabel(stock)}</span>`;
}

function catalogPhoto(product) {
  if (product?.sku === 'CE-CO-175') return { url: '/assets/costenita-175.png' };
  const cartagenaIndex = cartagenaPhotoSkus.indexOf(product?.sku);
  if (cartagenaIndex >= 0) {
    return { index: cartagenaIndex, className: cartagenaIndex < 4 ? 'cartagena-photo' : 'cartagena-photo cartagena-bottom' };
  }
  const demoIndex = demoPhotoNames.indexOf(product?.name);
  if (demoIndex >= 0 && product.id === String(demoIndex + 1)) return { index: demoIndex, className: '' };
  return null;
}

function productPicture(product, source = product?.photoUrl, lazy = false) {
  const photo = source === undefined ? catalogPhoto(product) : null;
  const photoUrl = source ?? photo?.url;
  let picture = `<span class="product-placeholder">${icon('bottle')}</span>`;
  if (photoUrl) {
    picture = `<img class="product-uploaded" src="${escape(photoUrl)}" alt="" decoding="async"${lazy ? ' loading="lazy"' : ''}>`;
  } else if (photo) {
    const { index, className } = photo;
    picture = `<span class="product-photo ${className}" style="--photo-x:${(index % 4) * 100 / 3}%;--photo-y:${index < 4 ? 0 : 100}%"></span>`;
  }
  return `<span class="picture-frame" aria-hidden="true">${picture}</span>`;
}

function productVisual(product) {
  const tone = normalize(product.category).replace(/[^a-z]/g, '');
  return `<div class="product-visual tone-${tone}">${productPicture(product, product.photoUrl, true)}</div>`;
}

function productCard(product) {
  const size = sizesFor(product)[0];
  return `<article class="product-card">
    ${productVisual(product)}
    <div class="product-info">
      <p class="product-meta">${escape(product.category)} · ${escape(product.volume)}</p>
      <h3>${escape(product.name)}</h3>
      <div class="product-stock">${stockPill(product.stock)}</div>
      <div class="product-bottom">
        <div class="product-price"><strong>${formatMoney(product.prices[size])}</strong><small>${size === 1 ? 'por unidad' : `por caja de ${size}`}</small></div>
        <button type="button" class="add-product" data-action="choose-product" data-id="${escape(product.id)}" aria-label="Agregar ${escape(product.name)}" ${product.stock < size ? 'disabled' : ''}>${icon('plus')}</button>
      </div>
    </div>
  </article>`;
}

function matchingProducts(search, category = '') {
  const terms = normalize(search).split(/\s+/);
  return state.products.filter((product) => {
    const text = normalize(`${product.name} ${product.sku} ${product.category} ${product.volume}`);
    return (!category || product.category === category) && terms.every((term) => text.includes(term));
  });
}

function renderFilters() {
  select('#category-filters').innerHTML = ['', ...categories()].map((category) => (
    `<button class="filter" type="button" data-action="filter" data-category="${escape(category)}" aria-pressed="${state.category === category}">${escape(category || 'Todos')}</button>`
  )).join('');
}

function renderCatalog() {
  const grid = select('#product-grid');
  const count = select('#catalog-count');
  grid.setAttribute('aria-busy', String(state.productsStatus === 'loading'));
  if (state.productsStatus !== 'ready') {
    count.textContent = '';
    grid.innerHTML = productsUnavailable();
    return;
  }
  const products = matchingProducts(select('#catalog-search').value, state.category);
  count.textContent = countLabel(products.length);
  grid.innerHTML = products.length ? products.map(productCard).join('')
    : emptyState('search', 'No se encontraron productos', 'Prueba con otro nombre, código o categoría.');
}

function recordCell(label, content) {
  return `<td><span class="record-label" aria-hidden="true">${label}</span>${content}</td>`;
}

function renderInventory() {
  const list = select('#inventory-list');
  const count = select('#inventory-count');
  if (state.productsStatus !== 'ready') {
    count.textContent = '';
    list.innerHTML = productsUnavailable();
    return;
  }
  const products = matchingProducts(select('#inventory-search').value);
  count.textContent = countLabel(products.length);
  if (!products.length) {
    list.innerHTML = emptyState('boxes', 'No se encontraron productos', 'Busca otro producto o agrega uno nuevo.');
    return;
  }
  list.innerHTML = `<div class="table-wrap"><table class="data-table" role="table">
    <thead><tr><th scope="col">Producto</th><th scope="col">Categoría</th><th scope="col">Existencias</th><th scope="col">Presentaciones</th><th scope="col" class="actions">Acciones</th></tr></thead>
    <tbody>${products.map((product) => `<tr>
      <td><strong>${escape(product.name)}</strong><small>${escape(product.sku)} · ${escape(product.volume)}</small></td>
      ${recordCell('Categoría', escape(product.category))}
      ${recordCell('Existencias', stockPill(product.stock))}
      ${recordCell('Presentaciones', `<div class="presentation-tags">${sizesFor(product).map((size) => `<span title="${labelFor(size)} · ${formatMoney(product.prices[size])}">${size}</span>`).join('')}</div>`)}
      <td class="actions"><button type="button" class="secondary-button" data-action="adjust-stock" data-id="${escape(product.id)}" aria-label="Ajustar existencias de ${escape(product.name)}">Ajustar</button><button type="button" class="text-button" data-action="edit-product" data-id="${escape(product.id)}" aria-label="Editar ${escape(product.name)}">Editar</button></td>
    </tr>`).join('')}</tbody></table></div>`;
}

function renderSales() {
  const list = select('#sales-list');
  if (state.salesStatus !== 'ready') {
    list.innerHTML = state.salesStatus === 'loading' ? emptyState('receipt', 'Cargando ventas…')
      : emptyState('receipt', 'No se pudieron cargar las ventas', '', 'retry-sales');
    return;
  }
  if (!state.sales.length) {
    list.innerHTML = emptyState('receipt', 'Aún no hay ventas', 'Los cobros registrados aparecerán aquí.');
    return;
  }
  list.innerHTML = `<div class="table-wrap"><table class="data-table" role="table">
    <thead><tr><th scope="col">Venta</th><th scope="col">Fecha y hora</th><th scope="col">Medio de pago</th><th scope="col">Total</th><th scope="col">Utilidad bruta</th><th scope="col" class="actions">Detalle</th></tr></thead>
    <tbody>${state.sales.map((sale) => `<tr><td><strong>${escape(saleCode(sale.id))}</strong></td>
    ${recordCell('Fecha y hora', dateFormat.format(new Date(sale.createdAt)))}
    ${recordCell('Medio de pago', paymentMethods[sale.method])}
    ${recordCell('Total', `<strong>${formatMoney(sale.total)}</strong>`)}
    ${recordCell('Utilidad bruta', `<strong>${formatRecordedCost(sale.grossProfit)}</strong>`)}
    <td class="actions"><button type="button" class="secondary-button" data-action="view-sale" data-id="${escape(sale.id)}" aria-label="Ver venta ${escape(saleCode(sale.id))}">Ver venta</button></td></tr>`).join('')}</tbody>
    </table></div>`;
}

function renderProducts() {
  renderFilters();
  renderCatalog();
  renderInventory();
  renderCart();
  renderReceivingProducts();
}

function renderReceiptHistory() {
  const list = select('#receiving-history');
  if (state.receiptsStatus !== 'ready') {
    list.innerHTML = state.receiptsStatus === 'loading' ? emptyState('delivery', 'Cargando entradas…')
      : emptyState('delivery', 'No se pudieron cargar las entradas', '', 'retry-receipts');
    return;
  }
  if (!state.receipts.length) {
    list.innerHTML = emptyState('delivery', 'Aún no hay entradas registradas');
    return;
  }
  list.innerHTML = `<div class="table-wrap"><table class="data-table" role="table">
    <thead><tr><th scope="col">Proveedor</th><th scope="col">Factura o remisión</th><th scope="col">Fecha y hora</th><th scope="col">Unidades</th><th scope="col">Costo total</th><th scope="col" class="actions">Detalle</th></tr></thead>
    <tbody>${state.receipts.map((receipt) => `<tr><td><strong>${escape(receipt.supplier)}</strong></td>
    ${recordCell('Factura o remisión', escape(receipt.reference || '—'))}
    ${recordCell('Fecha y hora', dateFormat.format(new Date(receipt.createdAt)))}
    ${recordCell('Unidades', `<strong>${receipt.totalUnits}</strong>`)}
    ${recordCell('Costo total', `<strong>${formatRecordedCost(receipt.totalCost)}</strong>`)}
    <td class="actions"><button type="button" class="secondary-button" data-action="view-receipt" data-id="${escape(receipt.id)}" aria-label="Ver entrada ${escape(saleCode(receipt.id))}">Ver entrada</button></td></tr>`).join('')}</tbody>
    </table></div>`;
}

const receivingForm = select('#receiving-form');
const receivingLineForm = select('#receiving-line-form');
const receivingProductInput = select('#receiving-product');
const receivingSize = select('#receiving-size');
const receivingSubmit = select('#receiving-submit');
const receivingSupplier = select('#receiving-supplier');

function renderSuppliers() {
  const list = select('#supplier-list');
  const count = select('#supplier-count');
  if (state.suppliersStatus !== 'ready') {
    count.textContent = '';
    list.innerHTML = state.suppliersStatus === 'loading' ? emptyState('suppliers', 'Cargando proveedores…')
      : emptyState('suppliers', 'No se pudieron cargar los proveedores', '', 'retry-suppliers');
    return;
  }
  const terms = normalize(select('#supplier-search').value).split(/\s+/);
  const suppliers = state.suppliers.filter(({ name, taxId, phone }) => {
    const text = normalize(`${name} ${taxId} ${phone}`);
    return terms.every((term) => text.includes(term));
  });
  count.textContent = `${suppliers.length} ${suppliers.length === 1 ? 'proveedor' : 'proveedores'}`;
  if (!suppliers.length) {
    list.innerHTML = state.suppliers.length ? emptyState('search', 'No se encontraron proveedores')
      : emptyState('suppliers', 'Aún no hay proveedores', 'Registra el primero con Nuevo proveedor.');
    return;
  }
  list.innerHTML = `<div class="table-wrap"><table class="data-table" role="table">
    <thead><tr><th scope="col">Proveedor</th><th scope="col">NIT o documento</th><th scope="col">Teléfono</th><th scope="col">Estado</th><th scope="col" class="actions">Acciones</th></tr></thead>
    <tbody>${suppliers.map((supplier) => `<tr><td><strong>${escape(supplier.name)}</strong></td>
    ${recordCell('NIT o documento', escape(supplier.taxId || '—'))}
    ${recordCell('Teléfono', escape(supplier.phone || '—'))}
    ${recordCell('Estado', `<span class="stock-pill ${supplier.active ? '' : 'inactive'}"><i></i>${supplier.active ? 'Activo' : 'Inactivo'}</span>`)}
    <td class="actions"><button type="button" class="text-button" data-action="edit-supplier" data-id="${escape(supplier.id)}" aria-label="Editar ${escape(supplier.name)}">Editar</button></td></tr>`).join('')}</tbody>
    </table></div>`;
}

function renderReceivingSuppliers() {
  if (state.receiptAttempt) return;
  const chosen = receivingSupplier.value;
  const active = state.suppliersStatus === 'ready' ? state.suppliers.filter((supplier) => supplier.active) : [];
  const notice = select('#receiving-supplier-note');
  const unavailable = {
    loading: 'Cargando proveedores…', error: 'Proveedores no disponibles', ready: 'Sin proveedores activos',
  };
  const label = active.length ? 'Selecciona un proveedor' : unavailable[state.suppliersStatus];
  receivingSupplier.innerHTML = `<option value="">${label}</option>${active.map((supplier) => (
    `<option value="${escape(supplier.id)}">${escape(supplier.name)}${supplier.taxId ? ` · ${escape(supplier.taxId)}` : ''}</option>`
  )).join('')}`;
  if (active.some((supplier) => supplier.id === chosen)) receivingSupplier.value = chosen;
  receivingSupplier.disabled = !active.length;
  if (state.suppliersStatus === 'error') notice.textContent = 'No se pudieron cargar los proveedores.';
  else if (state.suppliersStatus === 'ready' && !active.length) notice.textContent = 'Crea o activa un proveedor en el maestro para registrarlo en la entrada.';
  else notice.textContent = '';
  notice.hidden = !notice.textContent;
  updateReceivingSubmit();
}

function receivingProductLabel(product) {
  return `${product.name} · ${product.sku}`;
}

function selectedReceivingProduct() {
  const value = normalize(receivingProductInput.value);
  if (!value) return undefined;
  const product = state.products.find((product) => normalize(product.sku) === value || normalize(receivingProductLabel(product)) === value);
  if (product) return product;
  const byName = state.products.filter((product) => normalize(product.name) === value);
  return byName.length === 1 ? byName[0] : undefined;
}

function setReceivingError(selector, message = '') {
  const error = select(selector);
  error.textContent = message;
  error.hidden = !message;
}

function updateReceivingSize() {
  const other = select('#receiving-other-size');
  const custom = receivingSize.value === 'custom';
  other.hidden = !custom;
  receivingLineForm.elements.otherSize.disabled = !custom;
  receivingLineForm.elements.otherSize.required = custom;
  const costLabel = select('#receiving-cost-label');
  const costField = receivingLineForm.elements.purchaseCost;
  costField.disabled = receivingSize.disabled;
  if (receivingSize.disabled) costLabel.textContent = 'Costo por presentación (COP)';
  else costLabel.textContent = receivingSize.value === '1' ? 'Costo por unidad (COP)' : 'Costo por caja (COP)';
}

function updateReceivingProduct() {
  const product = selectedReceivingProduct();
  const enabled = Boolean(product && state.productsStatus === 'ready');
  const previousSize = receivingSize.dataset.productId === product?.id ? receivingSize.value : '';
  receivingSize.dataset.productId = product?.id ?? '';
  receivingSize.disabled = !enabled;
  const sizes = product ? [...new Set([1, ...sizesFor(product)])] : [];
  receivingSize.innerHTML = enabled
    ? `${sizes.map((size) => `<option value="${size}">${labelFor(size)}</option>`).join('')}<option value="custom">Otra presentación</option>`
    : '<option value="">Elige un producto</option>';
  if (enabled && (previousSize === 'custom' || sizes.includes(Number(previousSize)))) receivingSize.value = previousSize;
  if (!previousSize) {
    receivingLineForm.elements.otherSize.value = '';
    receivingLineForm.elements.purchaseCost.value = '';
  }
  receivingLineForm.querySelector('[type="submit"]').disabled = !enabled;
  updateReceivingSize();
}

function renderReceivingProducts() {
  select('#receiving-products').innerHTML = state.products.map((product) => `<option value="${escape(receivingProductLabel(product))}"></option>`).join('');
  updateReceivingProduct();
}

function receiptDraftUnits() {
  return state.receiptDraft.reduce((total, line) => total + line.size * line.quantity, 0);
}

function receiptDraftCost() {
  return state.receiptDraft.reduce((total, line) => total + line.purchaseCost * line.quantity, 0);
}

function updateReceivingSubmit() {
  const locked = state.receiptAttempt !== null;
  receivingSubmit.disabled = state.receiptBusy || !state.receiptDraft.length || (!locked && !receivingSupplier.value);
  receivingSubmit.lastElementChild.textContent = state.receiptBusy ? 'Guardando…' : (locked ? 'Reintentar registro' : 'Guardar entrada');
}

function renderReceiptDraft() {
  const locked = state.receiptAttempt !== null;
  const draft = select('#receiving-draft');
  receivingSupplier.disabled = locked || receivingSupplier.options.length === 1;
  receivingForm.elements.reference.readOnly = locked;
  receivingLineForm.inert = locked;
  updateReceivingSubmit();
  select('#receiving-units').textContent = String(receiptDraftUnits());
  select('#receiving-cost-total').textContent = formatMoney(receiptDraftCost());
  draft.innerHTML = !state.receiptDraft.length ? '<p>Agrega los artículos de esta entrada.</p>' : `<div class="table-wrap"><table class="data-table" role="table">
    <thead><tr><th scope="col">Producto</th><th scope="col">Presentación</th><th scope="col">Cantidad</th><th scope="col">Unidades</th><th scope="col">Costo por presentación</th><th scope="col">Subtotal</th><th scope="col" class="actions">Acciones</th></tr></thead>
    <tbody>${state.receiptDraft.map((line, index) => `<tr><td><strong>${escape(line.name)}</strong></td>
    ${recordCell('Presentación', labelFor(line.size))}
    ${recordCell('Cantidad', line.quantity)}
    ${recordCell('Unidades', line.size * line.quantity)}
    ${recordCell('Costo por presentación', formatMoney(line.purchaseCost))}
    ${recordCell('Subtotal', formatMoney(line.purchaseCost * line.quantity))}
    <td class="actions"><button type="button" class="text-button" data-action="remove-receipt-line" data-index="${index}" aria-label="Quitar ${escape(line.name)}" ${locked ? 'disabled' : ''}>${icon('trash')}</button></td></tr>`).join('')}</tbody>
    </table></div>`;
}

function addReceiptLine(event) {
  event.preventDefault();
  if (state.receiptAttempt) return;
  const product = selectedReceivingProduct();
  if (!product) {
    setReceivingError('#receiving-line-error', 'Elige un producto del catálogo.');
    return;
  }
  const size = receivingSize.value === 'custom' ? receivingLineForm.elements.otherSize.valueAsNumber : Number(receivingSize.value);
  const quantity = receivingLineForm.elements.quantity.valueAsNumber;
  const purchaseCost = receivingLineForm.elements.purchaseCost.valueAsNumber;
  if (!Number.isSafeInteger(size) || size < 1 || !Number.isSafeInteger(quantity) || quantity < 1 || !Number.isSafeInteger(receiptDraftUnits() + size * quantity)) {
    setReceivingError('#receiving-line-error', 'Revisa la cantidad y las unidades por presentación.');
    return;
  }
  if (!Number.isSafeInteger(purchaseCost) || purchaseCost < 0 || !Number.isSafeInteger(receiptDraftCost() + purchaseCost * quantity)) {
    setReceivingError('#receiving-line-error', 'Revisa el costo de compra. Ingresa un valor entero en pesos.');
    return;
  }
  state.receiptDraft.push({ productId: product.id, size, quantity, purchaseCost, name: product.name });
  receivingLineForm.reset();
  updateReceivingProduct();
  setReceivingError('#receiving-line-error');
  setReceivingError('#receiving-error');
  renderReceiptDraft();
  receivingProductInput.focus();
}

async function saveReceipt(event) {
  event.preventDefault();
  if (state.receiptBusy || !state.receiptDraft.length) return;
  if (!state.receiptAttempt) {
    const supplierId = receivingSupplier.value;
    if (!supplierId) {
      setReceivingError('#receiving-error', 'Selecciona un proveedor registrado.');
      receivingSupplier.focus();
      return;
    }
    state.receiptAttempt = {
      supplierId,
      reference: receivingForm.elements.reference.value.trim(),
      items: state.receiptDraft.map(({ productId, size, quantity, purchaseCost }) => ({ productId, size, quantity, purchaseCost })),
      requestId: requestIdentifier(),
    };
  }
  state.receiptBusy = true;
  setReceivingError('#receiving-error');
  renderReceiptDraft();
  try {
    const receipt = await request('/receipts', 'POST', state.receiptAttempt);
    state.receiptDraft = [];
    state.receiptAttempt = null;
    receivingForm.reset();
    receivingLineForm.reset();
    updateReceivingProduct();
    setReceivingError('#receiving-line-error');
    toast(`Entrada registrada · ${unitsLabel(receipt.totalUnits)} añadidas.`);
    await Promise.all([loadProducts(), loadReceipts()]);
  } catch (error) {
    if (error.status >= 400 && error.status < 500) {
      state.receiptAttempt = null;
      setReceivingError('#receiving-error', error.message);
      await loadSuppliers();
    } else {
      setReceivingError('#receiving-error', 'No pudimos confirmar la entrada. Reintenta el registro para comprobar los mismos datos.');
    }
  } finally {
    state.receiptBusy = false;
    renderReceiptDraft();
  }
}

function reservedUnits(productId) {
  let units = 0;
  for (const item of state.cart.values()) {
    if (item.productId === productId) units += item.size * item.quantity;
  }
  return units;
}

function cartSnapshot() {
  const lines = [];
  let total = 0;
  let units = 0;
  let valid = true;
  for (const [key, item] of state.cart) {
    const product = findProduct(item.productId);
    const currentPrice = product?.prices[item.size];
    if (!currentPrice || reservedUnits(item.productId) > product.stock) valid = false;
    const price = currentPrice ?? item.price;
    const subtotal = price * item.quantity;
    lines.push({ ...item, key, name: product?.name ?? item.name, subtotal, price });
    total += subtotal;
    units += item.size * item.quantity;
  }
  return { lines, total, units, valid: valid && Number.isSafeInteger(total) };
}

function cartLine(item) {
  const product = findProduct(item.productId);
  const extraAvailable = product?.prices[item.size] && product.stock - reservedUnits(item.productId) >= item.size;
  const key = escape(item.key);
  return `<div class="cart-line">
    <div class="cart-line-heading"><div><h3>${escape(item.name)}</h3><p>${labelFor(item.size)} · ${formatMoney(item.price)}</p></div>
    <button type="button" class="text-button remove-line" data-action="remove-line" data-key="${key}" aria-label="Quitar ${escape(item.name)} · ${labelFor(item.size)}">${icon('close')}</button></div>
    <div class="cart-line-bottom"><div class="quantity-control" aria-label="Cantidad de ${escape(item.name)} · ${labelFor(item.size)}">
    <button type="button" data-action="decrease-line" data-key="${key}" aria-label="Reducir cantidad" ${item.quantity === 1 ? 'disabled' : ''}>${icon('minus')}</button>
    <span class="number">${item.quantity}</span>
    <button type="button" data-action="increase-line" data-key="${key}" aria-label="Aumentar cantidad" ${extraAvailable ? '' : 'disabled'}>${icon('plus')}</button>
    </div><strong class="cart-line-price">${formatMoney(item.subtotal)}</strong></div>
  </div>`;
}

function renderCart() {
  const { lines, total, units, valid } = cartSnapshot();
  const body = select('#cart-body');
  const previous = body.contains(document.activeElement) ? document.activeElement.dataset : null;
  select('#cart-count').textContent = countLabel(new Set(lines.map((item) => item.productId)).size);
  select('#cart-units').textContent = String(units);
  select('#cart-total').textContent = formatMoney(total);
  select('#mobile-total').textContent = formatMoney(total);
  mobileCartButton.hidden = !lines.length;
  select('[data-action="clear-cart"]').disabled = !lines.length;
  const registerClosed = Boolean(state.register?.closure);
  select('#register-closed').hidden = !registerClosed;
  select('[data-action="checkout"]').disabled = registerClosed || !lines.length || !valid || state.productsStatus !== 'ready';
  body.innerHTML = lines.length
    ? `${valid ? '' : '<p class="cart-warning" role="status">Revisa las cantidades y presentaciones disponibles antes de cobrar.</p>'}${lines.map(cartLine).join('')}`
    : `<div class="cart-empty"><span class="cart-empty-mark">${icon('basket')}</span><h3>Tu venta está vacía</h3><p>Agrega un producto del catálogo.</p></div>`;
  if (previous) {
    const next = [...body.querySelectorAll('button:not(:disabled)')].find((button) => (
      button.dataset.action === previous.action && button.dataset.key === previous.key
    ));
    next?.focus({ preventScroll: true });
  }
}

function showDialog(title, subtitle, content, actions, onSubmit) {
  if (dialog.open) dialog.close();
  dialog.innerHTML = `<div class="dialog-header"><div><h2 id="dialog-title">${escape(title)}</h2>${subtitle ? `<p>${escape(subtitle)}</p>` : ''}</div>
    <button type="button" class="text-button close-dialog" data-action="close-dialog" aria-label="Cerrar">${icon('close')}</button></div>
    <form><div class="dialog-body">${content}<p class="form-error" role="alert" hidden></p></div><div class="dialog-actions">${actions}</div></form>`;
  const form = dialog.querySelector('form');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (form.dataset.busy !== 'true') onSubmit?.(form);
  });
  dialog.showModal();
  return form;
}

const cancelButton = '<button type="button" class="secondary-button" data-action="close-dialog">Cancelar</button>';
const submitButton = (label) => `<button type="submit" class="primary-button">${label}</button>`;

function formError(form, message = '') {
  const banner = form.querySelector('.form-error');
  banner.textContent = message;
  banner.hidden = !message;
}

function setBusy(form, busy) {
  form.dataset.busy = String(busy);
  form.setAttribute('aria-busy', String(busy));
  form.inert = busy;
  dialog.querySelector('.close-dialog').disabled = busy;
  form.querySelector('[type="submit"]').disabled = busy;
}

function chooseProduct(product) {
  const available = product.stock - reservedUnits(product.id);
  const sizes = sizesFor(product);
  const startingSize = sizes.find((size) => size <= available);
  if (!startingSize) {
    toast('No quedan unidades disponibles para otra presentación.');
    return;
  }
  const form = showDialog(product.name, `${product.category} · ${product.volume} · ${unitsLabel(available)} disponibles para agregar`, `
    <fieldset class="option-group"><legend class="option-title">Presentación</legend>${sizes.map((size) => `<label class="option">
      <input type="radio" name="size" value="${size}" ${size === startingSize ? 'checked' : ''} ${size > available ? 'disabled' : ''}>
      <strong>${labelFor(size)}</strong><small>${formatMoney(product.prices[size])}</small>
    </label>`).join('')}</fieldset>
    <div class="dialog-quantity"><label class="form-field"><span>Cantidad</span><input name="quantity" type="number" min="1" step="1" value="1" required></label><p id="presentation-units"></p></div>
    <div class="dialog-total"><span>Subtotal</span><strong id="presentation-total"></strong></div>`,
  `${cancelButton}${submitButton('Agregar a la venta')}`, (form) => {
    const size = Number(form.elements.size.value);
    const quantity = form.elements.quantity.valueAsNumber;
    const latestProduct = findProduct(product.id);
    const latestPrice = latestProduct?.prices[size];
    if (!latestPrice || latestProduct.stock - reservedUnits(product.id) < size * quantity) {
      formError(form, 'La presentación o las existencias cambiaron. Abre el producto de nuevo para revisar.');
      return;
    }
    const key = `${product.id}:${size}`;
    const previousQuantity = state.cart.get(key)?.quantity ?? 0;
    state.cart.set(key, { productId: product.id, name: latestProduct.name, quantity: previousQuantity + quantity, size, price: latestPrice });
    dialog.close();
    renderCart();
    toast('Producto agregado a la venta.');
  });

  function updatePresentation(event) {
    const size = Number(form.elements.size.value);
    const quantityInput = form.elements.quantity;
    const max = Math.floor(available / size);
    quantityInput.max = String(max);
    if (event?.target.name === 'size' && quantityInput.valueAsNumber > max) quantityInput.value = String(max);
    const quantity = quantityInput.valueAsNumber;
    const valid = quantityInput.validity.valid;
    select('#presentation-units').textContent = valid ? `${unitsLabel(quantity * size)} de inventario` : `Máximo ${max} en esta presentación`;
    select('#presentation-total').textContent = valid ? formatMoney(product.prices[size] * quantity) : '—';
  }
  form.addEventListener('input', updatePresentation);
  updatePresentation();
}

function presentationFields(size = '', price = '') {
  return `<div class="price-field">
    <div class="form-field"><input name="presentation-size" aria-label="Unidades por presentación" type="number" min="1" max="${Number.MAX_SAFE_INTEGER}" step="1" placeholder="Ej. 12" value="${size}" required></div>
    <div class="form-field"><input name="presentation-price" aria-label="Precio por presentación en pesos" type="number" min="1" max="${Number.MAX_SAFE_INTEGER}" step="1" placeholder="Precio en COP" value="${price}" required></div>
    <button type="button" class="text-button" data-remove-presentation aria-label="Quitar presentación">${icon('trash')}</button>
  </div>`;
}

function encodeProductPhoto(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve(reader.result.slice(reader.result.indexOf(',') + 1)), { once: true });
    reader.addEventListener('error', () => reject(reader.error), { once: true });
    reader.readAsDataURL(file);
  });
}

function productEditor(product) {
  const entries = product ? sizesFor(product).map((size) => presentationFields(size, product.prices[size])).join('') : presentationFields(1);
  const categoryOptions = categories().map((category) => `<option value="${escape(category)}"></option>`).join('');
  let pendingPhoto;
  let previewUrl;
  const form = showDialog(product ? 'Editar producto' : 'Nuevo producto', '', `
    <div class="form-row"><label class="form-field"><span>Nombre</span><input name="name" value="${escape(product?.name ?? '')}" maxlength="120" required autofocus></label>
    <label class="form-field"><span>Código (SKU)</span><input name="sku" value="${escape(product?.sku ?? '')}" maxlength="40" required></label></div>
    <div class="form-row"><label class="form-field"><span>Categoría</span><input name="category" list="inventory-categories" value="${escape(product?.category ?? '')}" maxlength="60" required></label><datalist id="inventory-categories">${categoryOptions}</datalist>
    <label class="form-field"><span>Volumen por unidad</span><input name="volume" value="${escape(product?.volume ?? '')}" placeholder="750 ml" maxlength="40" required></label></div>
    ${product ? '' : '<label class="form-field"><span>Unidades iniciales</span><input name="stock" type="number" min="0" step="1" value="0" required></label>'}
    ${!product || product.uncostedUnits > 0 ? `
      <label class="form-field"><span>Costo por unidad (opcional, COP)</span>
        <input name="uncostedUnitCost" type="number" min="0" step="1" aria-describedby="product-cost-help">
        <small class="form-help" id="product-cost-help">${product ? `Existencias sin costo: ${unitsLabel(product.uncostedUnits)}.` : 'Se aplica a las unidades iniciales.'}</small>
      </label>` : ''}
    <fieldset class="product-picture-field">
      <legend class="option-title">Foto (opcional)</legend>
      <div class="product-picture-controls">
        <div class="product-picture-preview"></div>
        <div>
          <label class="form-field"><input name="photo" type="file" accept="${photoTypes.join(',')}" aria-label="Foto del producto" aria-describedby="photo-formats"></label>
          <p id="photo-formats" class="form-help">JPG, PNG o WebP. Hasta 5 MB.</p>
          <button type="button" class="text-button" data-remove-photo hidden>Quitar foto</button>
          <p class="form-error" data-photo-error role="alert" hidden></p>
        </div>
      </div>
    </fieldset>
    <fieldset class="product-prices">
      <legend class="option-title">Presentaciones y precios</legend>
      <p class="form-help">Usa 1 para vender por unidad o indica cuántas unidades trae la caja.</p>
      <div class="price-field price-field-headings" aria-hidden="true"><span>Unidades</span><span>Precio (COP)</span></div>
      <div class="presentation-fields">${entries}</div>
      <button type="button" class="text-button add-presentation" data-add-presentation>${icon('plus')}Agregar presentación</button>
    </fieldset>
  `, `${cancelButton}${submitButton('Guardar producto')}`, async (form) => {
    const data = new FormData(form);
    const payload = { name: data.get('name'), sku: data.get('sku'), category: data.get('category'), volume: data.get('volume'), prices: {} };
    if (!product) payload.stock = form.elements.stock.valueAsNumber;
    if (form.elements.uncostedUnitCost?.value) payload.uncostedUnitCost = form.elements.uncostedUnitCost.valueAsNumber;
    for (const row of form.querySelectorAll('.presentation-fields .price-field')) {
      const sizeInput = row.querySelector('[name="presentation-size"]');
      const size = sizeInput.valueAsNumber;
      if (Object.hasOwn(payload.prices, size)) {
        formError(form, `Ya agregaste una presentación de ${unitsLabel(size)}.`);
        sizeInput.focus();
        return;
      }
      payload.prices[size] = row.querySelector('[name="presentation-price"]').valueAsNumber;
    }
    setBusy(form, true);
    formError(form);
    if (pendingPhoto !== undefined) {
      try {
        payload.photo = pendingPhoto === null ? null : await encodeProductPhoto(pendingPhoto);
      } catch {
        formError(form, 'No se pudo leer la foto. Elige el archivo de nuevo.');
        setBusy(form, false);
        return;
      }
    }
    try {
      await request(product ? `/products/${encodeURIComponent(product.id)}` : '/products', product ? 'PUT' : 'POST', payload);
      dialog.close();
      await loadProducts();
      toast('Producto guardado.');
    } catch (error) {
      formError(form, error.status ? error.message : 'No se pudo conectar con la caja.');
      setBusy(form, false);
    }
  });
  const photoInput = form.elements.photo;
  const photoPreview = form.querySelector('.product-picture-preview');
  const photoError = form.querySelector('[data-photo-error]');
  const removePhoto = form.querySelector('[data-remove-photo]');

  function previewPhoto() {
    const source = pendingPhoto === null ? null : (previewUrl ?? product?.photoUrl);
    photoPreview.innerHTML = productPicture(product, source);
    removePhoto.hidden = !source && (source === null || !catalogPhoto(product));
  }

  function setPhoto(file) {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = file ? URL.createObjectURL(file) : undefined;
    pendingPhoto = file;
    photoError.hidden = true;
    previewPhoto();
  }

  photoInput.addEventListener('change', () => {
    const [file] = photoInput.files;
    if (!file) return;
    if (!file.size || file.size > maxPhotoBytes || (file.type && !photoTypes.includes(file.type))) {
      photoInput.value = '';
      photoError.textContent = 'Elige una foto JPG, PNG o WebP que pese hasta 5 MB.';
      photoError.hidden = false;
      return;
    }
    setPhoto(file);
  });
  removePhoto.addEventListener('click', () => {
    photoInput.value = '';
    setPhoto(null);
    photoInput.focus();
  });
  dialog.addEventListener('close', () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, { once: true });
  previewPhoto();

  const rows = form.querySelector('.presentation-fields');
  function updateRemoveButtons() {
    for (const button of rows.querySelectorAll('[data-remove-presentation]')) button.disabled = rows.childElementCount === 1;
  }
  form.addEventListener('click', (event) => {
    const add = event.target.closest('[data-add-presentation]');
    const remove = event.target.closest('[data-remove-presentation]');
    if (add) {
      rows.insertAdjacentHTML('beforeend', presentationFields());
      rows.lastElementChild.querySelector('input').focus();
    } else if (remove && rows.childElementCount > 1) {
      const row = remove.closest('.price-field');
      const next = row.nextElementSibling ?? row.previousElementSibling;
      row.remove();
      next.querySelector('input').focus();
    } else {
      return;
    }
    updateRemoveButtons();
  });
  rows.addEventListener('input', () => formError(form));
  updateRemoveButtons();
}

function stockEditor(product) {
  const form = showDialog('Ajustar existencias', product.name, `
    <div class="form-row"><label class="form-field"><span>Movimiento</span><select name="direction"><option value="1">Entrada</option><option value="-1">Salida</option></select></label>
    <label class="form-field"><span>Unidades</span><input type="number" name="quantity" min="1" step="1" required autofocus></label></div>
    <p class="form-help">Existencia actual · ${unitsLabel(product.stock)}</p>
    <div class="dialog-total"><span>Existencia después del ajuste</span><strong id="stock-preview">${product.stock}</strong></div>
    `, `${cancelButton}${submitButton('Guardar ajuste')}`, async (form) => {
    const delta = Number(form.elements.direction.value) * form.elements.quantity.valueAsNumber;
    setBusy(form, true);
    formError(form);
    try {
      await request(`/products/${encodeURIComponent(product.id)}/stock`, 'POST', { delta });
      dialog.close();
      await loadProducts();
      toast('Existencias actualizadas.');
    } catch (error) {
      formError(form, error.status ? error.message : 'No se pudo confirmar el ajuste. Revisa las existencias antes de intentarlo de nuevo.');
      if (!error.status || error.status === 409) await loadProducts();
      setBusy(form, false);
    }
  });
  form.addEventListener('input', () => {
    const quantity = form.elements.quantity.valueAsNumber || 0;
    const remainder = (findProduct(product.id)?.stock ?? product.stock) + Number(form.elements.direction.value) * quantity;
    select('#stock-preview').textContent = remainder >= 0 ? String(remainder) : 'Saldo insuficiente';
  });
}

function requestIdentifier() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function checkout() {
  let lastPayload;
  let requestId;
  const form = showDialog('Cobrar venta', 'Selecciona cómo recibiste el pago.', `
    <fieldset class="option-group payment-options"><legend class="option-title">Medio de pago</legend>
      ${Object.entries(paymentMethods).map(([method, label]) => `<label class="option"><input type="radio" name="method" value="${method}" ${method === 'efectivo' ? 'checked' : ''}><strong>${label}</strong></label>`).join('')}
    </fieldset>
    <label class="form-field" id="cash-field"><span>Efectivo recibido en COP</span><input type="number" name="cash" min="1" step="1" placeholder="Pago exacto si se deja vacío"></label>
    <p class="form-help" id="cash-change"></p>
    <div class="dialog-total"><span>Total a cobrar</span><strong id="checkout-total"></strong></div>
    `, `${cancelButton}${submitButton('Registrar venta')}`, async (form) => {
    const cart = cartSnapshot();
    if (!cart.valid || !cart.lines.length) {
      formError(form, 'Revisa las cantidades y presentaciones disponibles.');
      return;
    }
    const payload = {
      method: form.elements.method.value,
      items: cart.lines.map(({ productId, size, quantity }) => ({ productId, size, quantity })),
      expectedTotal: cart.total,
    };
    if (payload.method === 'efectivo' && form.elements.cash.value) payload.cashReceived = form.elements.cash.valueAsNumber;
    const serialized = JSON.stringify(payload);
    if (serialized !== lastPayload) {
      lastPayload = serialized;
      requestId = requestIdentifier();
    }
    setBusy(form, true);
    formError(form);
    try {
      const sale = await request('/sales', 'POST', { ...payload, requestId });
      state.cart.clear();
      renderCart();
      showSale(sale, true);
      await loadProducts();
    } catch (error) {
      formError(form, error.status ? error.message : 'No se pudo confirmar el cobro. Pulsa Registrar venta con los mismos datos para reintentar.');
      if (error.status === 409) loadRegisterStatus();
      if (error.status === 400 || error.status === 409) await loadProducts();
      setBusy(form, false);
      updatePayment();
    }
  });

  function updatePayment() {
    const { total, valid } = cartSnapshot();
    const isCash = form.elements.method.value === 'efectivo';
    const cash = form.elements.cash;
    const received = cash.value ? cash.valueAsNumber : total;
    cash.disabled = !isCash;
    cash.min = String(total);
    select('#cash-field').hidden = !isCash;
    select('#cash-change').hidden = !isCash;
    select('#cash-change').textContent = received < total ? 'El efectivo recibido es menor que el total.' : `Cambio · ${formatMoney(received - total)}`;
    select('#checkout-total').textContent = formatMoney(total);
    form.querySelector('[type="submit"]').disabled = !valid;
  }
  form.addEventListener('input', updatePayment);
  updatePayment();
}

function showSale(sale, registered = false) {
  const date = dateFormat.format(new Date(sale.createdAt));
  showDialog(registered ? 'Venta registrada' : `Venta ${saleCode(sale.id)}`, `${date} · ${paymentMethods[sale.method]}`, `
    ${registered ? `<p class="receipt-meta">Referencia ${escape(saleCode(sale.id))}</p>` : ''}
    <ul class="receipt-lines">${sale.lines.map((line) => `<li><div>${escape(line.name)}<small>${line.quantity} × ${labelFor(line.size)} · ${formatMoney(line.unitPrice)}</small></div><strong>${formatMoney(line.subtotal)}</strong></li>`).join('')}</ul>
    <div class="dialog-total"><span>Total cobrado</span><strong>${formatMoney(sale.total)}</strong></div>
    <p class="receipt-cash"><span>Costo de los artículos</span><strong>${formatRecordedCost(sale.totalCost)}</strong></p>
    <p class="receipt-cash"><span>Utilidad bruta</span><strong>${formatRecordedCost(sale.grossProfit)}</strong></p>
    ${sale.method === 'efectivo' ? `<p class="receipt-cash"><span>Efectivo recibido</span><strong>${formatMoney(sale.cashReceived)}</strong></p><p class="receipt-cash"><span>Cambio</span><strong>${formatMoney(sale.change)}</strong></p>` : ''}
    `, `<button type="button" class="primary-button" data-action="close-dialog">${registered ? 'Listo' : 'Cerrar'}</button>`);
}

function showReceipt(receipt) {
  const date = dateFormat.format(new Date(receipt.createdAt));
  showDialog(`Entrada ${saleCode(receipt.id)}`, `${receipt.supplier} · ${date}`, `
    ${receipt.reference ? `<p class="receipt-meta">Factura o remisión · ${escape(receipt.reference)}</p>` : ''}
    <ul class="receipt-lines">${receipt.lines.map((line) => `<li><div>${escape(line.name)}
      <small>${line.quantity} × ${labelFor(line.size)} · ${unitsLabel(line.units)}</small>
      <small>Costo por presentación · ${formatRecordedCost(line.purchaseCost)}</small></div><strong>${formatRecordedCost(line.costSubtotal)}</strong></li>`).join('')}</ul>
    <div class="dialog-total"><span>Unidades recibidas</span><strong>${receipt.totalUnits}</strong></div>
    <p class="receipt-cash"><span>Costo total</span><strong>${formatRecordedCost(receipt.totalCost)}</strong></p>
    `, '<button type="button" class="primary-button" data-action="close-dialog">Cerrar</button>');
}

function supplierEditor(supplier) {
  showDialog(supplier ? 'Editar proveedor' : 'Nuevo proveedor', '', `
    <label class="form-field supplier-name-field"><span>Nombre</span><input name="name" maxlength="120" value="${escape(supplier?.name ?? '')}" required autofocus></label>
    <div class="form-row">
      <label class="form-field"><span>NIT o documento (opcional)</span><input name="taxId" maxlength="40" value="${escape(supplier?.taxId ?? '')}"></label>
      <label class="form-field"><span>Teléfono (opcional)</span><input name="phone" type="tel" maxlength="40" value="${escape(supplier?.phone ?? '')}"></label>
    </div>
    ${supplier ? `<label class="form-field"><span>Estado</span><select name="active"><option value="true" ${supplier.active ? 'selected' : ''}>Activo</option><option value="false" ${supplier.active ? '' : 'selected'}>Inactivo</option></select></label>
    <p class="form-help">En las entradas puedes elegir proveedores activos.</p>` : ''}
    `, `${cancelButton}${submitButton('Guardar proveedor')}`, async (form) => {
    const data = new FormData(form);
    const payload = { name: data.get('name').trim(), taxId: data.get('taxId').trim(), phone: data.get('phone').trim() };
    if (supplier) payload.active = data.get('active') === 'true';
    if (!payload.name) {
      formError(form, 'Escribe el nombre del proveedor.');
      form.elements.name.focus();
      return;
    }
    setBusy(form, true);
    formError(form);
    try {
      await request(supplier ? `/suppliers/${encodeURIComponent(supplier.id)}` : '/suppliers', supplier ? 'PUT' : 'POST', payload);
      dialog.close();
      await loadSuppliers();
      toast('Proveedor guardado.');
    } catch (error) {
      formError(form, error.status ? error.message : 'No se pudo conectar con la caja.');
      setBusy(form, false);
    }
  });
}

let toastExpiration;
function toast(message) {
  const banner = select('#toast');
  banner.innerHTML = `${icon('check')}<span>${escape(message)}</span>`;
  banner.hidden = false;
  clearTimeout(toastExpiration);
  toastExpiration = setTimeout(() => { banner.hidden = true; }, 3400);
}

function changeCart(action, key) {
  const item = state.cart.get(key);
  if (!item) return;
  const product = findProduct(item.productId);
  if (action === 'remove-line') state.cart.delete(key);
  if (action === 'decrease-line' && item.quantity > 1) item.quantity -= 1;
  if (action === 'increase-line' && product?.prices[item.size] && product.stock - reservedUnits(item.productId) >= item.size) {
    item.quantity += 1;
  }
  renderCart();
}

const actions = {
  filter(button) {
    state.category = button.dataset.category;
    for (const filter of select('#category-filters').children) filter.setAttribute('aria-pressed', String(filter === button));
    renderCatalog();
  },
  'retry-products': loadProducts,
  'retry-sales': loadSales,
  'retry-report': () => loadDailyReport(select('#report-date').value),
  'report-today': () => loadDailyReport(),
  'close-register': closeRegister,
  'retry-receipts': loadReceipts,
  'retry-suppliers': loadSuppliers,
  'choose-product': (button) => chooseProduct(findProduct(button.dataset.id)),
  'new-product': () => productEditor(),
  'edit-product': (button) => productEditor(findProduct(button.dataset.id)),
  'adjust-stock': (button) => stockEditor(findProduct(button.dataset.id)),
  'view-sale': (button) => showSale(state.sales.find((sale) => sale.id === button.dataset.id)),
  'view-receipt': (button) => showReceipt(state.receipts.find((receipt) => receipt.id === button.dataset.id)),
  'new-supplier': () => supplierEditor(),
  'edit-supplier': (button) => supplierEditor(state.suppliers.find((supplier) => supplier.id === button.dataset.id)),
  'remove-receipt-line'(button) {
    state.receiptDraft.splice(Number(button.dataset.index), 1);
    setReceivingError('#receiving-error');
    renderReceiptDraft();
  },
  'close-dialog': () => dialog.close(),
  'clear-cart'() { state.cart.clear(); renderCart(); },
  'view-cart'() {
    cart.focus({ preventScroll: true });
    cart.scrollIntoView({ block: 'start' });
  },
  'remove-line': (button) => changeCart(button.dataset.action, button.dataset.key),
  'decrease-line': (button) => changeCart(button.dataset.action, button.dataset.key),
  'increase-line': (button) => changeCart(button.dataset.action, button.dataset.key),
  checkout,
};

document.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (button && !button.disabled) actions[button.dataset.action]?.(button);
});
menuToggle.addEventListener('click', () => {
  menuToggle.setAttribute('aria-expanded', String(menuToggle.getAttribute('aria-expanded') !== 'true'));
});
sidebar.addEventListener('click', (event) => {
  if (event.target.closest('a')) closeMobileMenu(true);
});
document.addEventListener('click', closeMenuOutsideSidebar);
document.addEventListener('focusin', closeMenuOutsideSidebar);
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !dialog.open) closeMobileMenu(true);
});
matchMedia('(max-width: 700px)').addEventListener('change', () => closeMobileMenu());
dialog.addEventListener('cancel', (event) => {
  if (dialog.querySelector('form')?.dataset.busy === 'true') event.preventDefault();
});
new IntersectionObserver(([entry]) => {
  mobileCartButton.classList.toggle('cart-in-view', entry.intersectionRatio >= 0.25);
}, { threshold: 0.25 }).observe(cart);
select('#catalog-search').addEventListener('input', renderCatalog);
select('#inventory-search').addEventListener('input', renderInventory);
select('#supplier-search').addEventListener('input', renderSuppliers);
select('#report-date').addEventListener('change', (event) => {
  if (event.currentTarget.validity.valid) loadDailyReport(event.currentTarget.value);
});
window.addEventListener('focus', () => {
  if (state.page === 'caja') loadRegisterStatus();
});
setInterval(() => {
  if (state.page === 'caja' && state.register?.closure) loadRegisterStatus();
}, 60_000);
receivingSupplier.addEventListener('change', () => {
  setReceivingError('#receiving-error');
  updateReceivingSubmit();
});
receivingProductInput.addEventListener('input', () => {
  setReceivingError('#receiving-line-error');
  updateReceivingProduct();
});
receivingSize.addEventListener('change', () => {
  receivingLineForm.elements.purchaseCost.value = '';
  updateReceivingSize();
});
receivingLineForm.addEventListener('submit', addReceiptLine);
receivingForm.addEventListener('submit', saveReceipt);
window.addEventListener('hashchange', changePage);
for (const target of document.querySelectorAll('[data-icon]')) target.innerHTML = icon(target.dataset.icon);
const currentDate = new Date();
select('#current-date').textContent = new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone }).format(currentDate);
select('#current-date').dateTime = currentDate.toISOString();
changePage();
renderProducts();
renderReceivingSuppliers();
renderReceiptDraft();
loadProducts();
