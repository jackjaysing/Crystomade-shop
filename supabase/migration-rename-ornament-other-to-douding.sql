-- 擺件細項「其他」改名為「豆丁」
-- 在 Supabase SQL Editor 執行一次即可

UPDATE products
SET subcategory = '豆丁'
WHERE category = '擺件' AND subcategory = '其他';

COMMENT ON COLUMN products.subcategory IS
  '配飾：手鐲、手排、墜鍊、戒指、生活；擺件：龍龜、貔貅、原礦、晶盆、豆丁；礦石：原石、晶鎮、晶球、晶洞、碎石；手串為 NULL';
