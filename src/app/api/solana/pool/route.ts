import { NextResponse, type NextRequest } from 'next/server';
import { SOURCE_OFF_HEADERS, isSourceOff } from '@/lib/market/sources-server';
import { isSolAddress } from '@/lib/market/solana-shared';
import { getPool, poolSymbol } from '@/lib/market/solana-server';

/** One Solana pool with its symbol. GET /api/solana/pool?address=<pool> */
export async function GET(req: NextRequest) {
  const address = req.nextUrl.searchParams.get('address') ?? '';
  if (!isSolAddress(address)) return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  if (await isSourceOff('SOLANA')) return NextResponse.json({ pool: null, off: true }, { headers: SOURCE_OFF_HEADERS });
  try {
    const pool = await getPool(address);
    if (!pool) return NextResponse.json({ pool: null }, { status: 404, headers: { 'Cache-Control': 'public, s-maxage=300' } });
    return NextResponse.json({ pool, symbol: poolSymbol(pool) }, { headers: { 'Cache-Control': 'public, max-age=15, s-maxage=30, stale-while-revalidate=60' } });
  } catch {
    return NextResponse.json({ error: 'unavailable' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
