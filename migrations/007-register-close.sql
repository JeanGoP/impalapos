CREATE TABLE register_closures (
  date TEXT NOT NULL PRIMARY KEY,
  closed_at TEXT NOT NULL,
  initial_cash INTEGER NOT NULL CHECK (initial_cash BETWEEN 0 AND 9007199254740991),
  cash_sales INTEGER NOT NULL CHECK (cash_sales BETWEEN 0 AND 9007199254740991),
  expected_cash INTEGER NOT NULL CHECK (
    expected_cash BETWEEN 0 AND 9007199254740991 AND expected_cash = initial_cash + cash_sales
  ),
  counted_cash INTEGER NOT NULL CHECK (counted_cash BETWEEN 0 AND 9007199254740991),
  difference INTEGER NOT NULL CHECK (difference = counted_cash - expected_cash)
) STRICT;

CREATE INDEX sales_report_time ON sales (unixepoch(created_at));
