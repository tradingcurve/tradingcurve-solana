'use client';

import { useMemo, useState } from 'react';
import { ArrowLeftRight, BellRing, CandlestickChart, Info, Search } from 'lucide-react';
import { requestNotificationPermission } from '@/lib/alerts/notify';
import { useSolRadar } from '@/lib/market/solana-radar';
import { useTerminal } from '@/lib/terminal/store';
import { useT } from '@/lib/terminal/hooks';
import type { DictKey } from '@/lib/i18n';
import { openSwap, useSolList } from '@/lib/market/solana-client';
import type { SolList, SolPool } from '@/lib/market/solana-shared';
import { pct, usdCompact, usdPrice } from '@/lib/market/screener-client';
import { CoinLogo } from './CoinLogo';
import { SolanaTokenDialog, ageText } from './SolanaTokenDialog';
import { SortTh, useMoreRows, useSorted, type Col, type Dir } from './ScreenerView';
import h from './hub.module.css';
import s from './terminal.module.css';

const LISTS: SolList[] = ['trending', 'new', 'top'];
/** Minimum liquidity filter, in USD. */
const MIN_LIQ = [0, 10_000, 50_000, 250_000, 1_000_000];

const chg = (n: number | null) => <span className={n === null ? h.muted : n >= 0 ? h.up : h.down}>{pct(n)}</span>;

/**
 * DEX screener: Solana pools from the CoinGecko onchain API (trending, new, top by volume),
 * filtered by liquidity, DEX and text. A row opens the pool on the chart; the buttons open the
 * token details or a Jupiter swap.
 */
