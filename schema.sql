CREATE TABLE products (
  sequence INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  sku TEXT NOT NULL,
  sku_key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  volume TEXT NOT NULL,
  stock INTEGER NOT NULL CHECK (stock >= 0)
) STRICT;

CREATE TABLE product_prices (
  product_id TEXT NOT NULL REFERENCES products (id),
  size INTEGER NOT NULL CHECK (size IN (1, 6, 24, 30)),
  price INTEGER NOT NULL CHECK (price > 0),
  PRIMARY KEY (product_id, size)
) STRICT;

CREATE TABLE sales (
  sequence INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('efectivo', 'tarjeta', 'transferencia')),
  total INTEGER NOT NULL CHECK (total > 0),
  cash_received INTEGER,
  change_due INTEGER,
  request_id TEXT UNIQUE,
  fingerprint TEXT,
  CHECK ((request_id IS NULL) = (fingerprint IS NULL)),
  CHECK (
    (method = 'efectivo' AND cash_received IS NOT NULL AND cash_received >= total
      AND change_due IS NOT NULL AND change_due = cash_received - total)
    OR (method <> 'efectivo' AND cash_received IS NULL AND change_due IS NULL)
  )
) STRICT;

CREATE TABLE sale_lines (
  sale_id TEXT NOT NULL REFERENCES sales (id),
  position INTEGER NOT NULL CHECK (position >= 0),
  product_id TEXT NOT NULL REFERENCES products (id),
  name TEXT NOT NULL,
  size INTEGER NOT NULL CHECK (size IN (1, 6, 24, 30)),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price INTEGER NOT NULL CHECK (unit_price > 0),
  subtotal INTEGER NOT NULL CHECK (subtotal = quantity * unit_price),
  PRIMARY KEY (sale_id, position)
) STRICT;
