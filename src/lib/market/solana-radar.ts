'use client';

import { create } from 'zustand';
import { showSystemNotification } from '@/lib/alerts/notify';
import { useTerminal } from '@/lib/terminal/store';
import { getFeed } from './index';
import type { SolPool } from './solana-shared';

/**
 * Long tail radar: while the app is open, watches the new Solana pools (CoinGecko onchain API)
 * and warns when one appears with at least the chosen liquidity. Turned on from the DEX
 * screener; the choice is kept in this browser. Price alerts on any pool use the normal alerts.
 */
const KEY = 'tc:sol-radar';
const POLL_MS = 45_000;
/** Only pools born recently count as new (the list also carries older ones). */
const FRESH_MS = 60 * 60_000;

interface RadarState {
  on: boolean;
  minLiq: number;
  set(next: Partial<Pick<RadarState, 'on' | 'minLiq'>>): void;
}

function load(): { on: boolean; minLiq: number } {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { on?: boolean; minLiq?: number } | null;
    return { on: !!v?.on, minLiq: typeof v?.minLiq === 'number' ? v.minLiq : 50_000 };
  } catch {
    return { on: false, minLiq: 50_000 };
  }
}

export const useSolRadar = create<RadarState>((set, get) => ({
  ...(typeof window === 'undefined' ? { on: false, minLiq: 50_000 } : load()),
  set(next) {
    set(next);
    try {
      localStorage.setItem(KEY, JSON.stringify({ on: get().on, minLiq: get().minLiq }));
    } catch {
      /* storage unavailable */
    }
  }
}));

const fmt = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round(n / 1e3)}K`);

/** Starts the radar loop; returns the stop function. Started once by the terminal. */
export function startSolRadar(): () => void {
  let timer: ReturnType<typeof setInterval> | null = null;
  let seen: Set<string> | null = null;

  const check = async () => {
    const { on, minLiq } = useSolRadar.getState();
    if (!on || document.visibilityState === 'hidden') return;
    try {
      const r = await fetch('/api/solana/list?list=new');
      if (!r.ok) return;
      const { pools } = (await r.json()) as { pools: SolPool[] };
      const now = Date.now();
      // First look: what is there now is not news.
      if (!seen) {
        seen = new Set(pools.map((p) => p.pool));
        return;
      }
      for (const p of pools) {
        if (seen.has(p.pool)) continue;
        seen.add(p.pool);
        if ((p.liquidity ?? 0) < minLiq || (p.createdAt && now - p.createdAt > FRESH_MS)) continue;
        getFeed().solana.rememberPools([p]);
        const text = `${p.base.symbol}/${p.quote.symbol} · ${p.dex} · ${fmt(p.liquidity ?? 0)}`;
        useTerminal.getState().showHint(`Solana radar: ${text}`, false);
        showSystemNotification('Solana radar · Trading Curve', text, `sol-radar-${p.pool}`);
      }
      if (seen.size > 2000) seen = new Set(pools.map((p) => p.pool));
    } catch {
      /* offline for a moment: the next round tries again */
    }
  };

  const sync = () => {
    const on = useSolRadar.getState().on;
    if (on && !timer) {
      void check();
      timer = setInterval(() => void check(), POLL_MS);
    } else if (!on && timer) {
      clearInterval(timer);
      timer = null;
      seen = null;
    }
  };
  sync();
  const unsub = useSolRadar.subscribe(sync);
  return () => {
    unsub();
    if (timer) clearInterval(timer);
  };
}
