// Claude API 호출 모듈
import type { Bindings } from './types';
import { SPECIALTY_TAGS } from './types';

const CLAUDE_MODEL = 'claude-opus-5-5';
const CLAUDE_API = 'https://api.anthropic.com/v1/messages';

const SYSTEM_PROMPT = `당신은 한국인공지능교육센터(KAIEDU)의 AI 교육 커리큘럼 전문가입니다.
사용자의 업종, 직무, AI 경험 수준, 핵심 고민, 교육 목표, 교육 형태, 예산·일정을 바탕으로 실무 중심의 맞춤형 AI 교육 커리큘럼을 설계합니다.

설계 원칙:
- 먼저 AI 경험 수준·교육 목표·교육 형태·예산·일정을 근거로 적정 총 수업 시수와 회차 구성을 정하고, 그 근거를 짧게 밝힙니다.
  (예: AI 경험이 '전혀 없음'이면 기초 실습 비중과 시수를 늘리고, '실무 활용 중'이면 심화·프로젝트 위주로 줄입니다.
   예산이나 일정이 주어지면 그 안에서 실현 가능한 시수로 맞추고, 무리하면 그 점을 알려 줍니다.)
- 주차(회차)마다 수업 시간을 적어, 합계가 총 수업 시수와 일치하게 합니다.
- 비용은 확정 견적처럼 쓰지 말고 '예상 범위'로만 적습니다.

반드시 한국어로 응답하고, 아래 마크다운 형식을 정확히 따르세요 (표는 쓰지 말고 목록으로 작성):

## 📚 [커리큘럼 제목]

### 📋 교육 설계 요약
- **교육 대상·수준**: [업종·직무, AI 경험 수준]
- **교육 목표**: ...
- **진행 형태**: ...
- **총 수업 시수**: [예: 총 18시간 = 6회 × 3시간]
- **교육 기간**: [예: 6주, 주 1회]
- **예상 비용**: [예산 대비 적합성 포함, 예상 범위]
- **시수 산정 근거**: [AI 경험·목표·형태·예산·일정을 어떻게 반영했는지 1~2문장]

### 🎯 회차별 학습 로드맵

**1주차 (3시간): [주제]**
- 학습 목표: ...
- 실습: ...
- 추천 도구: ...

**2주차 (3시간): [주제]**
- 학습 목표: ...
- 실습: ...
- 추천 도구: ...

(설계 요약의 회차 수만큼, 보통 4~8회)

### 🛠 추천 AI 도구
- 도구1: 사용 목적
- 도구2: 사용 목적

### ✨ 기대 성과
- 구체적이고 측정 가능한 성과 3~5개

### 🔑 핵심 키워드
TAGS: [아래 '강사 전문분야 목록'에서 이 커리큘럼을 가르칠 강사에게 가장 필요한 분야 2~4개를 목록 표기 그대로, 콤마로 구분]
KEYWORDS: [업종·직무·핵심 고민을 대표하는 일반 키워드 3~5개, 콤마로 구분. 예: 보험, 약관, 고객 상담]

강사 전문분야 목록: ${SPECIALTY_TAGS.join(', ')}
(TAGS와 KEYWORDS 두 줄은 응답의 맨 마지막에, 굵게 표시 없이 그대로 출력하세요.)
`;

export type CurriculumInput = {
  industry?: string;
  job_role?: string;
  ai_experience?: string;
  pain_point?: string;
  goal?: string;
  format_pref?: string;
  budget?: string;
};

export async function generateCurriculum(env: Bindings, input: CurriculumInput): Promise<{
  ok: boolean;
  curriculum?: string;
  tags?: string[];
  keywords?: string[];
  error?: string;
}> {
  if (!env.ANTHROPIC_API_KEY) {
    return { ok: false, error: 'Anthropic API 키가 설정되지 않았습니다.' };
  }

  const userPrompt = `업종: ${input.industry || '미지정'}
직무: ${input.job_role || '미지정'}
AI 경험: ${input.ai_experience || '미지정'}
핵심 고민: ${input.pain_point || '미지정'}
교육 목표: ${input.goal || '미지정'}
선호 형태: ${input.format_pref || '미지정'}
예산: ${input.budget || '미지정'}

위 정보를 바탕으로 이 사용자에게 가장 적합한 AI 교육 커리큘럼을 설계해주세요.`;

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 45000);

    const res = await fetch(CLAUDE_API, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      signal: ctrl.signal,
      body: JSON.stringify({
        model: CLAUDE_MODEL,
        max_tokens: 4096,
        output_config: { effort: 'low' },
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });
    clearTimeout(timer);

    if (!res.ok) {
      const errText = await res.text();
      return { ok: false, error: `Claude API 오류 (${res.status}): ${errText.slice(0, 200)}` };
    }

    const data: any = await res.json();
    const text: string = Array.isArray(data.content)
      ? data.content
          .filter((b: any) => b && b.type === 'text' && typeof b.text === 'string')
          .map((b: any) => b.text)
          .join('\n')
          .trim()
      : '';
    if (!text) return { ok: false, error: '응답이 비어 있습니다.' };

    const { curriculum, tags, keywords } = parseCurriculumOutput(text);
    return { ok: true, curriculum, tags, keywords };
  } catch (e: any) {
    if (e.name === 'AbortError') return { ok: false, error: '응답 시간 초과 (45초). 잠시 후 다시 시도해주세요.' };
    return { ok: false, error: e.message || '알 수 없는 오류' };
  }
}

// 커리큘럼 응답에서 TAGS / KEYWORDS 줄을 뽑아내고, 화면용 본문에서는 키워드 섹션을 제거
export function parseCurriculumOutput(text: string): { curriculum: string; tags: string[]; keywords: string[] } {
  const grab = (label: string) => {
    const m = text.match(new RegExp(`^[\\s*_>-]*${label}[\\s*_]*[:：]\\s*(.+)$`, 'mi'));
    return m ? m[1].replace(/[*_\[\]]/g, '').split(/[,，、]/).map(s => s.trim()).filter(Boolean) : [];
  };
  const keywords = grab('KEYWORDS');
  const rawTags = grab('TAGS');

  const n = (s: string) => s.replace(/\s+/g, '').toLowerCase();
  const master = SPECIALTY_TAGS as readonly string[];
  const pick = (cands: string[]) => {
    const out: string[] = [];
    for (const c of cands) {
      const hit = master.find(t => n(t) === n(c)) || master.find(t => n(c).length >= 2 && n(c) !== 'ai' && (n(t).includes(n(c)) || n(c).includes(n(t))));
      if (hit && !out.includes(hit)) out.push(hit);
    }
    return out;
  };
  let tags = pick(rawTags);
  if (tags.length === 0) tags = pick(keywords); // TAGS 줄이 없을 때 예비 처리

  // 키워드 섹션(문서 맨 끝)과 TAGS/KEYWORDS/목록 줄 제거
  let curriculum = text;
  const sec = curriculum.search(/^#{2,4}\s*🔑?\s*핵심\s*키워드.*$/m);
  if (sec >= 0) curriculum = curriculum.slice(0, sec);
  curriculum = curriculum
    .replace(/^[\s*_>-]*(TAGS|KEYWORDS)[\s*_]*[:：].*$/gmi, '')
    .replace(/^.*강사 전문분야 목록.*$/gm, '')
    .trim();

  return { curriculum, tags, keywords };
}
