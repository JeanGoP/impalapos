const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const Database = require('better-sqlite3');
const cartagenaCatalog = require('./catalog/cartagena.json');

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const demoSizes = [1, 6, 24, 30];
const paymentMethods = ['efectivo', 'tarjeta', 'transferencia'];
const applicationId = 0x49504f53;

const demoProducts = [
  ['AG-001', 'Aguardiente Antioqueño', 'Aguardiente', '750 ml', 72, 48900, [1, 6, 24, 30]],
  ['RO-001', 'Ron Medellín Añejo', 'Ron', '750 ml', 48, 62900, [1, 6, 24]],
  ['WH-001', 'Old Parr 12 años', 'Whisky', '750 ml', 24, 154900, [1, 6]],
  ['CE-001', 'Club Colombia Dorada', 'Cerveza', '330 ml', 120, 4500, demoSizes],
  ['VO-001', 'Absolut Original', 'Vodka', '700 ml', 18, 79900, [1, 6]],
  ['TE-001', 'José Cuervo Especial', 'Tequila', '750 ml', 30, 96900, [1, 6, 30]],
  ['WH-002', 'Whisky Buchanan’s Deluxe', 'Whisky', '750 ml', 18, 164900, [1, 6]],
  ['CE-002', 'Cerveza Corona Extra', 'Cerveza', '355 ml', 90, 5900, demoSizes],
].map(([sku, name, category, volume, stock, price, enabledSizes], index) => ({
  id: String(index + 1),
  sku,
  name,
  category,
  volume,
  stock,
  prices: Object.fromEntries(enabledSizes.map((size) => [size, price * size])),
})).concat(cartagenaCatalog.map((product) => ({ ...product, id: product.sku })));

function readLegacyData(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(data?.products) || !Array.isArray(data?.sales)) {
      throw new Error('El archivo de datos debe contener las listas de productos y ventas.');
    }
    return data;
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw new Error(`No se pudo leer el archivo anterior ${file}.`, { cause: error });
  }
}

function prepareInserts(db) {
  const productRow = db.prepare(`
    INSERT INTO products (id, sku, sku_key, name, category, volume, stock)
    VALUES (@id, @sku, @skuKey, @name, @category, @volume, @stock)
  `);
  const priceRow = db.prepare('INSERT INTO product_prices (product_id, size, price) VALUES (?, ?, ?)');
  const saleRow = db.prepare(`
    INSERT INTO sales (id, created_at, method, total, cash_received, change_due, request_id, fingerprint)
    VALUES (@id, @createdAt, @method, @total, @cashReceived, @change, @requestId, @fingerprint)
  `);
  const lineRow = db.prepare(`
    INSERT INTO sale_lines (sale_id, position, product_id, name, size, quantity, unit_price, subtotal)
    VALUES (@saleId, @position, @productId, @name, @size, @quantity, @unitPrice, @subtotal)
  `);
  const receiptRow = db.prepare(`
    INSERT INTO receipts (id, created_at, supplier, supplier_id, reference, total_units, request_id, fingerprint)
    VALUES (@id, @createdAt, @supplier, @supplierId, @reference, @totalUnits, @requestId, @fingerprint)
  `);
  const receiptLineRow = db.prepare(`
    INSERT INTO receipt_lines (receipt_id, position, product_id, name, size, quantity, units)
    VALUES (@receiptId, @position, @productId, @name, @size, @quantity, @units)
  `);

  function prices({ id, prices }) {
    for (const [size, price] of Object.entries(prices)) priceRow.run(id, Number(size), price);
  }

  return {
    prices,
    product(product) {
      productRow.run({ ...product, skuKey: product.sku.toLowerCase() });
      prices(product);
    },
    sale(sale) {
      const { cashReceived = null, change = null, requestId = null, fingerprint = null } = sale;
      saleRow.run({ ...sale, cashReceived, change, requestId, fingerprint });
      for (const [position, line] of sale.lines.entries()) {
        lineRow.run({ ...line, saleId: sale.id, position });
      }
    },
    receipt(receipt) {
      const { requestId = null, fingerprint = null } = receipt;
      receiptRow.run({ ...receipt, requestId, fingerprint });
      for (const [position, line] of receipt.lines.entries()) {
        receiptLineRow.run({ ...line, receiptId: receipt.id, position });
      }
    },
  };
}

