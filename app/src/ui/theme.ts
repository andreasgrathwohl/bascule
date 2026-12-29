import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';

export type Theme = 'auto' | 'light' | 'dark';
const KEY = 'bascule.aussehen', night = matchMedia('(prefers-color-scheme: dark)');
export const theme = () => (localStorage.getItem(KEY) ?? 'auto') as Theme;

function apply() {
  const t = theme(), dark = t === 'dark' || (t === 'auto' && night.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b1122' : '#eef2f8');
  // „Dark“ heißt hier: helle Schrift für dunklen Grund.
  if (Capacitor.isNativePlatform()) void SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {});
}
export function setTheme(t: Theme) { localStorage.setItem(KEY, t); apply(); }
/** Vor dem ersten Bild aufrufen, sonst blitzt es hell auf. */
export function startTheme() { apply(); night.addEventListener('change', apply); }
