const MAX_BODY_BYTES = 2048;
const MAX_SCORE = 5_000_000;
const MAX_KILLS = 20_000;
const MAX_COMBO = 20_000;
const MAX_TOP = 20;
const RATE_LIMIT_PER_MIN = 6;
const RANK_NAMES = ['よちよち', 'たっち', 'あんよ', 'とことこ', 'むそう'];
const EXTRA_ALLOWED_ORIGINS = new Set([
  'https://shirogohaaaann201.github.io',
]);

function getTodayJst() {
  const jst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return jst.toISOString().slice(0, 10);
}

function getCorsOrigin(request, requestUrl) {
  const origin = request.headers.get('Origin');
  if (!origin) return null;
  if (origin === requestUrl.origin || EXTRA_ALLOWED_ORIGINS.has(origin)) {
    return origin;
  }
  return null;
}

function withCorsHeaders(headers, corsOrigin) {
  const h = new Headers(headers);
  if (corsOrigin) {
    h.set('Access-Control-Allow-Origin', corsOrigin);
    h.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    h.set('Access-Control-Allow-Headers', 'Content-Type');
    h.set('Access-Control-Max-Age', '86400');
    h.set('Vary', 'Origin');
  }
  return h;
}

function jsonResponse(body, status, corsOrigin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: withCorsHeaders(
      {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
      corsOrigin
    ),
  });
}

function sanitizeText(raw, maxLen) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return [...cleaned].slice(0, maxLen).join('');
}

async function readBoundedJson(request, maxBytes) {
  const cl = request.headers.get('Content-Length');
  if (cl && Number(cl) > maxBytes) {
    return { error: 'too_large' };
  }
  if (!request.body) return { error: 'empty_body' };

  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return { error: 'too_large' };
      }
      chunks.push(value);
    }
  } catch {
    return { error: 'read_error' };
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const text = new TextDecoder().decode(merged);
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { error: 'invalid_json' };
    }
    return { data };
  } catch {
    return { error: 'invalid_json' };
  }
}

async function hashClient(request, dayJst) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  const enc = new TextEncoder().encode(`yochiyochi:${dayJst}:${ip}`);
  const digest = await crypto.subtle.digest('SHA-256', enc);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < 12; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function toSafeInt(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || !Number.isInteger(n)) return null;
  return n;
}

function mapRow(row, idx) {
  const bestRank = Math.max(0, Math.min(RANK_NAMES.length - 1, Number(row.best_rank) || 0));
  return {
    id: row.id,
    rank: idx + 1,
    name: row.name,
    score: row.score,
    maxCombo: row.max_combo,
    bestRank,
    rankName: RANK_NAMES[bestRank],
    shogo: row.shogo || `${RANK_NAMES[bestRank]}剣士`,
    kills: row.kills,
    dayJst: row.day_jst,
    createdAt: row.created_at,
  };
}

async function handleGetRanking(request, url, env, corsOrigin) {
  const scope = url.searchParams.get('scope') === 'today' ? 'today' : 'all';
  const dayJst = getTodayJst();

  const stmt = scope === 'today'
    ? env.DB.prepare(
        `SELECT id, name, score, max_combo, best_rank, shogo, kills, day_jst, created_at
         FROM scores
         WHERE day_jst = ?1
         ORDER BY score DESC, id ASC
         LIMIT ?2`
      ).bind(dayJst, MAX_TOP)
    : env.DB.prepare(
        `SELECT id, name, score, max_combo, best_rank, shogo, kills, day_jst, created_at
         FROM scores
         ORDER BY score DESC, id ASC
         LIMIT ?1`
      ).bind(MAX_TOP);

  const result = await stmt.all();
  const rows = Array.isArray(result.results) ? result.results : [];
  console.log(JSON.stringify({ event: 'ranking_get', scope, count: rows.length }));
  return jsonResponse({ ok: true, scope, dayJst, items: rows.map(mapRow) }, 200, corsOrigin);
}

