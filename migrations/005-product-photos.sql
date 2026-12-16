CREATE TABLE product_photos (
  product_id TEXT NOT NULL PRIMARY KEY REFERENCES products (id) ON DELETE CASCADE,
  version TEXT,
  mime_type TEXT,
  content BLOB,
  CHECK (
    (version IS NULL AND mime_type IS NULL AND content IS NULL)
    OR (
      version IS NOT NULL AND mime_type IS NOT NULL AND content IS NOT NULL
      AND mime_type IN ('image/jpeg', 'image/png', 'image/webp')
      AND length(content) BETWEEN 1 AND 5242880
    )
  )
) STRICT;
