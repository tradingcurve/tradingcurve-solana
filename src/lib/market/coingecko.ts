/**
 * Where to ask CoinGecko and with which key (server only).
 *
 * - No key: the public API, lower rate limit. Everything still works.
 * - COINGECKO_API_KEY alone: a free Demo key, same public host with a higher limit.
 * - COINGECKO_API_KEY and COINGECKO_PLAN=pro: a paid key (Basic, Analyst...), on the Pro host.
 *   A paid key does not work on the public host and a Demo key does not work on the Pro host,
 *   so the plan has to match the key.
 *
 * Automatic fallback: when the paid key stops working (it expired, the plan ended or the key was
 * revoked), CoinGecko answers 401/403 or an invalid key code. Then this server stops using the
 * Pro host for a few hours and asks the public API instead, with the free Demo key when
 * COINGECKO_DEMO_API_KEY is set (higher limit) or without a key, so nothing breaks; the
 * screener and heatmap also slow down to the free plan pace (see screener-server.ts). Each
 * server instance finds out by itself with one failed call, and tries the paid key again later
 * in case it was renewed.
 */
const PRO_HOST = 'https://pro-api.coingecko.com/api/v3';
const PUBLIC_HOST = 'https://api.coingecko.com/api/v3';
/** How long a failed paid key is left aside before trying it again. */
const PRO_RETRY_MS = 6 * 60 * 60_000;
/** CoinGecko error codes that mean the key cannot be used (missing, wrong host, plan restricted). */
const KEY_ERRORS = new Set([10002, 10005, 10010, 10011]);

let proOffUntil = 0;

/** A paid key is configured (COINGECKO_PLAN=pro and a key). */
function paidConfigured(): boolean {
  return process.env.COINGECKO_PLAN === 'pro' && !!process.env.COINGECKO_API_KEY;
}

/** The paid key is configured and has not failed recently: use the fast pace. */
export function coingeckoPaidActive(): boolean {
  return paidConfigured() && Date.now() >= proOffUntil;
}

/** Host and headers for the next request (the paid host only while the key works). */
export function coingeckoBase(): { url: string; headers: Record<string, string> } {
  const key = process.env.COINGECKO_API_KEY;
  if (paidConfigured()) {
    if (Date.now() >= proOffUntil) return { url: PRO_HOST, headers: { accept: 'application/json', 'x-cg-pro-api-key': key! } };
    // Paid key failed: public API with the Demo key when there is one (a Pro key is rejected there).
    const demo = process.env.COINGECKO_DEMO_API_KEY;
    return { url: PUBLIC_HOST, headers: { accept: 'application/json', ...(demo ? { 'x-cg-demo-api-key': demo } : {}) } };
  }
  return { url: PUBLIC_HOST, headers: { accept: 'application/json', ...(key ? { 'x-cg-demo-api-key': key } : {}) } };
}

/** True when a paid host answer says the key itself is the problem (not a bad parameter or a busy minute). */
async function keyRejected(res: Response): Promise<boolean> {
  if (res.status === 401 || res.status === 403) return true;
  if (res.ok || res.status === 429 || res.status >= 500) return false;
  try {
    const body = (await res.clone().json()) as { status?: { error_code?: number }; error_code?: number };
    const code = body?.status?.error_code ?? body?.error_code;
    return typeof code === 'number' && KEY_ERRORS.has(code);
  } catch {
    return false;
  }
}

/**
 * GET a CoinGecko path ('/coins/markets?...') with the right host and key. If the paid key is
 * rejected, it is left aside for a few hours and the same request goes to the public API.
 */
export async function coingeckoFetch(path: string, init: RequestInit & { next?: { revalidate?: number } } = {}): Promise<Response> {
  const first = coingeckoBase();
  const res = await fetch(`${first.url}${path}`, { ...init, headers: { ...first.headers, ...(init.headers as Record<string, string> | undefined) } });
  if (first.url !== PRO_HOST || !(await keyRejected(res))) return res;
  proOffUntil = Date.now() + PRO_RETRY_MS;
  console.warn(`[coingecko] paid key rejected (${res.status}); using the public API for the next ${PRO_RETRY_MS / 3_600_000} hours`);
  const fallback = coingeckoBase();
  return fetch(`${fallback.url}${path}`, { ...init, headers: { ...fallback.headers, ...(init.headers as Record<string, string> | undefined) } });
}