function associateLegacySuppliers(db) {
  const suppliers = new Map();
  const insertSupplier = db.prepare('INSERT INTO suppliers (id, name, name_key) VALUES (?, ?, ?)');
  const associateReceipt = db.prepare('UPDATE receipts SET supplier_id = ? WHERE id = ?');
  for (const { id, supplier } of db.prepare('SELECT id, supplier FROM receipts ORDER BY sequence').all()) {
    const name = supplier.trim();
    const nameKey = name.toLowerCase();
    if (!suppliers.has(nameKey)) {
      const supplierId = randomUUID();
      insertSupplier.run(supplierId, name, nameKey);
      suppliers.set(nameKey, supplierId);
    }
    associateReceipt.run(suppliers.get(nameKey), id);
  }
}

function initializeDatabase(db, legacyFile, seedDemo) {
  return db.transaction(() => {
    const version = db.pragma('user_version', { simple: true });
    const owner = db.pragma('application_id', { simple: true });
    if (version === 5 && owner === applicationId) return prepareInserts(db);
    if (version === 0) {
      if (owner !== 0 || db.prepare('SELECT 1 FROM sqlite_schema LIMIT 1').get()) {
        throw new Error('El archivo SQLite indicado ya contiene datos de otra aplicación.');
      }
      db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
    } else if (![1, 2, 3, 4].includes(version) || owner !== applicationId) {
      throw new Error(`Versión de base de datos no compatible: ${version}.`);
    }

    if (version < 2) {
      db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '002-presentations.sql'), 'utf8'));
    }
    if (version < 3) {
      db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '003-merchandise-receipts.sql'), 'utf8'));
    }
    if (version < 4) {
      db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '004-suppliers.sql'), 'utf8'));
      if (version === 3) associateLegacySuppliers(db);
    }
    db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '005-product-photos.sql'), 'utf8'));
    const insert = prepareInserts(db);
    if (version === 0) {
      const legacyData = readLegacyData(legacyFile);
      const products = legacyData?.products ?? (seedDemo ? demoProducts : []);
      for (const product of products) insert.product(product);
      if (legacyData) {
        for (let index = legacyData.sales.length - 1; index >= 0; index -= 1) {
          insert.sale(legacyData.sales[index]);
        }
      }
      db.pragma(`application_id = ${applicationId}`);
    }
    db.pragma('user_version = 5');
    return insert;
  }).immediate();
}

function openDatabase(file, seedDemo) {
  const { dir, name, ext } = path.parse(file);
  const jsonPath = ext.toLowerCase() === '.json';
  const dbFile = jsonPath ? path.join(dir, `${name}.db`) : file;
  const legacyFile = jsonPath ? file : path.join(dir, `${name}.json`);
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  const db = new Database(dbFile);
  try {
    db.pragma('foreign_keys = ON');
    return { db, insert: initializeDatabase(db, legacyFile, seedDemo) };
  } catch (error) {
    db.close();
    throw error;
  }
}

function requireObject(value, message) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new RequestError(400, message);
  }
  return value;
}

function requireText(value, label, maxLength) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > maxLength) {
    throw new RequestError(400, `${label} debe tener entre 1 y ${maxLength} caracteres.`);
  }
  return value.trim();
}

function readOptionalText(value, label, maxLength) {
  const text = value ?? '';
  if (typeof text !== 'string' || text.trim().length > maxLength) {
    throw new RequestError(400, `${label} debe tener hasta ${maxLength} caracteres.`);
  }
  return text.trim();
}

function requireInteger(value, min, message) {
  if (!Number.isSafeInteger(value) || value < min) {
    throw new RequestError(400, message);
  }
  return value;
}

function requirePresentationSize(value) {
  const size = typeof value === 'string' && /^[1-9]\d*$/.test(value) ? Number(value) : value;
  return requireInteger(size, 1, 'La presentación debe contener un número entero positivo de unidades.');
}

function readMovementItems(items, message) {
  return items.map((item) => {
    requireObject(item, message);
    if (typeof item.productId !== 'string' && !Number.isSafeInteger(item.productId)) {
      throw new RequestError(400, 'Indica un identificador de producto válido.');
    }
    const productId = requireText(String(item.productId), 'El identificador del producto', 128);
    const size = requirePresentationSize(item.size);
    const quantity = requireInteger(item.quantity, 1, 'La cantidad debe ser un número entero positivo.');
    return { productId, size, quantity };
  });
}

