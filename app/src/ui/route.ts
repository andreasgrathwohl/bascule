import { useSyncExternalStore } from 'react';

const listen = (f: () => void) => { addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); };
/** Adresse nach dem #, in Teile zerlegt: #/ritt/abc → ['ritt', 'abc'] */
export const parts = (hash: string) => hash.replace(/^#?\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
export const useRoute = () => parts(useSyncExternalStore(listen, () => location.hash));

// Eigener Verlauf der Seiten: Zurück heißt immer eine Ebene hoch, und die Seite steht dort, wo man sie verlassen hat.
const pageOf = (hash: string) => parts(hash).slice(0, 2).join('/');
const trail = [pageOf(location.hash)], scrolls = new Map<string, number>();
let replacing = false, returned = false;
history.scrollRestoration = 'manual';
addEventListener('hashchange', () => {
  const to = pageOf(location.hash), from = trail.at(-1)!;
  if (to !== from) {
    scrolls.set(from, scrollY);
    returned = replacing || trail.at(-2) === to;
    if (replacing) trail[trail.length - 1] = to; else if (returned) trail.pop(); else trail.push(to);
  }
  replacing = false;
});
/** Wie weit die Seite beim Verlassen gescrollt war */
export const scrollOf = (path: string) => scrolls.get(pageOf(path)) ?? 0;
export const cameBack = () => returned;
export function goUp(to: string) {
  if (trail.at(-2) === pageOf(to)) { history.back(); return; }
  replacing = true;
  location.replace(`#${to}`);
}
export const go = (path: string) => { location.hash = path; };
/** Teil einer Seite wechseln: Die Adresse merkt ihn sich, „Zurück“ verlässt trotzdem die Seite. */
export const swap = (path: string) => location.replace(`#${path}`);
const query = (min: number) => { const q = matchMedia(`(min-width: ${min}px)`); return [(f: () => void) => { q.addEventListener('change', f); return () => q.removeEventListener('change', f); }, () => q.matches] as const; };
const two = query(760), three = query(1040);
/** Platz für zwei Teile nebeneinander */
export const useTwo = () => useSyncExternalStore(...two);
/** Platz, damit die Rittliste daneben stehen bleibt */
export const useList = () => useSyncExternalStore(...three);
