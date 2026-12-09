import { NextResponse, type NextRequest } from 'next/server';
import { SOURCE_OFF_HEADERS, isSourceOff } from '@/lib/market/sources-server';
import { isSolAddress } from '@/lib/market/solana-shared';
import { tokenInfo } from '@/lib/market/solana-server';

/** Details and risk flags of a Solana token. GET /api/solana/token?address=<mint> */
export async function GET(req: NextRequest) {
  const address = req.nextUrl.searchParams.get('address') ?? '';
  if (!isSolAddress(address)) return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  if (await isSourceOff('SOLANA')) return NextResponse.json({ info: null, off: true }, { headers: SOURCE_OFF_HEADERS });
  try {
    const info = await tokenInfo(address);
    return NextResponse.json({ info }, { headers: { 'Cache-Control': 'public, max-age=300, s-maxage=600, stale-while-revalidate=1200' } });
  } catch {
    return NextResponse.json({ error: 'unavailable' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
