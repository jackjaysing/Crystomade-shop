-- 配飾細項新增「生活」
-- 在 Supabase SQL Editor 執行一次即可（subcategory 為 TEXT，無需改欄位型別）

COMMENT ON COLUMN products.subcategory IS
  '配飾：手鐲、手排、墜鍊、戒指、生活；擺件：龍龜、貔貅、原礦、晶盆、其他；礦石：原石、晶鎮、晶球、晶洞、碎石；手串為 NULL';
