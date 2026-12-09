'use client';

import { useEffect, useState } from 'react';
import { getFeed } from './index';
import type { SolList, SolPool, SolTokenInfo } from './solana-shared';

/**
 * Browser helpers of the Solana features: screener lists, token details and the Jupiter swap.
 */

export const SOL_MINT = 'So11111111111111111111111111111111111111112';
export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

/** A screener list (trending, new, top), refreshed every minute while it is on screen. */
export function useSolList(list: SolList) {
  const [state, setState] = useState<{ pools: SolPool[]; updatedAt: number | null; error: boolean; loading: boolean }>({ pools: [], updatedAt: null, error: false, loading: true });
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    const load = () =>
      fetch(`/api/solana/list?list=${list}`)
        .then((r) => (r.ok ? (r.json() as Promise<{ pools: SolPool[]; updatedAt: number }>) : Promise.reject(new Error(String(r.status)))))
        .then((j) => {
          if (!alive) return;
          // The chart can open any of these pools right away.
          getFeed().solana.rememberPools(j.pools);
          setState({ pools: j.pools, updatedAt: j.updatedAt, error: false, loading: false });
        })
        .catch(() => alive && setState((s) => ({ ...s, error: true, loading: false })));
    void load();
    const timer = setInterval(() => document.visibilityState === 'visible' && void load(), list === 'new' ? 30_000 : 60_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [list]);
  return state;
}

const infoCache = new Map<string, Promise<SolTokenInfo | null>>();

export function loadTokenInfo(address: string): Promise<SolTokenInfo | null> {
  let p = infoCache.get(address);
  if (!p) {
    p = fetch(`/api/solana/token?address=${encodeURIComponent(address)}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ info: SolTokenInfo | null }>) : { info: null }))
      .then((j) => j.info)
      .catch(() => {
        infoCache.delete(address);
        return null;
      });
    infoCache.set(address, p);
  }
  return p;
}

/** The pool behind a chart symbol (SOLANA:<pool>), loading it when needed. */
export function useSolPool(symbolId: string | null) {
  const pool = symbolId?.startsWith('SOLANA:') ? symbolId.slice(7) : null;
  const [data, setData] = useState<SolPool | null>(() => (pool ? (getFeed().solana.pools.get(pool) ?? null) : null));
  useEffect(() => {
    if (!pool) return setData(null);
    const known = getFeed().solana.pools.get(pool);
    if (known) setData(known);
    else void getFeed().resolve(`SOLANA:${pool}`).then(() => setData(getFeed().solana.pools.get(pool) ?? null));
  }, [pool]);
  return data;
}

// ─── Jupiter swap ───────────────────────────────────────────────────

interface JupiterPlugin {
  init(props: Record<string, unknown>): void;
  close?(): void;
}
declare global {
  interface Window {
    Jupiter?: JupiterPlugin;
  }
}

const PLUGIN_SRC = 'https://plugin.jup.ag/plugin-v1.js';
let pluginLoad: Promise<JupiterPlugin> | null = null;

/** Loads Jupiter's swap plugin only when someone presses Swap (it is about 400 KB). */
function loadPlugin(): Promise<JupiterPlugin> {
  if (window.Jupiter) return Promise.resolve(window.Jupiter);
  pluginLoad ??= new Promise<JupiterPlugin>((resolve, reject) => {
    const el = document.createElement('script');
    el.src = PLUGIN_SRC;
    el.async = true;
    el.dataset.preload = '';
    el.onload = () => {
      const wait = (n: number) => (window.Jupiter ? resolve(window.Jupiter) : n > 50 ? reject(new Error('jupiter')) : setTimeout(() => wait(n + 1), 100));
      wait(0);
    };
    el.onerror = () => {
      pluginLoad = null;
      reject(new Error('jupiter'));
    };
    document.head.appendChild(el);
  });
  return pluginLoad;
}

/** What the swap window shows: the token to buy. */
export interface SwapTarget {
  mint: string;
  symbol: string;
  logo?: string | null;
}

/** Asks the terminal to open the swap window (SwapDialog listens to this event). */
export const SWAP_EVENT = 'tc:swap';

/**
 * Opens the swap of a token in our own window, with Jupiter inside it. Loads Jupiter first so
 * a failure (offline, blocked script) reaches the button that was pressed.
 */
export async function openSwap(target: SwapTarget): Promise<void> {
  await loadPlugin();
  window.dispatchEvent(new CustomEvent<SwapTarget>(SWAP_EVENT, { detail: target }));
}

/**
 * Puts Jupiter's swap form inside the element with this id. Jupiter connects the wallet
 * (Phantom, Solflare, Backpack...) and the person signs in their own wallet: Trading Curve never
 * holds funds or signs anything. Spending SOL by default; USDC when the token is SOL itself.
 */
export async function mountSwap(targetId: string, outputMint: string): Promise<void> {
  const plugin = await loadPlugin();
  plugin.init({
    displayMode: 'integrated',
    integratedTargetId: targetId,
    formProps: {
      initialInputMint: outputMint === SOL_MINT ? USDC_MINT : SOL_MINT,
      initialOutputMint: outputMint
    },
    containerStyles: { width: '100%' }
  });
  fitSwap(targetId);
}

/**
 * Jupiter draws its form in a fixed 550 px box, which leaves a black gap under the button in our
 * window. Its box lives in a shadow root, so our CSS cannot reach it: once it appears we add one
 * rule inside it that lets the box take the height of the form. The token list (the form is
 * hidden while it is open) keeps the 550 px it needs to scroll.
 */
function fitSwap(targetId: string, tries = 0): void {
  const root = document.getElementById(targetId)?.querySelector('#jupiter-plugin-instance > div')?.shadowRoot;
  if (!root) {
    if (tries < 80) setTimeout(() => fitSwap(targetId, tries + 1), 100);
    return;
  }
  if (root.getElementById('tc-fit')) return;
  const style = document.createElement('style');
  style.id = 'tc-fit';
  style.textContent = '.h-\\[550px\\]:has(form:not(.hidden)){height:auto!important}';
  root.appendChild(style);
}

/** Lets Jupiter clean up when our window closes. */
export function closeSwap(): void {
  try {
    window.Jupiter?.close?.();
  } catch {
    /* already closed */
  }
}
