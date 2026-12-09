'use client';

import { useEffect, useState } from 'react';
import { Loader2, ShieldCheck, X } from 'lucide-react';
import { SWAP_EVENT, closeSwap, mountSwap, type SwapTarget } from '@/lib/market/solana-client';
import { useT } from '@/lib/terminal/hooks';
import s from './terminal.module.css';

const TARGET_ID = 'tc-jupiter-swap';

/**
 * Our swap window: Jupiter's form sits inside a Trading Curve frame sized to the form (Jupiter's
 * own modal left a large empty area). Opened from Swap in the chart legend, the token card or
 * the DEX screener through the tc:swap event. Mounted once by the terminal.
 */
export function SwapDialog() {
  const t = useT();
  const [target, setTarget] = useState<SwapTarget | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const onOpen = (e: Event) => {
      setReady(false);
      setFailed(false);
      setTarget((e as CustomEvent<SwapTarget>).detail);
    };
    window.addEventListener(SWAP_EVENT, onOpen);
    return () => window.removeEventListener(SWAP_EVENT, onOpen);
  }, []);

  // Jupiter draws into our box once it is on the page.
  useEffect(() => {
    if (!target) return;
    let alive = true;
    void mountSwap(TARGET_ID, target.mint)
      .then(() => alive && setReady(true))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
      closeSwap();
    };
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setTarget(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target]);

  if (!target) return null;
  return (
    <div className={s.modalBackdrop} onMouseDown={() => setTarget(null)}>
      <div className={`${s.modal} ${s.swapModal}`} role="dialog" aria-modal="true" aria-label={t('sol.swap', { s: target.symbol })} onMouseDown={(e) => e.stopPropagation()}>
        <div className={s.modalHead}>
          <h2 className={s.swapTitle}>
            <img src="/brand/trading-curve-app-icon.svg" alt="" aria-hidden="true" width={22} height={22} className={s.swapLogo} />
            {t('sol.swapTitle')}
          </h2>
          <button className={s.iconBtn} aria-label="Close" onClick={() => setTarget(null)}>
            <X size={16} />
          </button>
        </div>
        <div className={s.swapBody}>
          {!ready && !failed && (
            <div className={s.swapLoading}>
              <Loader2 size={18} className={s.spin} />
            </div>
          )}
          {failed && <p className={s.solErr}>{t('sol.swapFail')}</p>}
          <div id={TARGET_ID} className={s.swapFrame} />
        </div>
        <p className={s.swapNote}>
          <ShieldCheck size={13} /> {t('sol.swapNote')}
        </p>
      </div>
    </div>
  );
}
