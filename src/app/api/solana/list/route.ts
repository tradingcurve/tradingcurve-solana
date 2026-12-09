import { NextResponse, type NextRequest } from 'next/server';
import { SOURCE_OFF_HEADERS, isSourceOff } from '@/lib/market/sources-server';
import type { SolList, SolPool } from '@/lib/market/solana-shared';
import { poolList } from '@/lib/market/solana-server';

/**
 * Lists of the Solana screener: trending, new pools and top by volume (3 pages, 60 pools).
 * GET /api/solana/list?list=trending|new|top
 */
const LISTS: SolList[] = ['trending', 'new', 'top'];

export async function GET(req: NextRequest) {
  const list = req.nextUrl.searchParams.get('list') as SolList;
  if (!LISTS.includes(list)) return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  if (await isSourceOff('SOLANA')) return NextResponse.json({ pools: [], off: true }, { headers: SOURCE_OFF_HEADERS });
  try {
    const pages = await Promise.allSettled([1, 2, 3].map((p) => poolList(list, p)));
    const seen = new Set<string>();
    const pools: SolPool[] = [];
    for (const r of pages) if (r.status === 'fulfilled') for (const p of r.value) if (!seen.has(p.pool)) (seen.add(p.pool), pools.push(p));
    if (!pools.length && pages.every((r) => r.status === 'rejected')) throw new Error('unavailable');
    const s = list === 'new' ? 30 : 60;
    return NextResponse.json({ pools, updatedAt: Date.now() }, { headers: { 'Cache-Control': `public, max-age=${s / 2}, s-maxage=${s}, stale-while-revalidate=${s * 2}` } });
  } catch {
    return NextResponse.json({ error: 'unavailable' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