function readProduct(input, existing) {
  const sku = requireText(input.sku, 'El código', 40);
  const name = requireText(input.name, 'El nombre', 120);
  const category = requireText(input.category, 'La categoría', 60);
  const volume = requireText(input.volume, 'El volumen', 40);
  const stock = requireInteger(
    input.stock === undefined ? (existing?.stock ?? 0) : input.stock,
    0,
    'El inventario debe ser un número entero no negativo.',
  );
  const entries = Object.entries(requireObject(input.prices, 'Agrega el precio de una presentación.'));
  if (entries.length === 0) {
    throw new RequestError(400, 'Agrega el precio de una presentación.');
  }
  const prices = {};
  for (const [key, price] of entries) {
    const size = requirePresentationSize(key);
    prices[size] = requireInteger(price, 1, 'Cada precio debe ser un número entero positivo.');
  }
  return { id: existing?.id ?? randomUUID(), sku, name, category, volume, stock, prices };
}

const maxPhotoBytes = 5 * 1024 * 1024;
const maxEncodedPhotoBytes = Math.ceil(maxPhotoBytes / 3) * 4;
const jpegSignature = Buffer.from('ffd8ff', 'hex');
const pngSignature = Buffer.from('89504e470d0a1a0a', 'hex');

function photoMimeType(content) {
  if (content.subarray(0, 3).equals(jpegSignature)) return 'image/jpeg';
  if (content.subarray(0, 8).equals(pngSignature)) return 'image/png';
  if (content.toString('latin1', 0, 4) === 'RIFF' && content.toString('latin1', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
}

function readProductPhoto(value) {
  if (value === undefined || value === null) return value;
  const encodingMessage = 'La foto debe enviarse en base64 válido.';
  const sizeMessage = 'La foto debe pesar 5 MiB o menos.';
  if (typeof value !== 'string' || value.length === 0) throw new RequestError(400, encodingMessage);
  if (value.length > maxEncodedPhotoBytes) throw new RequestError(400, sizeMessage);

  const content = Buffer.from(value, 'base64');
  if (content.length > maxPhotoBytes) throw new RequestError(400, sizeMessage);
  if (content.toString('base64') !== value) throw new RequestError(400, encodingMessage);

  const mimeType = photoMimeType(content);
  if (!mimeType) throw new RequestError(400, 'Selecciona una foto en formato JPEG, PNG o WebP.');
  const version = createHash('sha256').update(content).digest('hex');
  return { version, mimeType, content };
}

function productPhotoUrl(id, version) {
  return version === null ? null : `/api/products/${encodeURIComponent(id)}/photo?v=${version}`;
}

function publicProduct({ photoProductId, photoVersion, ...product }) {
  if (photoProductId !== null) product.photoUrl = productPhotoUrl(product.id, photoVersion);
  return product;
}

function publicSale({ id, createdAt, method, total, cashReceived, change }, lines) {
  const sale = { id, createdAt, method, lines, total };
  if (method === 'efectivo') {
    sale.cashReceived = cashReceived;
    sale.change = change;
  }
  return sale;
}

function publicReceipt({ id, createdAt, supplier, supplierId, reference, totalUnits }, lines) {
  return { id, createdAt, supplier, supplierId, reference, totalUnits, lines };
}

function publicSupplier(supplier) {
  return { ...supplier, active: Boolean(supplier.active) };
}

function openStore(file, { seedDemo = true } = {}) {
  const { db, insert } = openDatabase(file, seedDemo);
  const productsWithPhotos = `
    SELECT products.id, sku, name, category, volume, stock,
      product_photos.product_id AS photoProductId, product_photos.version AS photoVersion
    FROM products LEFT JOIN product_photos ON product_photos.product_id = products.id
  `;
  const allProducts = db.prepare(`${productsWithPhotos} ORDER BY products.sequence`);
  const allPrices = db.prepare('SELECT product_id AS productId, size, price FROM product_prices');
  const productById = db.prepare(`${productsWithPhotos} WHERE products.id = ?`);
  const productBySku = db.prepare('SELECT id FROM products WHERE sku_key = ?');
  const pricesByProduct = db.prepare('SELECT size, price FROM product_prices WHERE product_id = ?').raw();
  const updateProduct = db.prepare(`
    UPDATE products
    SET sku = @sku, sku_key = @skuKey, name = @name, category = @category, volume = @volume, stock = @stock
    WHERE id = @id
  `);
  const clearPrices = db.prepare('DELETE FROM product_prices WHERE product_id = ?');
  const updateStock = db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?');
  const photoByProduct = db.prepare(`
    SELECT version, mime_type AS mimeType, content
    FROM product_photos WHERE product_id = ? AND version IS NOT NULL
  `);
  const upsertPhoto = db.prepare(`
    INSERT INTO product_photos (product_id, version, mime_type, content)
    VALUES (@id, @version, @mimeType, @content)
    ON CONFLICT (product_id) DO UPDATE SET
      version = excluded.version, mime_type = excluded.mime_type, content = excluded.content
  `);

  const saleColumns = `
    id, created_at AS createdAt, method, total, cash_received AS cashReceived, change_due AS change
  `;
  const lineColumns = 'product_id AS productId, name, size, quantity, unit_price AS unitPrice, subtotal';
  const allSales = db.prepare(`SELECT ${saleColumns} FROM sales ORDER BY sequence DESC`);
  const allLines = db.prepare(`SELECT sale_id AS saleId, ${lineColumns} FROM sale_lines ORDER BY sale_id, position`);
  const saleByRequest = db.prepare(`SELECT ${saleColumns}, fingerprint FROM sales WHERE request_id = ?`);
  const linesBySale = db.prepare(`SELECT ${lineColumns} FROM sale_lines WHERE sale_id = ? ORDER BY position`);
  const receiptColumns = 'id, created_at AS createdAt, supplier, supplier_id AS supplierId, reference, total_units AS totalUnits';
  const receiptLineColumns = 'product_id AS productId, name, size, quantity, units';
  const allReceipts = db.prepare(`SELECT ${receiptColumns} FROM receipts ORDER BY sequence DESC`);
  const allReceiptLines = db.prepare(`
    SELECT receipt_id AS receiptId, ${receiptLineColumns}
    FROM receipt_lines ORDER BY receipt_id, position
  `);
  const receiptByRequest = db.prepare(`SELECT ${receiptColumns}, fingerprint FROM receipts WHERE request_id = ?`);
  const linesByReceipt = db.prepare(`
    SELECT ${receiptLineColumns} FROM receipt_lines WHERE receipt_id = ? ORDER BY position
  `);
  const supplierColumns = 'id, name, tax_id AS taxId, phone, active';
  const allSuppliers = db.prepare(`SELECT ${supplierColumns} FROM suppliers ORDER BY name_key`);
  const supplierById = db.prepare(`SELECT ${supplierColumns} FROM suppliers WHERE id = ?`);
  const supplierByName = db.prepare('SELECT id FROM suppliers WHERE name_key = ?');
  const supplierByTaxId = db.prepare('SELECT id FROM suppliers WHERE tax_key = ?');
  const insertSupplier = db.prepare(`
    INSERT INTO suppliers (id, name, name_key, tax_id, tax_key, phone, active)
    VALUES (@id, @name, @nameKey, @taxId, @taxKey, @phone, @active)
  `);
  const updateSupplier = db.prepare(`
    UPDATE suppliers SET
      name = @name, name_key = @nameKey, tax_id = @taxId, tax_key = @taxKey, phone = @phone, active = @active
    WHERE id = @id
  `);

  const listProducts = db.transaction(() => {
    const products = new Map(allProducts.all().map((row) => [row.id, { ...publicProduct(row), prices: {} }]));
    for (const { productId, size, price } of allPrices.all()) products.get(productId).prices[size] = price;
    return [...products.values()];
  });

  const listSales = db.transaction(() => {
    const sales = new Map(allSales.all().map((sale) => [sale.id, publicSale(sale, [])]));
    for (const { saleId, ...line } of allLines.all()) sales.get(saleId).lines.push(line);
    return [...sales.values()];
  });

  const listReceipts = db.transaction(() => {
    const receipts = new Map(allReceipts.all().map((receipt) => [receipt.id, publicReceipt(receipt, [])]));
    for (const { receiptId, ...line } of allReceiptLines.all()) receipts.get(receiptId).lines.push(line);
    return [...receipts.values()];
  });

  function findProduct(id) {
    const product = productById.get(id);
    if (!product) throw new RequestError(404, 'Producto no encontrado.');
    return { ...publicProduct(product), prices: Object.fromEntries(pricesByProduct.all(id)) };
  }

  function findProductPhoto(id) {
    const photo = photoByProduct.get(id);
    if (!photo) throw new RequestError(404, 'Foto del producto no encontrada.');
    return photo;
  }

  function findSupplier(id) {
    const supplier = supplierById.get(id);
    if (!supplier) throw new RequestError(404, 'Proveedor no encontrado.');
    return publicSupplier(supplier);
  }

  const saveSupplier = db.transaction((input, id) => {
    const existing = id === undefined ? undefined : findSupplier(id);
    const name = requireText(input.name === undefined ? existing?.name : input.name, 'El nombre', 120);
    const taxId = readOptionalText(input.taxId === undefined ? existing?.taxId : input.taxId, 'El NIT o documento', 40);
    const phone = readOptionalText(input.phone === undefined ? existing?.phone : input.phone, 'El teléfono', 40);
    const active = input.active === undefined ? (existing?.active ?? true) : input.active;
    if (typeof active !== 'boolean') throw new RequestError(400, 'El estado del proveedor debe ser activo o inactivo.');

    const nameKey = name.toLowerCase();
    const compactTaxId = taxId.replace(/[.\s-]+/g, '');
    const taxKey = (compactTaxId || taxId).toLowerCase() || null;
    const duplicateName = supplierByName.get(nameKey);
    if (duplicateName && duplicateName.id !== id) {
      throw new RequestError(409, 'Ya existe un proveedor con ese nombre.');
    }
    const duplicateTaxId = taxKey && supplierByTaxId.get(taxKey);
    if (duplicateTaxId && duplicateTaxId.id !== id) {
      throw new RequestError(409, 'Ya existe un proveedor con ese NIT o documento.');
    }

    const supplier = { id: id ?? randomUUID(), name, taxId, phone, active };
    const statement = existing ? updateSupplier : insertSupplier;
    statement.run({ ...supplier, nameKey, taxKey, active: Number(active) });
    return supplier;
  });

  const saveProduct = db.transaction((input, id) => {
    const existing = id === undefined ? undefined : findProduct(id);
    const product = readProduct(input, existing);
    const photo = readProductPhoto(input.photo);
    const skuKey = product.sku.toLowerCase();
    const duplicate = productBySku.get(skuKey);
    if (duplicate && duplicate.id !== id) throw new RequestError(409, 'Ya existe un producto con ese código.');
    if (existing) {
      updateProduct.run({ ...product, skuKey });
      clearPrices.run(id);
      insert.prices(product);
    } else {
      insert.product(product);
    }
    if (photo !== undefined) {
      const picture = photo ?? { version: null, mimeType: null, content: null };
      upsertPhoto.run({ id: product.id, ...picture });
      product.photoUrl = productPhotoUrl(product.id, picture.version);
    } else if (existing?.photoUrl !== undefined) {
      product.photoUrl = existing.photoUrl;
    }
    return product;
  });

  const adjustStock = db.transaction((id, delta) => {
    if (!Number.isSafeInteger(delta) || delta === 0) {
      throw new RequestError(400, 'El ajuste debe ser un número entero distinto de cero.');
    }
    const existing = findProduct(id);
    const stock = existing.stock + delta;
    if (stock < 0) throw new RequestError(409, `Solo hay ${existing.stock} unidades disponibles.`);
    requireInteger(stock, 0, 'El inventario resultante supera el límite permitido.');
    updateStock.run(delta, id);
    return { ...existing, stock };
  });

  const recordSale = db.transaction((input) => {
    const { method, items, expectedTotal, cashReceived } = input;
    if (!paymentMethods.includes(method)) {
      throw new RequestError(400, 'Selecciona un método de pago válido.');
    }
    if (!Array.isArray(items) || items.length === 0) {
      throw new RequestError(400, 'Agrega productos a la venta.');
    }
    if (expectedTotal !== undefined) {
      requireInteger(expectedTotal, 1, 'El total esperado debe ser un número entero positivo.');
    }
    const saleItems = readMovementItems(items, 'Cada artículo de la venta debe indicar producto, presentación y cantidad.');

    let requestId;
    let fingerprint;
    if (input.requestId !== undefined) {
      requestId = requireText(input.requestId, 'El identificador de la solicitud', 128);
      fingerprint = createHash('sha256')
        .update(JSON.stringify({ method, items: saleItems, expectedTotal, cashReceived }))
        .digest('hex');
      const previous = saleByRequest.get(requestId);
      if (previous) {
        if (fingerprint !== previous.fingerprint) {
          throw new RequestError(409, 'Esta solicitud de cobro ya se usó con otros datos.');
        }
        return publicSale(previous, linesBySale.all(previous.id));
      }
    }

    const unitsByProduct = new Map();
    const lines = [];
    let total = 0;
    for (const { productId, size, quantity } of saleItems) {
      const product = findProduct(productId);
      if (!Object.hasOwn(product.prices, size)) {
        throw new RequestError(400, `La presentación seleccionada no está disponible para ${product.name}.`);
      }
      const units = (unitsByProduct.get(product.id) ?? 0) + size * quantity;
      if (units > product.stock) {
        throw new RequestError(409, `Solo hay ${product.stock} unidades de ${product.name} disponibles.`);
      }
      unitsByProduct.set(product.id, units);
      const unitPrice = product.prices[size];
      const subtotal = unitPrice * quantity;
      total = requireInteger(total + subtotal, 1, 'El total de la venta supera el límite permitido.');
      lines.push({ productId: product.id, name: product.name, size, quantity, unitPrice, subtotal });
    }
    if (expectedTotal !== undefined && total !== expectedTotal) {
      throw new RequestError(409, 'Los precios cambiaron. Revisa el total antes de cobrar.');
    }

    const sale = { id: randomUUID(), createdAt: new Date().toISOString(), method, lines, total };
    if (method === 'efectivo') {
      sale.cashReceived = requireInteger(
        cashReceived ?? total,
        total,
        'El efectivo recibido debe ser un número entero igual o superior al total.',
      );
      sale.change = sale.cashReceived - total;
    }
    for (const [productId, units] of unitsByProduct) updateStock.run(-units, productId);
    insert.sale({ ...sale, requestId, fingerprint });
    return sale;
  });

  const recordReceipt = db.transaction((input) => {
    const reference = readOptionalText(input.reference, 'La referencia', 80);
    if (!Array.isArray(input.items) || input.items.length === 0) {
      throw new RequestError(400, 'Agrega productos a la entrada de mercancía.');
    }
    const items = readMovementItems(input.items, 'Cada renglón de la entrada debe indicar producto, presentación y cantidad.');

    const requestId = input.requestId === undefined
      ? undefined
      : requireText(input.requestId, 'El identificador de la solicitud', 128);
    const previous = requestId === undefined ? undefined : receiptByRequest.get(requestId);
    const selection = previous && input.supplierId === undefined
      ? { supplier: requireText(input.supplier, 'El proveedor', 120) }
      : { supplierId: requireText(input.supplierId, 'El identificador del proveedor', 128) };

    let fingerprint;
    if (requestId !== undefined) {
      fingerprint = createHash('sha256')
        .update(JSON.stringify({ ...selection, reference, items }))
        .digest('hex');
      if (previous) {
        if (fingerprint !== previous.fingerprint) {
          throw new RequestError(409, 'Esta solicitud de entrada ya se usó con otros datos.');
        }
        return publicReceipt(previous, linesByReceipt.all(previous.id));
      }
    }

    const { id: supplierId, name: supplier, active } = findSupplier(selection.supplierId);
    if (!active) throw new RequestError(409, 'El proveedor seleccionado está inactivo.');

    const unitsByProduct = new Map();
    const lines = [];
    let totalUnits = 0;
    for (const { productId, size, quantity } of items) {
      const product = findProduct(productId);
      const units = requireInteger(size * quantity, 1, 'La cantidad de unidades del renglón supera el límite permitido.');
      const productUnits = (unitsByProduct.get(productId) ?? 0) + units;
      requireInteger(product.stock + productUnits, 1, `El inventario de ${product.name} supera el límite permitido.`);
      totalUnits = requireInteger(totalUnits + units, 1, 'El total de unidades de la entrada supera el límite permitido.');
      unitsByProduct.set(productId, productUnits);
      lines.push({ productId, name: product.name, size, quantity, units });
    }

    const receipt = { id: randomUUID(), createdAt: new Date().toISOString(), supplier, supplierId, reference, totalUnits, lines };
    insert.receipt({ ...receipt, requestId, fingerprint });
    for (const [productId, units] of unitsByProduct) updateStock.run(units, productId);
    return receipt;
  });

  return {
    listProducts,
    listSales,
    listReceipts,
    listSuppliers: () => allSuppliers.all().map(publicSupplier),
    findProductPhoto,
    saveProduct: saveProduct.immediate,
    saveSupplier: saveSupplier.immediate,
    adjustStock: adjustStock.immediate,
    recordSale: recordSale.immediate,
    recordReceipt: recordReceipt.immediate,
    close: () => db.close(),
  };
}

module.exports = { openStore, RequestError, maxEncodedPhotoBytes };
