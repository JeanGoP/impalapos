CREATE TABLE suppliers (
  id TEXT NOT NULL PRIMARY KEY,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL UNIQUE,
  tax_id TEXT NOT NULL DEFAULT '',
  tax_key TEXT UNIQUE,
  phone TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
) STRICT;

ALTER TABLE receipts ADD COLUMN supplier_id TEXT REFERENCES suppliers (id);

CREATE TRIGGER receipts_require_supplier_on_insert
BEFORE INSERT ON receipts WHEN NEW.supplier_id IS NULL
BEGIN
  SELECT RAISE(ABORT, 'receipts.supplier_id is required');
END;

CREATE TRIGGER receipts_require_supplier_on_update
BEFORE UPDATE OF supplier_id ON receipts WHEN NEW.supplier_id IS NULL
BEGIN
  SELECT RAISE(ABORT, 'receipts.supplier_id is required');
END;
