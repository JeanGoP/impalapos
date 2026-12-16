ALTER TABLE products ADD COLUMN costed_units INTEGER NOT NULL DEFAULT 0
  CHECK (costed_units BETWEEN 0 AND stock);

ALTER TABLE products ADD COLUMN stock_cost INTEGER NOT NULL DEFAULT 0
  CHECK (stock_cost BETWEEN 0 AND 9007199254740991 AND (costed_units > 0 OR stock_cost = 0));

ALTER TABLE receipts ADD COLUMN total_cost INTEGER CHECK (total_cost BETWEEN 0 AND 9007199254740991);

ALTER TABLE receipt_lines ADD COLUMN purchase_cost INTEGER CHECK (purchase_cost BETWEEN 0 AND 9007199254740991);

ALTER TABLE receipt_lines ADD COLUMN cost_subtotal INTEGER
  CHECK ((purchase_cost IS NULL AND cost_subtotal IS NULL) OR (
    purchase_cost IS NOT NULL AND cost_subtotal IS NOT NULL
    AND cost_subtotal BETWEEN 0 AND 9007199254740991 AND cost_subtotal = purchase_cost * quantity
  ));

ALTER TABLE sales ADD COLUMN total_cost INTEGER CHECK (total_cost BETWEEN 0 AND 9007199254740991);

ALTER TABLE sale_lines ADD COLUMN cost_subtotal INTEGER CHECK (cost_subtotal BETWEEN 0 AND 9007199254740991);
