import { NextResponse, type NextRequest } from 'next/server';
import { overLimit } from '@/lib/api/proxy-guard';
import { SOURCE_OFF_HEADERS, isSourceOff } from '@/lib/market/sources-server';
import { isSolAddress, type SolPool } from '@/lib/market/solana-shared';
import { getPool, poolSymbol, poolsOfToken, searchPools } from '@/lib/market/solana-server';

/**
 * Search any Solana pool: name, ticker, token contract or pool address.
 * GET /api/solana/search?q=bonk  →  { pools: SolPool[], symbols: SymbolDef[] }
 * A token contract returns its pools; a pool address returns that pool.
 */
export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 64);
  if (q.length < 2) return NextResponse.json({ pools: [], symbols: [] });
  if (await isSourceOff('SOLANA')) return NextResponse.json({ pools: [], symbols: [], off: true }, { headers: SOURCE_OFF_HEADERS });
  if (overLimit(req, 'solana-search', 40)) return NextResponse.json({ error: 'busy' }, { status: 429 });
  try {
    let pools: SolPool[];
    if (isSolAddress(q)) {
      const pool = await getPool(q);
      pools = pool ? [pool] : (await poolsOfToken(q)).slice(0, 10);
    } else {
      pools = (await searchPools(q)).slice(0, 20);
    }
    return NextResponse.json({ pools, symbols: pools.map(poolSymbol) }, { headers: { 'Cache-Control': 'public, max-age=30, s-maxage=60, stale-while-revalidate=120' } });
  } catch {
    return NextResponse.json({ error: 'unavailable' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
