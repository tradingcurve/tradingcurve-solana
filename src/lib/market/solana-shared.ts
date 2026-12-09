/**
 * Any Solana pool, on any DEX (Raydium, Meteora, Orca, Pump.fun, PumpSwap...), from the onchain
 * endpoints of the CoinGecko API (GeckoTerminal data). Shared by the browser feed, the screener
 * and the /api/solana routes.
 *
 * Our symbol id is SOLANA:<pool address>. Prices are in USD.
 */
export const SOLANA_PREFIX = 'SOLANA';

/** A Solana address: base58, 32 to 44 characters. */
export const SOL_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const isSolAddress = (v: string) => SOL_ADDRESS.test(v);

export interface SolToken {
  address: string;
  symbol: string;
  name: string;
  logo: string | null;
}

export interface SolPool {
  /** Pool address. */
  pool: string;
  /** Name GeckoTerminal gives it: 'BONK / SOL'. */
  name: string;
  dex: string;
  dexId: string;
  base: SolToken;
  quote: SolToken;
  /** Base token price in USD. */
  price: number | null;
  change: { m5: number | null; h1: number | null; h6: number | null; h24: number | null };
  volume: { h1: number | null; h24: number | null };
  txns: { h1: { buys: number; sells: number }; h24: { buys: number; sells: number } };
  /** Liquidity (reserve) in USD. */
  liquidity: number | null;
  fdv: number | null;
  marketCap: number | null;
  /** When the pool was created (ms). */
  createdAt: number | null;
}

/** Live price of a pool, polled by the chart and the watchlist. */
export interface SolQuote {
  pool: string;
  price: number | null;
  change24hPct: number | null;
  volume24h: number;
  liquidity: number | null;
}

export interface SolTokenInfo {
  address: string;
  name: string;
  symbol: string;
  logo: string | null;
  description: string | null;
  websites: string[];
  twitter: string | null;
  telegram: string | null;
  discord: string | null;
  /** GeckoTerminal trust score, 0 to 100. */
  score: number | null;
  holders: number | null;
  /** Share of supply held by the top 10 wallets, when known. */
  top10Pct: number | null;
  mintAuthority: boolean | null;
  freezeAuthority: boolean | null;
  honeypot: boolean | null;
  verified: boolean;
  /** Pump.fun and similar launchpads: how far along the bonding curve, and whether it graduated. */
  launchpad: { progressPct: number | null; completed: boolean } | null;
}

/** Candle sizes the CoinGecko onchain OHLCV keeps. */
export const SOL_TF = ['minute1', 'minute5', 'minute15', 'hour1', 'hour4', 'day1'] as const;
export type SolTf = (typeof SOL_TF)[number];

/** [time ms, open, high, low, close, volume USD], oldest first. */
export type SolCandle = [number, number, number, number, number, number];

export type SolList = 'trending' | 'new' | 'top';

/** Decimals that show a price well: 2 for dollars, more for tiny meme prices. */
export function pricePrecision(price: number | null | undefined): number {
  if (!price || !Number.isFinite(price) || price <= 0) return 6;
  if (price >= 1000) return 2;
  if (price >= 1) return 4;
  return Math.min(12, Math.max(4, Math.ceil(-Math.log10(price)) + 3));
}

/** Short form of an address: 7xKX…gAsU. */
export const shortAddress = (a: string) => (a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a);
