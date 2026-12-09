import { NextResponse, type NextRequest } from 'next/server';
import { SOURCE_OFF_HEADERS, isSourceOff } from '@/lib/market/sources-server';
import { SOL_TF, isSolAddress, type SolTf } from '@/lib/market/solana-shared';
import { OHLCV_CDN, isNotFound, ohlcv } from '@/lib/market/solana-server';

/**
 * Candles of any Solana pool in USD, from the CoinGecko onchain API.
 * GET /api/solana/ohlcv?pool=<address>&tf=hour1[&before=<unix seconds>]
 */
export async function GET(req: NextRequest) {
  const pool = req.nextUrl.searchParams.get('pool') ?? '';
  const tf = req.nextUrl.searchParams.get('tf') as SolTf;
  const before = Number(req.nextUrl.searchParams.get('before') || 0);
  if (!isSolAddress(pool) || !SOL_TF.includes(tf)) return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  if (await isSourceOff('SOLANA')) return NextResponse.json({ candles: [], off: true }, { headers: SOURCE_OFF_HEADERS });
  try {
    const candles = await ohlcv(pool, tf, before > 0 ? before : undefined);
    const s = OHLCV_CDN[tf];
    return NextResponse.json({ candles }, { headers: { 'Cache-Control': `public, max-age=${Math.min(s, 60)}, s-maxage=${s}, stale-while-revalidate=${s}` } });
  } catch (e) {
    if (isNotFound(e)) return NextResponse.json({ candles: [] }, { headers: { 'Cache-Control': 'public, s-maxage=300' } });
    return NextResponse.json({ error: 'unavailable' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
