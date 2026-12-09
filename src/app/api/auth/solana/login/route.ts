import { NextResponse } from 'next/server';
import { getServerSupabase } from '@/lib/supabase/server';
import { getServiceSupabase } from '@/lib/supabase/admin';
import { overLimit } from '@/lib/api/proxy-guard';
import { loadSettings } from '@/lib/genesis/server';
import { accountOfWallet, openSession, takeLoginChallenge } from '@/lib/wallet-login/server';
import { isSolanaWallet, verifySolanaSignature } from '@/lib/wallet-login/solana';

export const runtime = 'nodejs';

/**
 * Sign in with a Solana wallet, step 2: the signature of the message from step 1 (base64).
 * Same rules as Keplr: the wallet opens the account linked to it; a wallet with no account
 * only makes one when the person said yes (`create`). No password, no transaction.
 */
const no = (reason: string, status = 400) => NextResponse.json({ ok: false, reason }, { status, headers: { 'Cache-Control': 'no-store' } });

export async function POST(request: Request) {
  const service = getServiceSupabase();
  const sb = await getServerSupabase();
  if (!service || !sb) return no('not_configured', 503);
  if (overLimit(request, 'sol-login', 20)) return no('busy', 429);
  const body = (await request.json().catch(() => null)) as { address?: unknown; signature?: unknown; create?: unknown } | null;
  const address = typeof body?.address === 'string' ? body.address.trim() : '';
  const signature = typeof body?.signature === 'string' ? body.signature : '';
  if (!isSolanaWallet(address) || !signature) return no('bad_request');

  const message = await takeLoginChallenge(service, address);
  if (!message) return no('expired');
  if (!verifySolanaSignature(address, message, signature)) return no('bad_signature');

  // The Genesis Pass lives on Stargaze (Cosmos): a Solana wallet cannot hold it, so skip that check.
  const settings = { ...(await loadSettings(service)), enabled: false };
  const account = await accountOfWallet(service, settings, address, body?.create === true);
  if (!account.ok) return no(account.reason, account.status);
  if (!(await openSession(service, sb, account.email))) return no('failed', 500);
  return NextResponse.json({ ok: true, created: account.created }, { headers: { 'Cache-Control': 'no-store' } });
}