export function SolanaScreener() {
  const t = useT();
  const [list, setList] = useState<SolList>('trending');
  const { pools, updatedAt, error, loading } = useSolList(list);
  const openChartInTab = useTerminal((st) => st.openChartInTab);
  const [q, setQ] = useState('');
  const [minLiq, setMinLiq] = useState(10_000);
  const [dex, setDex] = useState('all');
  const [sortKey, setSortKey] = useState('default');
  const [dir, setDir] = useState<Dir>(1);
  const [info, setInfo] = useState<SolPool | null>(null);
  const radar = useSolRadar();

  const dexes = useMemo(() => [...new Set(pools.map((p) => p.dex))].sort(), [pools]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return pools.filter(
      (p) =>
        (p.liquidity ?? 0) >= minLiq &&
        (dex === 'all' || p.dex === dex) &&
        (!needle || p.base.symbol.toLowerCase().includes(needle) || p.base.name.toLowerCase().includes(needle) || p.base.address === q.trim() || p.pool === q.trim())
    );
  }, [pools, q, minLiq, dex]);

  const onSort = (k: string) => {
    if (k === sortKey) setDir((d) => (d === 1 ? -1 : 1));
    else {
      setSortKey(k);
      setDir(k === 'name' || k === 'age' ? 1 : -1);
    }
  };

  const columns: Col<SolPool>[] = useMemo(
    () => [
      { key: 'default', label: 'scr.col.rank', left: true, sort: (r) => pools.indexOf(r), cell: (r) => <span className={h.rank}>{pools.indexOf(r) + 1}</span>, mobile: false },
      {
        key: 'name',
        label: 'sol.col.pool',
        left: true,
        sort: (r) => r.base.symbol,
        cell: (r) => (
          <span className={`${h.coinCell} ${s.solPoolCell}`}>
            <CoinLogo base={r.base.symbol} src={r.base.logo ?? undefined} size={20} />
            <span className={s.solPoolText}>
              <span className={h.coinSym}>{r.base.symbol}</span>
              <span className={h.coinName}>
                /{r.quote.symbol} · {r.dex}
              </span>
            </span>
            <CandlestickChart size={13} className={h.chartHint} aria-hidden="true" />
          </span>
        )
      },
      { key: 'price', label: 'scr.col.price', sort: (r) => r.price, cell: (r) => usdPrice(r.price) },
      { key: 'm5', label: 'sol.col.5m', sort: (r) => r.change.m5, cell: (r) => chg(r.change.m5), mobile: false },
      { key: 'h1', label: 'scr.col.1h', sort: (r) => r.change.h1, cell: (r) => chg(r.change.h1), mobile: false },
      { key: 'h24', label: 'scr.col.24h', sort: (r) => r.change.h24, cell: (r) => chg(r.change.h24) },
      { key: 'volume', label: 'scr.col.volume', sort: (r) => r.volume.h24, cell: (r) => usdCompact(r.volume.h24), mobile: false },
      { key: 'liquidity', label: 'sol.liquidity', sort: (r) => r.liquidity, cell: (r) => usdCompact(r.liquidity), mobile: false },
      { key: 'fdv', label: 'sol.col.mcap', sort: (r) => r.marketCap ?? r.fdv, cell: (r) => usdCompact(r.marketCap ?? r.fdv), mobile: false },
      {
        key: 'txns',
        label: 'sol.col.txns',
        sort: (r) => r.txns.h24.buys + r.txns.h24.sells,
        cell: (r) => {
          const total = r.txns.h24.buys + r.txns.h24.sells;
          const buys = total ? (r.txns.h24.buys / total) * 100 : 50;
          return (
            <span className={s.solTx} title={t('sol.buysSells', { b: r.txns.h24.buys.toLocaleString(), s: r.txns.h24.sells.toLocaleString() })}>
              <span className={s.solTxBar}>
                <i style={{ width: `${buys}%` }} />
              </span>
              {total.toLocaleString()}
            </span>
          );
        },
        mobile: false
      },
      { key: 'age', label: 'sol.age', sort: (r) => (r.createdAt ? -r.createdAt : null), cell: (r) => <span className={h.muted}>{ageText(r.createdAt)}</span>, mobile: false },
      {
        key: 'actions',
        label: 'sol.col.actions',
        cell: (r) => (
          <span className={s.solRowBtns}>
            <button
              type="button"
              className={s.legendBtn}
              title={t('sol.info')}
              aria-label={t('sol.info')}
              onClick={(e) => {
                e.stopPropagation();
                setInfo(r);
              }}
            >
              <Info size={14} />
            </button>
            <button
              type="button"
              className={`${s.legendBtn} ${s.solRowSwap}`}
              title={t('sol.swap', { s: r.base.symbol })}
              aria-label={t('sol.swap', { s: r.base.symbol })}
              onClick={(e) => {
                e.stopPropagation();
                void openSwap({ mint: r.base.address, symbol: r.base.symbol, logo: r.base.logo }).catch(() => setInfo(r));
              }}
            >
              <ArrowLeftRight size={14} />
            </button>
          </span>
        )
      }
    ],
    [pools, t]
  );

  const sorted = useSorted(filtered, columns, sortKey, dir);
  const { limit, sentinel } = useMoreRows(`${list}|${q}|${minLiq}|${dex}|${sortKey}|${dir}`);
  const open = (p: SolPool) => openChartInTab(`SOLANA:${p.pool}`);

  return (
    <>
      <div className={h.toolbar}>
        <div className={h.chips} role="tablist" aria-label={t('sol.lists')}>
          {LISTS.map((l) => (
            <button
              key={l}
              role="tab"
              aria-selected={list === l}
              className={`${h.chip} ${list === l ? h.chipOn : ''}`}
              onClick={() => {
                setList(l);
                setSortKey('default');
                setDir(1);
              }}
            >
              {t(`sol.list.${l}` as DictKey)}
            </button>
          ))}
        </div>
        <span className={h.grow} />
        <label className={h.search}>
          <Search size={14} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('sol.searchPh')} aria-label={t('sol.searchPh')} />
        </label>
        <select className={h.select} value={minLiq} onChange={(e) => setMinLiq(Number(e.target.value))} aria-label={t('sol.minLiq')}>
          {MIN_LIQ.map((v) => (
            <option key={v} value={v}>
              {v ? t('sol.liqAtLeast', { v: usdCompact(v) }) : t('sol.liqAny')}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={`${h.chip} ${radar.on ? h.chipOn : ''}`}
          aria-pressed={radar.on}
          title={t('sol.radarHint')}
          onClick={() => {
            if (!radar.on) void requestNotificationPermission();
            radar.set({ on: !radar.on, minLiq: Math.max(10_000, minLiq) });
          }}
        >
          <BellRing size={13} /> {radar.on ? t('sol.radarOn', { v: usdCompact(radar.minLiq) }) : t('sol.radar')}
        </button>
        <select className={h.select} value={dex} onChange={(e) => setDex(e.target.value)} aria-label="DEX">
          <option value="all">{t('sol.allDex')}</option>
          {dexes.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </div>

      {error && !pools.length ? (
        <div className={h.notice}>{t('scr.error')}</div>
      ) : loading && !pools.length ? (
        <div className={h.state}>{t('t.loading')}…</div>
      ) : (
        <>
          <div className={h.tableWrap}>
            <table className={`${h.table} ${s.solTable}`}>
              <thead>
                <tr>
                  {columns.map((c) => (
                    <SortTh key={c.key} col={c} sortKey={sortKey} dir={dir} onSort={onSort} />
                  ))}
                </tr>
              </thead>
              <tbody>
                {sorted.slice(0, limit).map((r) => (
                  <tr key={r.pool} className={h.row} onClick={() => open(r)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && open(r)} title={t('scr.openChart', { sym: r.base.symbol })}>
                    {columns.map((c) => (
                      <td key={c.key} className={`${c.left ? h.left : ''} ${c.mobile === false ? h.hideMobile : ''}`}>
                        {c.cell(r)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {!sorted.length && <div className={h.state}>{t('scr.empty')}</div>}
            <div ref={sentinel} />
          </div>
          <p className={h.attribution}>
            {t('scr.count', { n: sorted.length })} ·{' '}
            <a className={h.sourceLink} href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer">
              Data by CoinGecko API
            </a>
            {updatedAt && ` · ${t('scr.updated', { time: new Date(updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })}`}
          </p>
        </>
      )}
      {info && <SolanaTokenDialog pool={info} onClose={() => setInfo(null)} />}
    </>
  );
}
