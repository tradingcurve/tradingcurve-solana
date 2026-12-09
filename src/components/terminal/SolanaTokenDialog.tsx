'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeftRight, Check, CheckCircle2, Copy, ExternalLink, Globe, Loader2, Send, ShieldCheck } from 'lucide-react';
import { loadTokenInfo, openSwap } from '@/lib/market/solana-client';
import type { SolPool, SolTokenInfo } from '@/lib/market/solana-shared';
import { shortAddress } from '@/lib/market/solana-shared';
import { pct, usdCompact, usdPrice } from '@/lib/market/screener-client';
import { useT } from '@/lib/terminal/hooks';
import { CoinLogo } from './CoinLogo';
import { Modal } from './Modal';
import { CoinGeckoCredit } from './SolanaChips';
import s from './terminal.module.css';

/** How long ago, short: 3 m, 5 h, 12 d, 2 y. */
export function ageText(ms: number | null): string {
  if (!ms) return '–';
  const m = Math.max(0, (Date.now() - ms) / 60_000);
  if (m < 60) return `${Math.floor(m)} m`;
  if (m < 1440) return `${Math.floor(m / 60)} h`;
  if (m < 525_600) return `${Math.floor(m / 1440)} d`;
  return `${(m / 525_600).toFixed(1)} y`;
}

function CopyAddress({ value }: { value: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={s.solAddr}
      title={value}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {}
      }}
    >
      <code>{shortAddress(value)}</code> {done ? <Check size={12} /> : <Copy size={12} />}
    </button>
  );
}

/**
 * Details of a Solana token and its pool, from the CoinGecko onchain API: market numbers, the
 * GeckoTerminal trust score, holders and the risk flags a trader checks before buying a new
 * token (mint and freeze authority, honeypot, top 10 wallets). Swap opens Jupiter.
 */
