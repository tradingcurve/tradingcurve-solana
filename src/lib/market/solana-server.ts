import { coingeckoFetch } from './coingecko';
import { pricePrecision, type SolCandle, type SolList, type SolPool, type SolQuote, type SolTf, type SolToken, type SolTokenInfo } from './solana-shared';

/**
 * Onchain data of Solana from the CoinGecko API (server only). The key never reaches the browser.
 *
 * Every answer is kept a few seconds in the memory of the function and cached by the CDN (the
 * routes set s-maxage), so 100k users asking for the same pool make one call to CoinGecko per
 * interval, not one per user.
 *
 * If CoinGecko fails (plan ended, limit reached, down), the same path goes to the free public
 * GeckoTerminal API, which has the same data and shape, so charts keep working.
 */
const GT = 'https://api.geckoterminal.com/api/v2';
const NETWORK = 'solana';
const MAX_ENTRIES = 800;
const memo = new Map<string, { until: number; value: Promise<unknown> }>();

async function fetchJson(path: string): Promise<unknown> {
  try {
    const r = await coingeckoFetch(`/onchain${path}`, { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
    if (r.ok) return await r.json();
    if (r.status === 404) throw Object.assign(new Error('not_found'), { notFound: true });
  } catch (e) {
    if ((e as { notFound?: boolean }).notFound) throw e;
  }
  const r = await fetch(`${GT}${path}`, { headers: { accept: 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(10_000) });
  if (r.status === 404) throw Object.assign(new Error('not_found'), { notFound: true });
  if (!r.ok) throw new Error(`onchain ${r.status}`);
  return r.json();
}

/** GET an onchain path ('/networks/solana/...'), shared for ttl seconds. */
export function onchain<T>(path: string, ttl: number): Promise<T> {
  const now = Date.now();
  const hit = memo.get(path);
  if (hit && hit.until > now) return hit.value as Promise<T>;
  const value = fetchJson(path);
  value.catch(() => memo.delete(path));
  if (memo.size >= MAX_ENTRIES) {
    for (const [k, v] of memo) if (v.until <= now) memo.delete(k);
    if (memo.size >= MAX_ENTRIES) memo.delete(memo.keys().next().value as string);
  }
  memo.set(path, { until: now + ttl * 1000, value });
  return value as Promise<T>;
}

export const isNotFound = (e: unknown) => !!(e as { notFound?: boolean })?.notFound;

// ─── JSON:API shapes ────────────────────────────────────────────────

type Str = string | null | undefined;
interface RawPool {
  id: string;
  attributes: {
    address: string;
    name?: string;
    base_token_price_usd?: Str;
    pool_created_at?: Str;
    fdv_usd?: Str;
    market_cap_usd?: Str;
    reserve_in_usd?: Str;
    price_change_percentage?: Record<string, Str>;
    volume_usd?: Record<string, Str>;
    transactions?: Record<string, { buys?: number; sells?: number } | undefined>;
  };
  relationships?: Record<string, { data?: { id: string; type: string } | null } | undefined>;
}
interface RawIncluded {
  id: string;
  type: string;
  attributes: { address?: string; name?: string; symbol?: string; image_url?: Str };
}
export interface RawPools {
  data?: RawPool[] | RawPool;
  included?: RawIncluded[];
}

const num = (v: Str): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const tokenAddress = (id?: string) => (id ? id.replace(/^solana_/, '') : '');
const cleanLogo = (u: Str) => (u && /^https:\/\//.test(u) && !u.includes('missing') ? u : null);

/** Pools of a JSON:API answer, with their tokens and DEX names (needs include=base_token,quote_token,dex). */
export function parsePools(j: RawPools): SolPool[] {
  const inc = new Map((j.included ?? []).map((x) => [x.id, x]));
  const list = Array.isArray(j.data) ? j.data : j.data ? [j.data] : [];
  const token = (rel?: { data?: { id: string } | null }): SolToken => {
    const id = rel?.data?.id ?? '';
    const t = inc.get(id)?.attributes;
    return { address: t?.address ?? tokenAddress(id), symbol: (t?.symbol ?? '?').slice(0, 24), name: (t?.name ?? t?.symbol ?? '').slice(0, 80), logo: cleanLogo(t?.image_url) };
  };
  return list
    .filter((p) => p?.attributes?.address)
    .map((p) => {
      const a = p.attributes;
      const r = p.relationships ?? {};
      const base = token(r.base_token ?? undefined);
      const quote = token(r.quote_token ?? undefined);
      const dexId = r.dex?.data?.id ?? '';
      const dexName = inc.get(dexId)?.attributes.name ?? dexId.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      const tx = (k: string) => ({ buys: a.transactions?.[k]?.buys ?? 0, sells: a.transactions?.[k]?.sells ?? 0 });
      const created = a.pool_created_at ? Date.parse(a.pool_created_at) : NaN;
      return {
        pool: a.address,
        name: a.name ?? `${base.symbol} / ${quote.symbol}`,
        dex: dexName || 'DEX',
        dexId,
        base,
        quote,
        price: num(a.base_token_price_usd),
        change: { m5: num(a.price_change_percentage?.m5), h1: num(a.price_change_percentage?.h1), h6: num(a.price_change_percentage?.h6), h24: num(a.price_change_percentage?.h24) },
        volume: { h1: num(a.volume_usd?.h1), h24: num(a.volume_usd?.h24) },
        txns: { h1: tx('h1'), h24: tx('h24') },
        liquidity: num(a.reserve_in_usd),
        fdv: num(a.fdv_usd),
        marketCap: num(a.market_cap_usd),
        createdAt: Number.isFinite(created) ? created : null
      } satisfies SolPool;
    });
}

const INCLUDE = 'include=base_token,quote_token,dex';

// ─── What the routes ask for ────────────────────────────────────────

/** Pools that match a name, a ticker, a token contract or a pool address. */
export async function searchPools(q: string): Promise<SolPool[]> {
  const j = await onchain<RawPools>(`/search/pools?query=${encodeURIComponent(q)}&network=${NETWORK}&${INCLUDE}`, 60);
  return parsePools(j)
    .filter((p) => (p.liquidity ?? 0) >= 1000)
    .sort((a, b) => (b.liquidity ?? 0) - (a.liquidity ?? 0));
}

export async function getPool(address: string): Promise<SolPool | null> {
  try {
    return parsePools(await onchain<RawPools>(`/networks/${NETWORK}/pools/${address}?${INCLUDE}`, 30))[0] ?? null;
  } catch (e) {
    if (isNotFound(e)) return null;
    throw e;
  }
}

/** Pools of a token, most liquid first (a token contract opens its main pool). */
export async function poolsOfToken(address: string): Promise<SolPool[]> {
  try {
    return parsePools(await onchain<RawPools>(`/networks/${NETWORK}/tokens/${address}/pools?${INCLUDE}&sort=h24_volume_usd_liquidity_desc`, 120));
  } catch (e) {
    if (isNotFound(e)) return [];
    throw e;
  }
}

/** Prices of up to 30 pools in one call. Each pool is cached by itself, so lists never multiply calls. */
const quoteMemo = new Map<string, { until: number; q: SolQuote }>();
export async function quotes(addresses: string[]): Promise<SolQuote[]> {
  const now = Date.now();
  const missing = addresses.filter((a) => (quoteMemo.get(a)?.until ?? 0) <= now);
  for (let i = 0; i < missing.length; i += 30) {
    const chunk = missing.slice(i, i + 30);
    const j = await onchain<RawPools>(`/networks/${NETWORK}/pools/multi/${chunk.join(',')}`, 12);
    for (const p of parsePools(j)) {
      quoteMemo.set(p.pool, { until: now + 12_000, q: { pool: p.pool, price: p.price, change24hPct: p.change.h24, volume24h: p.volume.h24 ?? 0, liquidity: p.liquidity } });
    }
  }
  if (quoteMemo.size > 5000) for (const [k, v] of quoteMemo) if (v.until <= now) quoteMemo.delete(k);
  return addresses.map((a) => quoteMemo.get(a)?.q).filter((q): q is SolQuote => !!q);
}

const OHLCV_TTL: Record<SolTf, number> = { minute1: 30, minute5: 45, minute15: 90, hour1: 240, hour4: 600, day1: 1800 };
export const OHLCV_CDN = OHLCV_TTL;

/** Candles of a pool in USD, oldest first, up to 1,000 per call. before: unix seconds. */
export async function ohlcv(pool: string, tf: SolTf, before?: number): Promise<SolCandle[]> {
  const timeframe = tf.replace(/\d+$/, '');
  const aggregate = tf.match(/\d+$/)![0];
  const q = new URLSearchParams({ aggregate, limit: '1000', currency: 'usd' });
  if (before && before > 0) q.set('before_timestamp', String(Math.floor(before)));
  const j = await onchain<{ data?: { attributes?: { ohlcv_list?: number[][] } } }>(`/networks/${NETWORK}/pools/${pool}/ohlcv/${timeframe}?${q}`, OHLCV_TTL[tf]);
  return (j.data?.attributes?.ohlcv_list ?? [])
    .filter((c) => c.length >= 6 && c.every(Number.isFinite))
    .map((c) => [c[0] * 1000, c[1], c[2], c[3], c[4], c[5]] as SolCandle)
    .sort((a, b) => a[0] - b[0]);
}

/** Lists of the screener: trending now, newly created, top by volume. */
export async function poolList(list: SolList, page = 1): Promise<SolPool[]> {
  const p = Math.min(5, Math.max(1, page));
  const path =
    list === 'trending'
      ? `/networks/${NETWORK}/trending_pools?${INCLUDE}&page=${p}&duration=24h`
      : list === 'new'
        ? `/networks/${NETWORK}/new_pools?${INCLUDE}&page=${p}`
        : `/networks/${NETWORK}/pools?${INCLUDE}&page=${p}&sort=h24_volume_usd_desc`;
  return parsePools(await onchain<RawPools>(path, list === 'new' ? 30 : 60));
}

/** Details of a token: links, trust score, holders and the usual risk flags. */
export async function tokenInfo(address: string): Promise<SolTokenInfo | null> {
  type Raw = {
    data?: {
      attributes?: {
        address?: string;
        name?: string;
        symbol?: string;
        image_url?: Str;
        description?: Str;
        websites?: string[];
        twitter_handle?: Str;
        telegram_handle?: Str;
        discord_url?: Str;
        gt_score?: number | null;
        gt_verified?: boolean;
        holders?: { count?: number | null; distribution_percentage?: { top_10?: Str | number } | null } | null;
        mint_authority?: Str | boolean;
        freeze_authority?: Str | boolean;
        is_honeypot?: Str | boolean;
        launchpad_details?: { graduation_percentage?: number | null; completed?: boolean | null } | null;
      };
    };
  };
  let j: Raw;
  try {
    j = await onchain<Raw>(`/networks/${NETWORK}/tokens/${address}/info`, 600);
  } catch (e) {
    if (isNotFound(e)) return null;
    throw e;
  }
  const a = j.data?.attributes;
  if (!a) return null;
  // Authorities come as 'yes'/'no' strings or booleans depending on the API version.
  const flag = (v: Str | boolean | undefined): boolean | null => (v === true || v === 'yes' ? true : v === false || v === 'no' ? false : null);
  const top10 = a.holders?.distribution_percentage?.top_10;
  return {
    address: a.address ?? address,
    name: a.name ?? '',
    symbol: a.symbol ?? '',
    logo: cleanLogo(a.image_url),
    description: a.description ? String(a.description).slice(0, 600) : null,
    websites: (a.websites ?? []).filter((u) => /^https?:\/\//.test(u)).slice(0, 3),
    twitter: a.twitter_handle ? String(a.twitter_handle).replace(/^@/, '') : null,
    telegram: a.telegram_handle ? String(a.telegram_handle).replace(/^@/, '') : null,
    discord: a.discord_url && /^https:\/\//.test(a.discord_url) ? a.discord_url : null,
    score: typeof a.gt_score === 'number' ? Math.round(a.gt_score) : null,
    holders: typeof a.holders?.count === 'number' ? a.holders.count : null,
    top10Pct: top10 !== undefined && top10 !== null && Number.isFinite(Number(top10)) ? Number(top10) : null,
    mintAuthority: flag(a.mint_authority),
    freezeAuthority: flag(a.freeze_authority),
    honeypot: flag(a.is_honeypot),
    verified: !!a.gt_verified,
    launchpad: a.launchpad_details ? { progressPct: a.launchpad_details.graduation_percentage ?? null, completed: !!a.launchpad_details.completed } : null
  };
}

/** The symbol the chart uses for a pool. */
export function poolSymbol(p: SolPool) {
  return {
    id: `SOLANA:${p.pool}`,
    kind: 'crypto' as const,
    name: `${p.base.symbol}/${p.quote.symbol} · ${p.dex}`,
    note: `Solana · ${p.dex}`,
    logo: p.base.logo ?? undefined,
    source: 'solana',
    exchange: `${p.dex} (Solana)`,
    ticker: p.pool,
    base: p.base.symbol,
    quote: 'USD',
    pricePrecision: pricePrecision(p.price),
    volumePrecision: 0
  };
}
