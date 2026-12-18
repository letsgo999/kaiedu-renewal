import { Hono } from 'hono';
import type { Bindings } from '../lib/types';
import {
  INDUSTRIES, JOB_ROLES, AI_EXPERIENCE_LEVELS, EDU_GOALS,
  LECTURE_FORMATS, REGIONS, SPECIALTY_TAGS,
} from '../lib/types';
import { uuid, getClientIp, safeJsonArray } from '../lib/utils';
import { generateCurriculum } from '../lib/claude';
import { matchInstructors } from '../lib/matching';

const app = new Hono<{ Bindings: Bindings }>();

// 상담 페이지 (챗봇 UI)
app.get('/', (c) => {
  const roadmapSteps = [
    { n: 1, name: '분야' },
    { n: 2, name: '직무' },
    { n: 3, name: 'AI 경험' },
    { n: 4, name: '핵심 고민' },
    { n: 5, name: '교육 목표' },
    { n: 6, name: '교육 형태' },
    { n: 7, name: '예산·일정' },
  ];

  return c.render(
    <>
      <style dangerouslySetInnerHTML={{ __html: `
        #consult-roadmap .roadmap-step {
          position: relative;
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
          gap: 3px;
        }
        #consult-roadmap .roadmap-step:not(:last-child)::after {
          content: '';
          position: absolute;
          top: 12px;
          left: calc(50% + 14px);
          right: calc(-50% + 14px);
          height: 2px;
          background: rgba(255,255,255,0.12);
          transition: background 0.35s ease;
        }
        #consult-roadmap .roadmap-step.is-done:not(:last-child)::after {
          background: linear-gradient(90deg, #00D9FF, rgba(139,92,246,0.75));
        }
        #consult-roadmap .roadmap-num {
          position: relative;
          z-index: 1;
          width: 24px;
          height: 24px;
          border-radius: 9999px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: 11px;
          font-weight: 700;
          border: 1px solid rgba(255,255,255,0.18);
          background: rgba(11,15,18,0.9);
          color: rgba(199,197,206,0.7);
          transition: all 0.25s ease;
        }
        #consult-roadmap .roadmap-step.is-active .roadmap-num {
          background: #00D9FF;
          border-color: #00D9FF;
          color: #0A0E27;
          box-shadow: 0 0 12px rgba(0,217,255,0.55);
          transform: scale(1.08);
        }
        #consult-roadmap .roadmap-step.is-done .roadmap-num {
          background: rgba(0,217,255,0.16);
          border-color: #00D9FF;
          color: #00D9FF;
        }
        #consult-roadmap .roadmap-title {
          font-size: 11px;
          font-weight: 600;
          color: rgba(199,197,206,0.65);
          line-height: 1.2;
          white-space: nowrap;
        }
        #consult-roadmap .roadmap-step.is-active .roadmap-title {
          color: #00D9FF;
        }
        #consult-roadmap .roadmap-step.is-done .roadmap-title {
          color: #e0e2e7;
        }
        #consult-roadmap .roadmap-val {
          font-size: 10px;
          color: rgba(0,217,255,0.85);
          max-width: 78px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          min-height: 13px;
          line-height: 1.2;
        }
        #consult-chat .consult-ribbon-wrap {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px;
        }
        #consult-chat .ribbon-badge {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 4px 10px;
          border-radius: 9999px;
          background: rgba(0,217,255,0.12);
          border: 1px solid rgba(0,217,255,0.35);
          color: #00D9FF;
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 0.02em;
          white-space: nowrap;
          flex-shrink: 0;
        }
        #consult-chat .consult-input-area .chip {
          font-size: 12.5px;
          padding: 5px 12px;
          border-radius: 9999px;
        }
        #consult-chat .consult-input-area .input-field {
          padding: 7px 12px;
          font-size: 13px;
        }
        #consult-chat .consult-input-area .btn {
          padding: 7px 14px;
          font-size: 12.5px;
        }
        #consult-chat .chat-msg {
          padding: 8px 13px;
          border-radius: 12px;
          line-height: 1.5;
          font-size: 13.5px;
        }
        #consult-chat { overflow: clip; }
        #consult-chat #chat-messages {
          min-height: 220px;
        }
        #consult-chat #chat-input-area {
          position: sticky;
          top: 80px;
          z-index: 20;
          backdrop-filter: blur(12px);
        }
      ` }} />

      {/* 컴팩트 히어로 */}
      <section class="px-margin-mobile md:px-margin-desktop max-w-4xl mx-auto pt-4 pb-3 md:pt-5 md:pb-4 text-center">
        <div class="inline-flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 mb-2">
          <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-glass border border-glass-border text-electric-cyan font-label-caps text-[11px]">
            <span class="material-symbols-outlined text-sm">smart_toy</span>
            POWERED BY CLAUDE OPUS 5.5
          </span>
          <span class="hidden sm:inline-flex items-center gap-3 text-xs text-on-surface-variant">
            <span class="inline-flex items-center gap-1"><span class="material-symbols-outlined text-electric-cyan text-sm">check_circle</span>회원가입 불필요</span>
            <span class="inline-flex items-center gap-1"><span class="material-symbols-outlined text-electric-cyan text-sm">check_circle</span>100% 익명</span>
            <span class="inline-flex items-center gap-1"><span class="material-symbols-outlined text-electric-cyan text-sm">check_circle</span>베타 무료</span>
          </span>
        </div>
        <h1 class="text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface leading-tight mb-1">
          7단계 진단으로 <span class="text-electric-cyan text-glow">커리큘럼과 강사</span>를 맞춤 설계해 드립니다
        </h1>
        <p class="text-xs sm:text-sm text-on-surface-variant max-w-2xl mx-auto">
          질문 7개에 답하면 Claude AI가 AI 경험·교육 목표·형태·예산·일정에 맞춰 수업 시수와 회차별 커리큘럼을 먼저 설계하고, 이어서 그 커리큘럼에 맞는 강사를 추천해 드립니다.
        </p>
      </section>

      {/* 챗봇 */}
      <div class="px-margin-mobile md:px-margin-desktop max-w-4xl mx-auto pb-8 relative z-10">
        <div id="consult-chat" class="bg-surface-container-low/85 border border-glass-border rounded-xl backdrop-blur-md shadow-2xl overflow-clip relative">
          <div class="absolute top-0 left-0 w-full h-[1px] bg-gradient-to-r from-transparent via-electric-cyan to-transparent"></div>

          {/* 윈도우 헤더 */}
          <div class="flex items-center justify-between px-4 py-2 border-b border-glass-border bg-surface-container-lowest/70">
            <div class="flex items-center gap-2">
              <div class="flex items-center gap-1.5">
                <span class="w-2.5 h-2.5 rounded-full bg-neon-violet/70"></span>
                <span class="w-2.5 h-2.5 rounded-full bg-electric-cyan/50"></span>
                <span class="w-2.5 h-2.5 rounded-full bg-on-surface-variant/30"></span>
              </div>
              <span class="font-label-caps text-[11px] text-on-surface-variant ml-1">AI CONSULT · 7단계 맞춤 진단</span>
            </div>
            <div class="flex items-center gap-2.5 font-label-caps text-[11px]">
              <span id="step-label" class="text-electric-cyan font-bold">STEP 1 · 분야</span>
              <span id="step-count" class="text-on-surface-variant">0 / 7</span>
            </div>
          </div>

          {/* 진행 바 */}
          <div class="h-1 bg-surface-container-highest overflow-hidden">
            <div id="progress-bar" class="h-full bg-gradient-to-r from-electric-cyan to-neon-violet box-glow transition-all duration-500" style="width: 0%"></div>
          </div>

          {/* 1-2-3-4-5-6-7 로드맵 내비게이션 바 */}
          <div id="consult-roadmap" class="px-3 sm:px-5 py-2.5 border-b border-glass-border bg-surface-container-lowest/45 overflow-x-auto">
            <ol class="grid grid-cols-7 min-w-[560px] gap-1 items-start">
              {roadmapSteps.map((item, idx) => (
                <li class={`roadmap-step ${idx === 0 ? 'is-active' : ''}`} data-step={idx}>
                  <span class="roadmap-num" data-step-num={idx}>{item.n}</span>
                  <span class="roadmap-title">{item.name}</span>
                  <span class="roadmap-val" data-step-val={idx}></span>
                </li>
              ))}
            </ol>
          </div>

          {/* 상단 선택지 리본 바 */}
          <div id="chat-input-area" class="consult-input-area px-4 sm:px-5 py-2.5 border-b border-electric-cyan/25 bg-surface-container-lowest/80"></div>

          {/* 컴팩트 메시지 영역 */}
          <div id="chat-messages" class="consult-msgs px-4 sm:px-5 py-3 flex flex-col gap-2"></div>
        </div>

        {/* 신뢰 라인 */}
        <div class="mt-2.5 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-on-surface-variant/80 text-xs">
          <span class="inline-flex items-center gap-1"><span class="material-symbols-outlined text-electric-cyan text-sm">shield</span> 입력 정보는 커리큘럼 설계와 강사 추천에만 사용</span>
          <span class="inline-flex items-center gap-1"><span class="material-symbols-outlined text-electric-cyan text-sm">bolt</span> 평균 응답 15초 이내</span>
        </div>
      </div>

      {/* 초기 데이터를 JS에 주입 */}
      <script
        type="application/json"
        id="consult-config"
        dangerouslySetInnerHTML={{ __html: JSON.stringify({
          industries: INDUSTRIES,
          jobRoles: JOB_ROLES,
          aiLevels: AI_EXPERIENCE_LEVELS,
          eduGoals: EDU_GOALS,
          formats: LECTURE_FORMATS,
          regions: REGIONS,
        }) }}
      />
    </>,
    { title: 'AI 커리큘럼 상담', currentPath: '/consult', variant: 'stitch' }
  );
});

