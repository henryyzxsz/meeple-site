const { gameCommand } = require('../../../game-service');

const PROJECT_ORIGIN = 'https://themeeple.vercel.app';
const ALLOWED_ORIGINS = new Set([PROJECT_ORIGIN, 'http://localhost:4189']);
const dayCache = new Map();

Deno.serve(async request => {
  const origin = request.headers.get('origin');
  const cors = {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.has(origin) ? origin : PROJECT_ORIGIN,
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Vary': 'Origin', 'Cache-Control': 'no-store',
  };
  const reply = (body, status = 200) => Response.json(body, { status, headers: cors });
  if (origin && !ALLOWED_ORIGINS.has(origin)) return reply({ error: 'Origin not allowed' }, 403);
  if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (!['GET','POST'].includes(request.method)) return reply({ error: 'Method not allowed' }, 405);
  const project = Deno.env.get('SUPABASE_URL');
  const serverKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const authorization = request.headers.get('authorization');
  if (!project || !serverKey) return reply({ error: 'Server configuration incomplete' }, 503);
  if (!authorization?.startsWith('Bearer ')) return reply({ error: 'Sign in to play' }, 401);
  // Validate the token with Supabase Auth. Never trust a browser-supplied user ID
  // or decode an unsigned JWT to decide who owns a saved game.
  let user;
  try {
    const response = await fetch(`${project}/auth/v1/user`, {
      headers: { apikey: serverKey, authorization }, signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return reply({ error: 'Sign in to play' }, 401);
    user = await response.json();
    if (!user.id || user.is_anonymous) return reply({ error: 'An account is required' }, 401);
  } catch { return reply({ error: 'Sign-in verification unavailable' }, 503); }
  const adminHeaders = { apikey: serverKey, authorization: `Bearer ${serverKey}`, 'Content-Type': 'application/json' };
  async function rpc(name, body) {
    const response = await fetch(`${project}/rest/v1/rpc/${name}`, {
      method: 'POST', headers: adminHeaders, body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
    });
    const result = await response.json();
    if (!response.ok) {
      if (String(result.message).includes('retry the request')) throw new Error('Game changed; retry the request');
      throw new Error('Game storage unavailable');
    }
    return result;
  }
  const repository = {
    activeStrategy: () => rpc('meeple_active_strategy', {}),
    market: index => rpc('meeple_load_market', { p_index: index }),
    async day(path) {
      if (!/^(SPY|QQQ|IWM)\/\d{4}-\d{2}-\d{2}\/[a-f0-9]{64}\.json$/.test(path)) throw new Error('Invalid market path');
      if (dayCache.has(path)) return dayCache.get(path);
      const response = await fetch(`${project}/storage/v1/object/authenticated/meeple-market-days/${path}`, {
        headers: adminHeaders, signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error('Market day unavailable');
      const day = await response.json();
      if (dayCache.size >= 6) dayCache.delete(dayCache.keys().next().value);
      dayCache.set(path, day);
      return day;
    },
    create: args => rpc('meeple_create_game', {
      p_account: args.accountId, p_day: args.marketId, p_strategy: args.state.strategyVersion,
      p_speed: args.state.speed, p_window: args.state.durationMinutes, p_state: args.state,
      p_close_seconds: args.closeSeconds, p_command: args.requestId,
    }),
    load: (account, game, command) => rpc('meeple_load_game', { p_account: account, p_game: game, p_command: command }),
    commit: args => rpc('meeple_commit_game', {
      p_account: args.accountId, p_game: args.row.id, p_revision: args.row.revision,
      p_command: args.requestId, p_state: args.state, p_traded: args.traded, p_end: args.status, p_response: args.response,
    }),
  };
  try {
    const url = new URL(request.url);
    const raw = request.method === 'POST' ? await request.text() : null;
    if (raw && raw.length > 16384) return reply({ error: 'Request too large' }, 413);
    const input = raw ? JSON.parse(raw) : Object.fromEntries(url.searchParams);
    if (!input || typeof input !== 'object' || Array.isArray(input)) return reply({ error: 'Invalid request' }, 400);
    const action = input.action;
    if (!['setup','preview','start','state','order','cancel-exit','finish','comparison','abandon','admin-status','approve-strategy'].includes(action)) return reply({ error: 'Unknown action' }, 400);
    if (['start','order','cancel-exit','finish','abandon'].includes(action) && request.method !== 'POST') return reply({ error: 'Use POST' }, 405);
    if(action==='admin-status') return reply(await rpc('meeple_admin_status',{p_account:user.id}));
    if(action==='approve-strategy') {
      if(request.method!=='POST')return reply({error:'Use POST'},405);
      const { VERSION }=require('../../../strategy-responsive');
      if(input.version!==VERSION)throw new Error('Unsupported strategy version');
      return reply(await rpc('meeple_approve_strategy',{p_account:user.id,p_version:input.version,p_digest:input.digest}));
    }
    const result = await gameCommand({ accountId: user.id, action, input, now: Date.now(), repository });
    return reply(result);
  } catch (error) {
    const message = String(error?.message || 'Game request failed');
    if (message.includes('retry the request')) return reply({ error: message }, 409);
    // Do not return network errors, SQL details, stacks, or private tokens.
    const safe = ['Invalid','requires','Unknown','Unsupported','No recent','Not enough','Market day unavailable',
      'Detailed history expired','Automatic exits','Game unavailable','Finish the session','selected window','strategy version','Game has ended','Recorded','Opening','Spread','Contract','Use a single'];
    return reply({ error: safe.some(prefix => message.includes(prefix)) ? message : 'Game request unavailable' }, 400);
  }
});
