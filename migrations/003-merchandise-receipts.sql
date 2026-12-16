CREATE TABLE receipts (
  sequence INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  supplier TEXT NOT NULL,
  reference TEXT NOT NULL,
  total_units INTEGER NOT NULL CHECK (total_units BETWEEN 1 AND 9007199254740991),
  request_id TEXT UNIQUE,
  fingerprint TEXT,
  CHECK ((request_id IS NULL) = (fingerprint IS NULL))
) STRICT;

CREATE TABLE receipt_lines (
  receipt_id TEXT NOT NULL REFERENCES receipts (id),
  position INTEGER NOT NULL CHECK (position >= 0),
  product_id TEXT NOT NULL REFERENCES products (id),
  name TEXT NOT NULL,
  size INTEGER NOT NULL CHECK (size BETWEEN 1 AND 9007199254740991),
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 9007199254740991),
  units INTEGER NOT NULL CHECK (units BETWEEN 1 AND 9007199254740991 AND units = size * quantity),
  PRIMARY KEY (receipt_id, position)
) STRICT;
