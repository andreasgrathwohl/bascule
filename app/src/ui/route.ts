import { useSyncExternalStore } from 'react';

const listen = (f: () => void) => { addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); };
/** Adresse nach dem #, in Teile zerlegt: #/ritt/abc → ['ritt', 'abc'] */
export const useRoute = () => useSyncExternalStore(listen, () => location.hash).replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
export const go = (path: string) => { location.hash = path; };
