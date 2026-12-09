import { NextResponse, type NextRequest } from 'next/server';
import { SOURCE_OFF_HEADERS, isSourceOff } from '@/lib/market/sources-server';
import { isSolAddress } from '@/lib/market/solana-shared';
import { quotes } from '@/lib/market/solana-server';

/**
 * Live prices of Solana pools for the chart and the watchlist (up to 60 per call).
 * GET /api/solana/quotes?pools=a,b,c
 * The list is sorted so the same pools always share one CDN entry; each pool is also cached by
 * itself on the server, so different lists never multiply the calls to CoinGecko.
 */
export async function GET(req: NextRequest) {
  const list = [...new Set((req.nextUrl.searchParams.get('pools') ?? '').split(',').filter(isSolAddress))].sort().slice(0, 60);
  if (!list.length) return NextResponse.json({ quotes: [] });
  if (await isSourceOff('SOLANA')) return NextResponse.json({ quotes: [], off: true }, { headers: SOURCE_OFF_HEADERS });
  try {
    return NextResponse.json({ quotes: await quotes(list) }, { headers: { 'Cache-Control': 'public, max-age=8, s-maxage=12, stale-while-revalidate=30' } });
  } catch {
    return NextResponse.json({ error: 'unavailable' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
