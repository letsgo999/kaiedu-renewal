// 강사 매칭 점수 계산 (순수 함수 — DB·API 의존 없음)
//
// 원칙: 강사의 "업종·직무 도메인 전문성"(그 분야에서 몇 년 일했는지, 그 분야 강의 이력이 얼마나 풍부한지)을
//       가장 크게 본다. AI 기술 태그는 보조 점수. 전공·자격증 여부는 점수에 넣지 않는다.
//
//  [업종 도메인]  (최대 80)  강사 소개·경력 글에 업종 관련어가 있을 때
//     기본 25 + 근무/경력 연수 1년당 2점(최대 15년=30) + 관련 강의 이력 10 + 강의 규모(회·명·시수) 5
//     + 관련 언급이 많을수록 2점씩(최대 10)
//  [직무 도메인]  (최대 44)  같은 방식: 기본 12 + 연수 1년당 1점(최대 15) + 강의 이력 6 + 규모 3 + 언급량(최대 8)
//  [AI 기술 태그] (최대 18)  커리큘럼에 필요한 전문 분야 태그 1개당 6점
//  [고민 키워드]  (최대 12)  경력 글에 등장하는 키워드 1개당 4점
//  [기타]  교육 형태 정확 일치 +2, 바이브 배지 +2 (교육 목표가 '직접 개발'이면 +8)
//  [제외]  온라인 희망 → 오프라인 전용 강사 제외 / 오프라인 희망 → 온라인 전용 강사 제외
//          업종·직무·태그·키워드가 하나도 맞지 않으면 추천하지 않음
//  동점이면: 업종 점수 → 직무 점수 → 태그 일치 수 → 최근 정보 수정순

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

export type DomainEvidence = { terms: string[]; years: number; lecture: boolean; volume: boolean; mentions: number };

const YEARS_RE = /(?<!\d)(\d{1,2})\s*년/g;
const LECTURE_RE = /강의|강연|출강|강사|교육|연수|수료|워크숍/;
const VOLUME_RE = /\d[\d,]*\s*(회|명|시수|시간|기)|\d+\s*만\s*명/;

// 업종/직무 관련어가 나온 자리 주변에서 근무·경력 연수와 강의 이력을 읽어낸다
export function domainEvidence(text: string, terms: string[]): DomainEvidence {
  const src = String(text || '');
  const ev: DomainEvidence = { terms: [], years: 0, lecture: false, volume: false, mentions: 0 };
  for (const term of terms) {
    if (!term) continue;
    let pos = src.indexOf(term);
    while (pos >= 0) {
      ev.mentions++;
      if (!ev.terms.includes(term)) ev.terms.push(term);
      const near = src.slice(Math.max(0, pos - 12), pos + term.length + 25);
      for (const m of near.matchAll(YEARS_RE)) {
        const y = parseInt(m[1], 10);
        if (y > 0 && y <= 50) ev.years = Math.max(ev.years, y);
      }
      const wide = src.slice(Math.max(0, pos - 30), pos + term.length + 40);
      if (LECTURE_RE.test(wide)) ev.lecture = true;
      if (VOLUME_RE.test(wide)) ev.volume = true;
      pos = src.indexOf(term, pos + term.length);
    }
  }
  return ev;
}

function domainScore(ev: DomainEvidence, w: { base: number; perYear: number; lecture: number; volume: number; mentionMax: number }): number {
  if (ev.mentions === 0) return 0;
  return w.base
    + Math.min(ev.years, 15) * w.perYear
    + (ev.lecture ? w.lecture : 0)
    + (ev.volume ? w.volume : 0)
    + Math.min((ev.mentions - 1) * 2, w.mentionMax);
}

function describe(label: string, ev: DomainEvidence): string {
  const parts = [`${label} 분야`];
  if (ev.years) parts.push(`경력 ${ev.years}년`);
  if (ev.lecture) parts.push(ev.volume ? '관련 강의 이력 풍부' : '관련 강의 이력');
  return `${parts.join(' · ')} (${ev.terms.slice(0, 2).join('·')})`;
}

export function scoreInstructor(inst: any, input: MatchInput): MatchedInstructor | null {
  if (!formatAllowed(input.format_pref, inst.lecture_format)) return null;

  const tags = parseArr(inst.specialty_tags);
  const tagSet = new Set(tags.map(norm));
  const profileText = [inst.bio_short, inst.career_summary].filter(Boolean).join('\n');

  const reasons: string[] = [];

  // 1) 업종 도메인 (가장 큰 비중)
  let industryScore = 0;
  const indTerms = input.industry ? INDUSTRY_TERMS[input.industry] : undefined;
  if (indTerms) {
    const ev = domainEvidence(profileText, indTerms);
    industryScore = domainScore(ev, { base: 25, perYear: 2, lecture: 10, volume: 5, mentionMax: 10 });
    if (industryScore) reasons.push(describe(input.industry!, ev));
  }

  // 2) 직무 도메인
  let jobScore = 0;
  const jobTerms = input.job_role ? JOB_TERMS[input.job_role] : undefined;
  if (jobTerms) {
    const ev = domainEvidence(profileText, jobTerms);
    jobScore = domainScore(ev, { base: 12, perYear: 1, lecture: 6, volume: 3, mentionMax: 8 });
    if (jobScore) reasons.push(describe(`${input.job_role} 직무`, ev).replace(' 직무 분야', ' 직무'));
  }

  // 3) AI 기술 태그 (보조)
  const matchedTags = input.tags.filter(t => tagSet.has(norm(t)));
  const tagScore = Math.min(matchedTags.length, 3) * 6;
  if (matchedTags.length) reasons.push(`필요 AI 분야: ${matchedTags.join(', ')}`);

  // 4) 고민 키워드 (태그와 겹치는 키워드 제외)
  const freeKw = input.keywords.filter(k => k && !matchedTags.some(t => norm(t) === norm(k)));
  const kwHits = findTerms(profileText, freeKw);
  const kwScore = Math.min(kwHits.length, 3) * 4;
  if (kwHits.length) reasons.push(`경력에 '${kwHits.slice(0, 3).join(', ')}' 포함`);

  const relevance = industryScore + jobScore + tagScore + kwScore;
  if (relevance === 0) return null; // 배지·형태만으로는 추천하지 않음

  let score = relevance;
  if (input.format_pref && inst.lecture_format === input.format_pref) {
    score += 2;
    reasons.push(`${input.format_pref} 강의 전문`);
  }
  if (inst.is_vibe_coder === 1 || inst.is_vibe_coder === true) {
    if (input.goal === '직접 개발') { score += 8; reasons.push('바이브 코딩 실전 경험 (직접 개발 목표)'); }
    else score += 2;
  }

  return { ...inst, match_score: score, match_reasons: reasons, _ind: industryScore, _job: jobScore, _tagHits: matchedTags.length };
}

export function matchInstructors(input: MatchInput, instructors: any[], limit = 3): MatchedInstructor[] {
  return instructors
    .map(inst => scoreInstructor(inst, input))
    .filter((x): x is MatchedInstructor => x !== null)
    .sort((a, b) =>
      b.match_score - a.match_score ||
      b._ind - a._ind ||
      b._job - a._job ||
      b._tagHits - a._tagHits ||
      String(b.updated_at || '').localeCompare(String(a.updated_at || ''))
    )
    .slice(0, limit)
    .map(({ _ind, _job, _tagHits, ...rest }) => rest as MatchedInstructor);
}
