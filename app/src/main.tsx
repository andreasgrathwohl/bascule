import '@fontsource-variable/archivo/wdth.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { load } from './data/store.ts';
import { App } from './ui/App.tsx';
import { Gate } from './ui/Gate.tsx';
import { Start } from './ui/Start.tsx';
import './ui/style.css';
import { restoreRun, resumeRun } from './training/session.ts';
import { startTheme } from './ui/theme.ts';

startTheme();
restoreRun();
void load().then(resumeRun);
createRoot(document.getElementById('root')!).render(<StrictMode><Gate><Start><App /></Start></Gate></StrictMode>);
