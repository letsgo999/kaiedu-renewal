-- 상담 로그에 강사 매칭 근거 저장 (어떤 키워드로 누가 왜 추천됐는지 사후 확인용)
ALTER TABLE consultations ADD COLUMN match_tags TEXT;      -- JSON 배열: 선택된 전문분야 태그
ALTER TABLE consultations ADD COLUMN match_keywords TEXT;  -- JSON 배열: 자유 키워드
ALTER TABLE consultations ADD COLUMN match_detail TEXT;    -- JSON 배열: [{id, name, score, reasons}]
