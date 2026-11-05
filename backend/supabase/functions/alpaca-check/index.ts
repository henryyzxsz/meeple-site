// Administrator-only read test. Credentials never leave the server except
// as authentication headers to Alpaca's official market-data service.
Deno.serve(async (request: Request) => {
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  let secretKeys: string[] = [];
  try {
    secretKeys = Object.values(JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}'))
      .filter((key): key is string => typeof key === 'string' && key.length > 20);
  } catch { /* Invalid secret configuration denies modern-key access. */ }
  const supplied = request.headers.get('apikey');
  const authorized = (serviceKey && request.headers.get('authorization') === `Bearer ${serviceKey}`)
    || (supplied && secretKeys.includes(supplied));
  if (!authorized) {
    return Response.json({ error: 'Administrator access required' }, { status: 403 });
  }
  if (request.method !== 'POST') return Response.json({ error: 'Use POST' }, { status: 405 });
  const id = Deno.env.get('APCA_API_KEY_ID')?.trim();
  const secret = Deno.env.get('APCA_API_SECRET_KEY')?.trim();
  if (!id || !secret || id === secret) return Response.json({ error: 'Missing or duplicated Alpaca credentials' }, { status: 503 });
  const headers = { 'APCA-API-KEY-ID': id, 'APCA-API-SECRET-KEY': secret };
  async function read(path: string) {
    const response = await fetch('https://data.alpaca.markets' + path, { headers, signal: AbortSignal.timeout(15000) });
    const body = await response.json().catch(() => null);
    return { status: response.status, body };
  }
  try {
    // A fixed completed day makes this diagnostic reproducible. The importer
    // will select completed days using an exchange calendar, including holidays.
    const stocks = await read('/v2/stocks/SPY/bars?timeframe=1Min&start=2026-11-02T14:30:00Z&end=2026-11-02T21:00:00Z&feed=iex&limit=1000&adjustment=raw');
    const last = stocks.body?.bars?.at(-1)?.c;
    const strike = Number.isFinite(last) ? Math.round(last) : 500;
    const contract = 'SPY261102C' + String(strike * 1000).padStart(8, '0');
    const query = `symbols=${contract}&timeframe=1Min&start=2026-11-02T14:30:00Z&end=2026-11-02T21:00:00Z&limit=1000`;
    const options = await read('/v1beta1/options/bars?' + query);
    return Response.json({
      date: '2026-11-02', contract,
      stockBars: { status: stocks.status, count: stocks.body?.bars?.length || 0 },
      historicalOptionBars: { status: options.status, count: options.body?.bars?.[contract]?.length || 0, message: options.status === 200 ? null : String(options.body?.message || 'Request rejected').replaceAll(id, '[redacted]').replaceAll(secret, '[redacted]').slice(0, 200) },
      budget: 'Existing account entitlement only; no paid data subscription requested',
      historicalBidAsk: 'Not verified. Alpaca documents historical option bars and trades; its documented quote endpoint returns latest quotes.',
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({ error: 'Alpaca request could not complete' }, { status: 502 });
  }
});
