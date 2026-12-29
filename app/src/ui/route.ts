import { useSyncExternalStore } from 'react';

const listen = (f: () => void) => { addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); };
/** Adresse nach dem #, in Teile zerlegt: #/ritt/abc → ['ritt', 'abc'] */
export const useRoute = () => useSyncExternalStore(listen, () => location.hash).replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
export const go = (path: string) => { location.hash = path; };
/** Teil einer Seite wechseln: Die Adresse merkt ihn sich, „Zurück“ verlässt trotzdem die Seite. */
export const swap = (path: string) => location.replace(`#${path}`);
const query = (min: number) => { const q = matchMedia(`(min-width: ${min}px)`); return [(f: () => void) => { q.addEventListener('change', f); return () => q.removeEventListener('change', f); }, () => q.matches] as const; };
const two = query(760), three = query(1040);
/** Platz für zwei Teile nebeneinander */
export const useTwo = () => useSyncExternalStore(...two);
/** Platz, damit die Rittliste daneben stehen bleibt */
export const useList = () => useSyncExternalStore(...three);