export function SolanaTokenDialog({ pool, onClose }: { pool: SolPool; onClose: () => void }) {
  const t = useT();
  const [info, setInfo] = useState<SolTokenInfo | null | undefined>(undefined);
  const [swapErr, setSwapErr] = useState(false);
  const [swapBusy, setSwapBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    void loadTokenInfo(pool.base.address).then((x) => alive && setInfo(x));
    return () => {
      alive = false;
    };
  }, [pool.base.address]);

  // Risk flags: what can hurt a buyer. Unknown values are left out instead of guessed.
  const risks: Array<{ ok: boolean; text: string }> = [];
  if (info) {
    if (info.mintAuthority !== null) risks.push({ ok: !info.mintAuthority, text: t(info.mintAuthority ? 'sol.riskMint' : 'sol.okMint') });
    if (info.freezeAuthority !== null) risks.push({ ok: !info.freezeAuthority, text: t(info.freezeAuthority ? 'sol.riskFreeze' : 'sol.okFreeze') });
    if (info.honeypot !== null) risks.push({ ok: !info.honeypot, text: t(info.honeypot ? 'sol.riskHoneypot' : 'sol.okHoneypot') });
    if (info.top10Pct !== null) risks.push({ ok: info.top10Pct < 30, text: t('sol.top10', { n: info.top10Pct.toFixed(1) }) });
  }
  if (pool.liquidity !== null) risks.push({ ok: pool.liquidity >= 50_000, text: t(pool.liquidity >= 50_000 ? 'sol.okLiq' : 'sol.riskLiq', { v: usdCompact(pool.liquidity) }) });
  if (pool.createdAt !== null && Date.now() - pool.createdAt < 86_400_000) risks.push({ ok: false, text: t('sol.riskNew', { v: ageText(pool.createdAt) }) });

  const stats: Array<[string, string]> = [
    [t('sol.price'), usdPrice(pool.price)],
    [t('sol.chg24'), pct(pool.change.h24)],
    [t('sol.liquidity'), usdCompact(pool.liquidity)],
    [t('sol.vol24'), usdCompact(pool.volume.h24)],
    [t('sol.mcap'), usdCompact(pool.marketCap ?? pool.fdv)],
    [t('sol.fdv'), usdCompact(pool.fdv)],
    [t('sol.txns24'), `${pool.txns.h24.buys.toLocaleString()} / ${pool.txns.h24.sells.toLocaleString()}`],
    [t('sol.age'), ageText(pool.createdAt)]
  ];

  return (
    <Modal title={`${pool.base.symbol} · ${pool.dex}`} onClose={onClose} width={520}>
      <div className={s.solHead}>
        <CoinLogo base={pool.base.symbol} src={pool.base.logo ?? undefined} size={36} />
        <div>
          <b>{info?.name || pool.base.name || pool.base.symbol}</b>
          <span className={s.muted}>
            {pool.base.symbol}/{pool.quote.symbol} · {pool.dex} · Solana
          </span>
        </div>
        {info?.score !== null && info?.score !== undefined && (
          <span className={`${s.solScore} ${info.score >= 70 ? s.solGood : info.score >= 40 ? s.solMid : s.solBad}`} title={t('sol.scoreHint')}>
            <ShieldCheck size={13} /> {info.score}
          </span>
        )}
      </div>

      <div className={s.solAddrs}>
        <span>
          {t('sol.token')} <CopyAddress value={pool.base.address} />
        </span>
        <span>
          {t('sol.pool')} <CopyAddress value={pool.pool} />
        </span>
      </div>

      <div className={s.solStats}>
        {stats.map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            <b className="num">{v}</b>
          </div>
        ))}
      </div>

      {info === undefined ? (
        <p className={s.muted}>
          <Loader2 size={14} className={s.spin} /> {t('t.loading')}…
        </p>
      ) : (
        <>
          {info?.launchpad && (
            <div className={s.solLaunch}>
              <span>{info.launchpad.completed ? t('sol.graduated') : t('sol.bonding', { n: (info.launchpad.progressPct ?? 0).toFixed(0) })}</span>
              {!info.launchpad.completed && (
                <span className={s.solBar}>
                  <i style={{ width: `${Math.min(100, info.launchpad.progressPct ?? 0)}%` }} />
                </span>
              )}
            </div>
          )}
          <p className={s.solSection}>{t('sol.checks')}</p>
          <ul className={s.solRisks}>
            {risks.map((r) => (
              <li key={r.text} className={r.ok ? s.solGood : s.solMid}>
                {r.ok ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />} {r.text}
              </li>
            ))}
            {info?.holders !== null && info?.holders !== undefined && (
              <li className={s.muted}>
                <CheckCircle2 size={14} /> {t('sol.holders', { n: info.holders.toLocaleString() })}
              </li>
            )}
          </ul>
          {info?.description && <p className={s.solDesc}>{info.description}</p>}
          <div className={s.solLinks}>
            {info?.websites.map((u) => (
              <a key={u} href={u} target="_blank" rel="noopener noreferrer nofollow">
                <Globe size={13} /> {u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '').slice(0, 28)}
              </a>
            ))}
            {info?.twitter && (
              <a href={`https://x.com/${info.twitter}`} target="_blank" rel="noopener noreferrer nofollow">
                X @{info.twitter}
              </a>
            )}
            {info?.telegram && (
              <a href={`https://t.me/${info.telegram}`} target="_blank" rel="noopener noreferrer nofollow">
                <Send size={13} /> Telegram
              </a>
            )}
            <a href={`https://solscan.io/token/${pool.base.address}`} target="_blank" rel="noopener noreferrer">
              Solscan <ExternalLink size={12} />
            </a>
            <a href={`https://www.geckoterminal.com/solana/pools/${pool.pool}`} target="_blank" rel="noopener noreferrer">
              GeckoTerminal <ExternalLink size={12} />
            </a>
          </div>
        </>
      )}

      <p className={s.solNote}>{t('sol.notAdvice')}</p>
      <div className={s.solFoot}>
        <CoinGeckoCredit />
        <button
          type="button"
          className={`${s.btnPrimary} ${s.solSwapBtn}`}
          disabled={swapBusy}
          onClick={async () => {
            setSwapBusy(true);
            setSwapErr(false);
            try {
              await openSwap({ mint: pool.base.address, symbol: pool.base.symbol, logo: pool.base.logo });
              onClose();
            } catch {
              setSwapErr(true);
            } finally {
              setSwapBusy(false);
            }
          }}
        >
          {swapBusy ? <Loader2 size={14} className={s.spin} /> : <ArrowLeftRight size={14} />} {t('sol.swap', { s: pool.base.symbol })}
        </button>
      </div>
      {swapErr && <p className={s.solErr}>{t('sol.swapFail')}</p>}
    </Modal>
  );
}
