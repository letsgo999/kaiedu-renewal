// 강사 매칭 점수 계산 (순수 함수 — DB·API 의존 없음)
//
// 점수 구성 (최대 100점 근처)
//  - 전문 분야 태그 일치 : 태그 1개당 +15 (최대 45)      ← Claude가 13개 마스터 태그 중에서 고른 TAGS
//  - 업종(분야) 경험     : 강사 소개·경력에 업종 관련어가 있으면 +20
//  - 직무 경험           : 강사 소개·경력에 직무 관련어가 있으면 +15 (태그는 1)에서 이미 반영)
//  - 고민 키워드         : 강사 소개·경력에 등장하는 KEYWORDS 1개당 +5 (최대 15)
//  - 바이브 코딩 배지    : 교육 목표가 '직접 개발'이면 +10, 그 외 +3 (가산점만)
//  - 교육 형태           : 온라인 희망 → 오프라인 전용 강사 제외 / 오프라인 희망 → 온라인 전용 강사 제외
//                          (형태가 정확히 같으면 +3)
//  동점이면: 일치 태그 수 → 업종·직무 일치 수 → 최근 정보 수정순

export type MatchInput = {
  tags: string[];            // 마스터 태그 중 선택된 것
  keywords: string[];        // 자유 키워드
  industry?: string;
  job_role?: string;
  goal?: string;
  format_pref?: string;
};

export type MatchedInstructor = {
  [k: string]: any;
  match_score: number;
  match_reasons: string[];
};

// 업종·직무별 관련어 (강사 소개·경력 글에서 찾을 단어)
export const INDUSTRY_TERMS: Record<string, string[]> = {
  '제조': ['제조', '생산', '공장', '스마트팩토리', '품질'],
  'IT': ['IT', '소프트웨어', 'SW', '개발', '플랫폼'],
  '금융': ['금융', '보험', '은행', '증권', '카드사', '핀테크', '자산', '금융경제'],
  '의료': ['의료', '병원', '헬스케어', '제약', '신약', '바이오'],
  '교육': ['교육', '학교', '대학', '교수설계', 'HRD', '평생교육'],
  '공공': ['공공', '공무원', '지자체', '정부', '공공기관'],
};

export const JOB_TERMS: Record<string, string[]> = {
  '마케팅': ['마케팅', '마케터', '홍보', '광고', '브랜딩', 'SNS'],
  '인사': ['인사', 'HR', 'HRD', '채용', '조직문화', '교육훈련'],
  '기획': ['기획', '전략', '사업개발', '신규 사업', '컨설팅'],
  '영업': ['영업', '세일즈', '고객관리', 'CRM', '판매'],
  '개발': ['개발', '프로그래밍', '코딩', '엔지니어', 'SW'],
  '관리': ['관리', '경영', '총무', '운영', '재무'],
};

const norm = (s: string) => String(s || '').replace(/\s+/g, '').toLowerCase();

function parseArr(v: any): string[] {
  if (Array.isArray(v)) return v.map(String);
  try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a.map(String) : []; } catch { return []; }
}

function findTerms(text: string, terms: string[]): string[] {
  const t = norm(text);
  return terms.filter(term => term && t.includes(norm(term)));
}

function formatAllowed(pref: string | undefined, lectureFormat: string | undefined): boolean {
  const lf = String(lectureFormat || '').trim();
  if (!pref || !lf) return true;
  if (pref === '온라인') return lf !== '오프라인';
  if (pref === '오프라인') return lf !== '온라인';
  return true; // '혼합' 희망은 모두 허용
}

export function scoreInstructor(inst: any, input: MatchInput): MatchedInstructor | null {
  if (!formatAllowed(input.format_pref, inst.lecture_format)) return null;

  const tags = parseArr(inst.specialty_tags);
  const tagSet = new Set(tags.map(norm));
  const profileText = [inst.bio_short, inst.career_summary].filter(Boolean).join(' ');

  let score = 0;
  const reasons: string[] = [];

  // 1) 전문 분야 태그
  const matchedTags = input.tags.filter(t => tagSet.has(norm(t)));
  if (matchedTags.length) {
    score += Math.min(matchedTags.length, 3) * 15;
    reasons.push(`필요 분야 일치: ${matchedTags.join(', ')}`);
  }

  // 2) 업종 경험
  let domainHits = 0;
  const indTerms = input.industry ? INDUSTRY_TERMS[input.industry] : undefined;
  if (indTerms) {
    const hit = findTerms(profileText, indTerms);
    if (hit.length) {
      score += 20; domainHits++;
      reasons.push(`${input.industry} 분야 경력 (${hit.slice(0, 2).join('·')})`);
    }
  }

  // 3) 직무 경험
  const jobTerms = input.job_role ? JOB_TERMS[input.job_role] : undefined;
  if (jobTerms) {
    const hit = findTerms(profileText, jobTerms);
    if (hit.length) {
      score += 15; domainHits++;
      reasons.push(`${input.job_role} 직무 관련 (${hit.slice(0, 2).join('·')})`);
    }
  }

  // 4) 고민 키워드 (태그와 겹치는 키워드는 이미 반영했으므로 제외)
  const freeKw = input.keywords.filter(k => k && !matchedTags.some(t => norm(t) === norm(k)));
  const kwHits = findTerms(profileText, freeKw);
  if (kwHits.length) {
    score += Math.min(kwHits.length, 3) * 5;
    reasons.push(`경력에 '${kwHits.slice(0, 3).join(', ')}' 포함`);
  }

  const relevance = score;

  // 5) 교육 형태 정확 일치
  if (input.format_pref && inst.lecture_format === input.format_pref) {
    score += 3;
    reasons.push(`${input.format_pref} 강의 전문`);
  }

  // 6) 바이브 코딩 (가산점)
  if (inst.is_vibe_coder === 1 || inst.is_vibe_coder === true) {
    if (input.goal === '직접 개발') { score += 10; reasons.push('바이브 코딩 실전 경험 (직접 개발 목표)'); }
    else { score += 3; }
  }

  // 관련성이 전혀 없으면 추천하지 않음 (배지·형태만으로 추천되는 일 방지)
  if (relevance === 0) return null;

  return { ...inst, match_score: score, match_reasons: reasons, _tagHits: matchedTags.length, _domainHits: domainHits };
}

export function matchInstructors(input: MatchInput, instructors: any[], limit = 3): MatchedInstructor[] {
  return instructors
    .map(inst => scoreInstructor(inst, input))
    .filter((x): x is MatchedInstructor => x !== null)
    .sort((a, b) =>
      b.match_score - a.match_score ||
      b._tagHits - a._tagHits ||
      b._domainHits - a._domainHits ||
      String(b.updated_at || '').localeCompare(String(a.updated_at || ''))
    )
    .slice(0, limit)
    .map(({ _tagHits, _domainHits, ...rest }) => rest as MatchedInstructor);
}
