-- ============================================================
-- 商品「顯示於新上架」標記（前台新上架專區；不改動 product_category）
-- Supabase SQL Editor 執行
-- ============================================================

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS in_new_arrivals BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN products.in_new_arrivals IS
  '勾選後同步出現在前台「新上架」專區（仍保留原品類）';

CREATE INDEX IF NOT EXISTS idx_products_in_new_arrivals
  ON products (in_new_arrivals)
  WHERE in_new_arrivals = true AND deleted_at IS NULL;
