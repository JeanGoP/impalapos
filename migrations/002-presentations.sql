CREATE TABLE new_product_prices (
  product_id TEXT NOT NULL REFERENCES products (id),
  size INTEGER NOT NULL CHECK (size > 0),
  price INTEGER NOT NULL CHECK (price > 0),
  PRIMARY KEY (product_id, size)
) STRICT;

INSERT INTO new_product_prices (product_id, size, price)
SELECT product_id, size, price FROM product_prices;

DROP TABLE product_prices;
ALTER TABLE new_product_prices RENAME TO product_prices;

CREATE TABLE new_sale_lines (
  sale_id TEXT NOT NULL REFERENCES sales (id),
  position INTEGER NOT NULL CHECK (position >= 0),
  product_id TEXT NOT NULL REFERENCES products (id),
  name TEXT NOT NULL,
  size INTEGER NOT NULL CHECK (size > 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price INTEGER NOT NULL CHECK (unit_price > 0),
  subtotal INTEGER NOT NULL CHECK (subtotal = quantity * unit_price),
  PRIMARY KEY (sale_id, position)
) STRICT;

INSERT INTO new_sale_lines (sale_id, position, product_id, name, size, quantity, unit_price, subtotal)
SELECT sale_id, position, product_id, name, size, quantity, unit_price, subtotal FROM sale_lines;

DROP TABLE sale_lines;
ALTER TABLE new_sale_lines RENAME TO sale_lines;
