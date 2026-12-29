import '@fontsource-variable/archivo/wdth.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { load } from './data/store.ts';
import { App } from './ui/App.tsx';
import './ui/style.css';

void load();
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