// 상담 결과 생성 API
app.post('/api/generate', async (c) => {
  try {
    const ip = getClientIp(c.req.raw);
    const body = await c.req.json();

    // 어뷰징 방지: IP당 일일 제한
    const limitRow = await c.env.DB.prepare(
      `SELECT value FROM site_settings WHERE key = 'consultation_daily_limit_per_ip'`
    ).first<{ value: string }>();
    const dailyLimit = parseInt(limitRow?.value || '5');

    const today = new Date().toISOString().slice(0, 10);
    const usage = await c.env.DB.prepare(
      `SELECT COUNT(*) as cnt FROM consultations WHERE client_ip = ? AND date(created_at) = ?`
    ).bind(ip, today).first<{ cnt: number }>();

    if ((usage?.cnt || 0) >= dailyLimit) {
      return c.json({
        ok: false,
        error: `일일 상담 한도(${dailyLimit}회)에 도달했습니다. 내일 다시 이용해주세요.`,
      }, 429);
    }

    // Claude 일일 호출 한도 체크
    const claudeLimitRow = await c.env.DB.prepare(
      `SELECT value FROM site_settings WHERE key = 'claude_daily_call_limit'`
    ).first<{ value: string }>();
    const claudeDateRow = await c.env.DB.prepare(
      `SELECT value FROM site_settings WHERE key = 'claude_daily_count_date'`
    ).first<{ value: string }>();
    const claudeCountRow = await c.env.DB.prepare(
      `SELECT value FROM site_settings WHERE key = 'claude_daily_call_count'`
    ).first<{ value: string }>();

    const claudeLimit = parseInt(claudeLimitRow?.value || '500');
    let claudeCount = parseInt(claudeCountRow?.value || '0');
    if (claudeDateRow?.value !== today) {
      claudeCount = 0;
      await c.env.DB.prepare(
        `INSERT OR REPLACE INTO site_settings (key, value) VALUES ('claude_daily_count_date', ?)`
      ).bind(today).run();
    }
    if (claudeCount >= claudeLimit) {
      return c.json({ ok: false, error: '일일 AI 호출 한도에 도달했습니다. 잠시 후 다시 시도해주세요.' }, 429);
    }

    // Claude 호출
    const result = await generateCurriculum(c.env, body);
    if (!result.ok) {
      return c.json({ ok: false, error: result.error }, 502);
    }

    // 카운트 증가
    await c.env.DB.prepare(
      `INSERT OR REPLACE INTO site_settings (key, value) VALUES ('claude_daily_call_count', ?)`
    ).bind(String(claudeCount + 1)).run();

    // 상담 로그 저장 (강사 추천은 사용자가 [추천 강사 보기]를 누를 때 별도 API로 계산)
    const id = uuid();
    const tags = result.tags || [];
    const keywords = result.keywords || [];
    const baseValues = [
      id,
      body.industry || null, body.job_role || null, body.ai_experience || null,
      body.pain_point || null, body.goal || null,
      body.format_pref || null, body.budget || null, body.region || null,
      body.contact_email || null,
      result.curriculum || null,
      '[]',
      ip,
    ];
    try {
      await c.env.DB.prepare(`
        INSERT INTO consultations (
          id, industry, job_role, ai_experience, pain_point, goal,
          format_pref, budget, region, contact_email,
          generated_curriculum, matched_instructor_ids, client_ip,
          match_tags, match_keywords
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(...baseValues, JSON.stringify(tags), JSON.stringify(keywords)).run();
    } catch {
      // 0003 마이그레이션 적용 전: 기존 컬럼만 저장
      await c.env.DB.prepare(`
        INSERT INTO consultations (
          id, industry, job_role, ai_experience, pain_point, goal,
          format_pref, budget, region, contact_email,
          generated_curriculum, matched_instructor_ids, client_ip
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(...baseValues).run();
    }

    const access = await getInstructorRecommendAccess(c.env);
    return c.json({
      ok: true,
      consultation_id: id,
      curriculum: result.curriculum,
      tags,
      keywords,
      instructor_access: access, // 'free' | 'members'
    });
  } catch (e: any) {
    return c.json({ ok: false, error: e.message || '서버 오류' }, 500);
  }
});

// 강사 추천 제공 방식: site_settings.instructor_recommend_mode
//   'free'    → 누구나 (베타 기본값)
//   'members' → 유료 회원 전용 (회원 인증 연동 전까지는 잠금 안내만 표시)
async function getInstructorRecommendAccess(env: Bindings): Promise<'free' | 'members'> {
  try {
    const row = await env.DB.prepare(
      `SELECT value FROM site_settings WHERE key = 'instructor_recommend_mode'`
    ).first<{ value: string }>();
    return row?.value === 'members' ? 'members' : 'free';
  } catch {
    return 'free';
  }
}

// 상담 결과 → 추천 강사 (커리큘럼 설계 뒤 [추천 강사 보기]를 누르면 호출)
app.post('/api/instructors', async (c) => {
  try {
    const body = await c.req.json().catch(() => ({} as any));
    const consultationId = String(body.consultation_id || '');
    if (!consultationId) return c.json({ ok: false, error: '상담 정보가 없습니다.' }, 400);

    const access = await getInstructorRecommendAccess(c.env);
    if (access === 'members') {
      // TODO: 유료 회원 인증 연동 시 여기서 회원 여부 확인 후 통과
      return c.json({
        ok: false,
        locked: true,
        error: '추천 강사 보기는 유료 회원 전용 서비스입니다.',
      }, 403);
    }

    const row = await c.env.DB.prepare(
      `SELECT * FROM consultations WHERE id = ?`
    ).bind(consultationId).first<any>();
    if (!row) return c.json({ ok: false, error: '상담 기록을 찾을 수 없습니다. 다시 상담해 주세요.' }, 404);

    // 저장된 매칭 키워드 우선, 없으면(마이그레이션 전) 요청값을 검증해 사용
    const masterTags = SPECIALTY_TAGS as readonly string[];
    const tags = (row.match_tags ? safeJsonArray<string>(row.match_tags) : (Array.isArray(body.tags) ? body.tags : []))
      .map(String).filter(t => masterTags.includes(t)).slice(0, 4);
    const keywords = (row.match_keywords ? safeJsonArray<string>(row.match_keywords) : (Array.isArray(body.keywords) ? body.keywords : []))
      .map((k: any) => String(k).trim().slice(0, 20)).filter(Boolean).slice(0, 5);

    const allApproved = await c.env.DB.prepare(
      `SELECT * FROM instructors WHERE status = 'approved'`
    ).all<any>();
    const matched = matchInstructors(
      {
        tags,
        keywords,
        industry: row.industry || undefined,
        job_role: row.job_role || undefined,
        goal: row.goal || undefined,
        format_pref: row.format_pref || undefined,
      },
      allApproved.results || []
    );

    const ids = JSON.stringify(matched.map(m => m.id));
    const detail = JSON.stringify(matched.map(m => ({
      id: m.id, name: m.name, score: m.match_score, reasons: m.match_reasons,
    })));
    try {
      await c.env.DB.prepare(
        `UPDATE consultations SET matched_instructor_ids = ?, match_detail = ? WHERE id = ?`
      ).bind(ids, detail, consultationId).run();
    } catch {
      await c.env.DB.prepare(
        `UPDATE consultations SET matched_instructor_ids = ? WHERE id = ?`
      ).bind(ids, consultationId).run();
    }

    return c.json({
      ok: true,
      instructors: matched.map(m => ({
        id: m.id,
        name: m.name,
        region: m.region,
        bio_short: m.bio_short,
        specialty_tags: safeJsonArray<string>(m.specialty_tags),
        lecture_format: m.lecture_format,
        is_vibe_coder: m.is_vibe_coder === 1,
        match_score: m.match_score,
        match_reasons: m.match_reasons,
      })),
    });
  } catch (e: any) {
    return c.json({ ok: false, error: e.message || '서버 오류' }, 500);
  }
});

export default app;
