-- 상담·강사 등록 버튼 클릭 수 기록 (3D 개조 전후 비교용)
CREATE TABLE IF NOT EXISTS cta_clicks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  path TEXT,
  host TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
