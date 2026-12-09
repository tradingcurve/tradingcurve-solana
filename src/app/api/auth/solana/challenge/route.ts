import { NextResponse } from 'next/server';
import { getServiceSupabase } from '@/lib/supabase/admin';
import { overLimit } from '@/lib/api/proxy-guard';
import { createLoginChallenge, userOfWallet } from '@/lib/wallet-login/server';
import { isSolanaWallet } from '@/lib/wallet-login/solana';

export const runtime = 'nodejs';

/**
 * Sign in with a Solana wallet, step 1: the message to sign, and whether that wallet already
 * opens an account (when it does not, the page asks before creating one).
 */
export async function POST(request: Request) {
  const service = getServiceSupabase();
  if (!service) return NextResponse.json({ error: 'not_configured' }, { status: 503 });
  if (overLimit(request, 'sol-challenge', 20)) return NextResponse.json({ error: 'busy' }, { status: 429 });
  const body = (await request.json().catch(() => null)) as { address?: unknown } | null;
  const address = typeof body?.address === 'string' ? body.address.trim() : '';
  if (!isSolanaWallet(address)) return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  const [message, linked] = await Promise.all([createLoginChallenge(service, address), userOfWallet(service, address)]);
  return NextResponse.json({ message, linked: !!linked }, { headers: { 'Cache-Control': 'no-store' } });
}
