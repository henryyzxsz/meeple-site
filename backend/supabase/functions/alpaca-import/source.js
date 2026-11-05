const { importLatestDay } = require('../../../alpaca-import');

Deno.serve(async request => {
  const roleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  let keys = [];
  try { keys = Object.values(JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}')).filter(k => typeof k === 'string' && k.length > 20); } catch {}
  const apiKey = request.headers.get('apikey');
  if (!((roleKey && request.headers.get('authorization') === `Bearer ${roleKey}`) || (apiKey && keys.includes(apiKey)))) {
    return Response.json({ error: 'Administrator access required' }, { status: 403 });
  }
  if (request.method !== 'POST') return Response.json({ error: 'Use POST' }, { status: 405 });
  const id = Deno.env.get('APCA_API_KEY_ID')?.trim();
  const secret = Deno.env.get('APCA_API_SECRET_KEY')?.trim();
  if (!id || !secret || !roleKey) return Response.json({ error: 'Server configuration incomplete' }, { status: 503 });
  try {
    const { symbol } = await request.json();
    const day = await importLatestDay({ symbol, request: async (service, path) => {
      const origin = service === 'paper' ? 'https://paper-api.alpaca.markets' : 'https://data.alpaca.markets';
      const response = await fetch(origin + path, { headers: { 'APCA-API-KEY-ID': id, 'APCA-API-SECRET-KEY': secret }, signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error(`Alpaca ${service} returned ${response.status}`);
      return response.json();
    } });
    const content = JSON.stringify(day);
    const digestBytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(content));
    const digest = [...new Uint8Array(digestBytes)].map(n => n.toString(16).padStart(2, '0')).join('');
    const path = `${day.symbol}/${day.date}/${digest}.json`;
    const base = Deno.env.get('SUPABASE_URL');
    const headers = { apikey: roleKey, authorization: `Bearer ${roleKey}`, 'Content-Type': 'application/json' };
    const uploaded = await fetch(`${base}/storage/v1/object/meeple-market-days/${path}`, {
      method: 'POST', headers: { ...headers, 'x-upsert': 'true' }, body: content,
    });
    if (!uploaded.ok) throw new Error('Private market storage write failed');
    const published = await fetch(`${base}/rest/v1/rpc/meeple_publish_market_day`, {
      method: 'POST', headers, body: JSON.stringify({ p_index: day.symbol, p_date: day.date, p_path: path, p_digest: digest }),
    });
    if (!published.ok) throw new Error('Market catalog update failed');
    return Response.json({ id: await published.json(), symbol: day.symbol, date: day.date,
      candles: day.frames.length, contracts: day.contracts.length, pricing: day.pricing.label,
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    // Return bounded operational errors, never a raw response, key or stack trace.
    const message = String(error?.message || 'Import failed').replaceAll(id, '[redacted]').replaceAll(secret, '[redacted]').slice(0, 180);
    return Response.json({ error: message }, { status: 503 });
  }
});
