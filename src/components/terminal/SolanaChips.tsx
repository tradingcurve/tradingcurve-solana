'use client';

import { useEffect, useState } from 'react';
import { ArrowLeftRight, Droplets, Info, Loader2 } from 'lucide-react';
import { getFeed } from '@/lib/market';
import { dexAssetByTicker } from '@/lib/market/dex-assets';
import { openSwap, useSolPool } from '@/lib/market/solana-client';
import { usdCompact } from '@/lib/market/screener-client';
import { useT } from '@/lib/terminal/hooks';
import { SolanaTokenDialog } from './SolanaTokenDialog';
import s from './terminal.module.css';

/**
 * The Solana pool behind a chart symbol: any SOLANA:<pool>, and the tokens of the Jupiter list
 * (JUPITER:BONK...), which are Solana pools too. Null for everything else.
 */
export function solanaPoolId(symbolId: string): string | null {
  if (symbolId.startsWith('SOLANA:')) return symbolId;
  if (symbolId.startsWith('JUPITER:')) {
    const a = dexAssetByTicker(symbolId.slice(8));
    if (a?.network === 'solana' && a.pool) return `SOLANA:${a.pool}`;
  }
  return null;
}

/** The credit every screen with CoinGecko data must carry (hackathon and API terms). */
export function CoinGeckoCredit({ className }: { className?: string }) {
  return (
    <a className={`${s.cgCredit} ${className ?? ''}`} href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer">
      Data by CoinGecko API
    </a>
  );
}

/**
 * Legend chips of a Solana pool: live liquidity, the token details (with risk checks) and the
 * Jupiter swap, plus the CoinGecko credit.
 */
export function SolanaChips({ symbolId }: { symbolId: string }) {
  const t = useT();
  const pool = useSolPool(symbolId);
  const [liq, setLiq] = useState<number | null>(null);
  const [info, setInfo] = useState(false);
  const [busy, setBusy] = useState(false);

  // The liquidity comes with every price poll (15 s); read it on the same beat.
  useEffect(() => {
    const read = () => setLiq(getFeed().solana.liquidity(symbolId));
    read();
    const timer = setInterval(read, 15_000);
    return () => clearInterval(timer);
  }, [symbolId, pool]);

  return (
    <>
      <span className={s.solChips}>
        {liq !== null && (
          <span className={s.solChip} title={t('sol.liquidity')}>
            <Droplets size={11} /> {usdCompact(liq)}
          </span>
        )}
        {pool && (
          <>
            <button type="button" className={s.solChipBtn} onClick={() => setInfo(true)} title={t('sol.info')}>
              <Info size={12} /> {t('sol.infoShort')}
            </button>
            <button
              type="button"
              className={`${s.solChipBtn} ${s.solChipSwap}`}
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await openSwap({ mint: pool.base.address, symbol: pool.base.symbol, logo: pool.base.logo });
                } catch {
                  setInfo(true);
                } finally {
                  setBusy(false);
                }
              }}
              title={t('sol.swap', { s: pool.base.symbol })}
            >
              {busy ? <Loader2 size={12} className={s.spin} /> : <ArrowLeftRight size={12} />} {t('sol.swapShort')}
            </button>
          </>
        )}
        <CoinGeckoCredit />
      </span>
      {info && pool && <SolanaTokenDialog pool={pool} onClose={() => setInfo(false)} />}
    </>
  );
}
