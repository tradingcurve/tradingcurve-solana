'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { WalletMinimal } from 'lucide-react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { translate, type DictKey, type Locale } from '@/lib/i18n';
import { shortAddress } from '@/lib/wallet-login/shared';
import { safeNext } from '@/lib/urls';
import s from './app.module.css';

/** A Solana wallet as injected in the page (Phantom, Solflare, Backpack all follow this shape). */
interface SolanaProvider {
  isPhantom?: boolean;
  connect(): Promise<{ publicKey: { toString(): string } }>;
  signMessage(message: Uint8Array, display?: 'utf8'): Promise<{ signature: Uint8Array } | Uint8Array>;
}

function provider(): SolanaProvider | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { phantom?: { solana?: SolanaProvider }; solflare?: SolanaProvider; backpack?: { solana?: SolanaProvider }; solana?: SolanaProvider };
  return w.phantom?.solana ?? w.solana ?? w.solflare ?? w.backpack?.solana ?? null;
}

const isPhone = () => typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

const REASONS: Record<string, DictKey> = {
  expired: 'wl.err.expired',
  bad_signature: 'wl.err.signature',
  not_configured: 'wl.err.off',
  unlinked: 'wl.err.unlinked'
};

const toB64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));


/**
 * "Sign in with a Solana wallet" (Phantom, Solflare, Backpack): the wallet signs a one time
 * message (free, no transaction) and the server opens the account linked to it. Same rules as
 * Keplr: a wallet with no account only makes one after the person says yes.
 * On a phone without a wallet in the page, the button opens this page inside the Phantom app.
 */
export function SolanaLogin({ locale }: { locale: Locale }) {
  const t = (k: DictKey, v?: Record<string, string | number>) => translate(locale, k, v);
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [ask, setAsk] = useState<{ address: string; message: string } | null>(null);

  const post = async (path: string, body: object) => {
    const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return (await r.json().catch(() => ({}))) as Record<string, unknown>;
  };

  const finish = async (w: SolanaProvider, c: { address: string; message: string }, create: boolean) => {
    const out = await w.signMessage(new TextEncoder().encode(c.message), 'utf8');
    const sig = out instanceof Uint8Array ? out : out.signature;
    const r = await post('/api/auth/solana/login', { address: c.address, signature: toB64(sig), create });
    if (r.ok === true) {
      router.replace(next);
      router.refresh();
      return;
    }
    setMsg(t(REASONS[String(r.reason)] ?? 'wl.err.failed'));
  };

  const guard = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      const text = e instanceof Error ? e.message : String(e);
      setMsg(/reject|denied|cancel|declin/i.test(text) ? t('sl.err.rejected') : t('wl.err.failed'));
    } finally {
      setBusy(false);
    }
  };

  const start = () =>
    guard(async () => {
      const w = provider();
      if (!w) {
        // A phone: open this same page inside the Phantom app, where the wallet is in the page.
        if (isPhone()) {
          window.location.href = `https://phantom.app/ul/browse/${encodeURIComponent(window.location.href)}?ref=${encodeURIComponent(window.location.origin)}`;
          return;
        }
        setMsg(t('sl.err.noWallet'));
        return;
      }
      const { publicKey } = await w.connect();
      const address = publicKey.toString();
      const c = await post('/api/auth/solana/challenge', { address });
      if (typeof c.message !== 'string') {
        setMsg(t(REASONS[String(c.error)] ?? 'wl.err.failed'));
        return;
      }
      const challenge = { address, message: c.message };
      if (c.linked !== true) {
        setAsk(challenge);
        return;
      }
      await finish(w, challenge, false);
    });

  return (
    <>
      <button type="button" className={`${s.btn} ${s.btnGhost} ${s.btnBlock}`} style={{ marginTop: 8 }} disabled={busy} onClick={() => void start()}>
        <WalletMinimal size={16} />
        {busy ? t('sl.waiting') : t('sl.signIn')}
      </button>
      {msg && <div className={s.notice}>{msg}</div>}
      {ask && (
        <ConfirmDialog
          title={t('wl.newTitle')}
          body={t('sl.newBody', { a: shortAddress(ask.address) })}
          confirmLabel={t('wl.newCreate')}
          cancelLabel={t('wl.newCancel')}
          onCancel={() => setAsk(null)}
          onConfirm={() => {
            const c = ask;
            setAsk(null);
            const w = provider();
            if (w) void guard(() => finish(w, c, true));
          }}
        />
      )}
    </>
  );
}