async function handlePostRanking(request, url, env, corsOrigin) {
  const origin = request.headers.get('Origin');
  if (origin && !corsOrigin) {
    return jsonResponse({ ok: false, error: 'origin_not_allowed' }, 403, null);
  }
  const ct = (request.headers.get('Content-Type') || '').toLowerCase();
  if (!ct.includes('application/json')) {
    return jsonResponse({ ok: false, error: 'unsupported_media_type' }, 415, corsOrigin);
  }

  const parsed = await readBoundedJson(request, MAX_BODY_BYTES);
  if (parsed.error === 'too_large') {
    return jsonResponse({ ok: false, error: 'payload_too_large' }, 413, corsOrigin);
  }
  if (parsed.error) {
    return jsonResponse({ ok: false, error: 'invalid_json' }, 400, corsOrigin);
  }

  const d = parsed.data;
  const name = sanitizeText(d.name, 12);
  if (!name) {
    return jsonResponse({ ok: false, error: 'なまえを入力してね！' }, 400, corsOrigin);
  }
  if (/https?:\/\/|www\./i.test(name)) {
    return jsonResponse({ ok: false, error: 'URLは入れられないよ' }, 400, corsOrigin);
  }

  const score = toSafeInt(d.score);
  const kills = toSafeInt(d.kills);
  const maxCombo = toSafeInt(d.maxCombo);
  const bestRank = toSafeInt(d.bestRank);

  if (
    score === null || score < 1 || score > MAX_SCORE ||
    kills === null || kills < 1 || kills > MAX_KILLS ||
    maxCombo === null || maxCombo < 1 || maxCombo > MAX_COMBO ||
    bestRank === null || bestRank < 0 || bestRank >= RANK_NAMES.length
  ) {
    return jsonResponse({ ok: false, error: 'スコアデータがただしくないよ' }, 400, corsOrigin);
  }

  if (maxCombo > kills * 4 + 10 || score > Math.max(5000, kills * 6000)) {
    console.log(JSON.stringify({ event: 'ranking_reject_sanity', score, kills, maxCombo, bestRank }));
    return jsonResponse({ ok: false, error: 'スコアデータがただしくないよ' }, 400, corsOrigin);
  }

  const shogoClean = sanitizeText(d.shogo, 20);
  const shogo = shogoClean && !/https?:\/\/|www\./i.test(shogoClean)
    ? shogoClean
    : `${RANK_NAMES[bestRank]}剣士`;

  const dayJst = getTodayJst();
  const clientHash = await hashClient(request, dayJst);

  const recent = await env.DB.prepare(
    `SELECT COUNT(*) AS cnt FROM scores
     WHERE client_hash = ?1 AND created_at >= datetime('now', '-60 seconds')`
  ).bind(clientHash).first();
  if ((Number(recent?.cnt) || 0) >= RATE_LIMIT_PER_MIN) {
    console.log(JSON.stringify({ event: 'ranking_rate_limited' }));
    return jsonResponse(
      { ok: false, error: 'ちょっと待ってからもう一回ためしてね！' },
      429,
      corsOrigin
    );
  }

  const ins = await env.DB.prepare(
    `INSERT INTO scores (name, score, max_combo, best_rank, shogo, kills, day_jst, client_hash)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`
  ).bind(name, score, maxCombo, bestRank, shogo, kills, dayJst, clientHash).run();

  const rowId = Number(ins.meta?.last_row_id) || 0;
  const [allRankRes, todayRankRes] = await env.DB.batch([
    env.DB.prepare(
      `SELECT COUNT(*) + 1 AS rk FROM scores
       WHERE score > ?1 OR (score = ?1 AND id < ?2)`
    ).bind(score, rowId),
    env.DB.prepare(
      `SELECT COUNT(*) + 1 AS rk FROM scores
       WHERE day_jst = ?1 AND (score > ?2 OR (score = ?2 AND id < ?3))`
    ).bind(dayJst, score, rowId),
  ]);

  const allRank = Number(allRankRes.results?.[0]?.rk) || 1;
  const todayRank = Number(todayRankRes.results?.[0]?.rk) || 1;

  console.log(JSON.stringify({ event: 'ranking_post', id: rowId, score, bestRank, todayRank, allRank }));

  return jsonResponse(
    {
      ok: true,
      id: rowId,
      dayJst,
      allRank,
      todayRank,
      entry: {
        id: rowId,
        name,
        score,
        maxCombo,
        bestRank,
        rankName: RANK_NAMES[bestRank],
        shogo,
        kills,
        dayJst,
      },
    },
    201,
    corsOrigin
  );
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    const corsOrigin = getCorsOrigin(request, url);

    if (request.method === 'OPTIONS') {
      const origin = request.headers.get('Origin');
      if (origin && !corsOrigin) {
        return new Response(null, { status: 403 });
      }
      return new Response(null, { status: 204, headers: withCorsHeaders({}, corsOrigin) });
    }

    try {
      if (url.pathname === '/api/health' && request.method === 'GET') {
        await env.DB.prepare('SELECT 1 AS ok').first();
        return jsonResponse({ ok: true, service: 'yochiyochi-musou', db: 'ok' }, 200, corsOrigin);
      }
      if (url.pathname === '/api/ranking') {
        if (request.method === 'GET') return await handleGetRanking(request, url, env, corsOrigin);
        if (request.method === 'POST') return await handlePostRanking(request, url, env, corsOrigin);
        return jsonResponse({ ok: false, error: 'method_not_allowed' }, 405, corsOrigin);
      }
      return jsonResponse({ ok: false, error: 'not_found' }, 404, corsOrigin);
    } catch (err) {
      console.error(JSON.stringify({
        event: 'api_error',
        path: url.pathname,
        method: request.method,
        message: err instanceof Error ? err.message : String(err),
      }));
      return jsonResponse({ ok: false, error: 'つうしんエラーがおきたよ' }, 500, corsOrigin);
    }
  },
};
