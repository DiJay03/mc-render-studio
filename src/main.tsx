import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { startBackup } from './ui/backup';
import { startFiles } from './ui/files';
import { startRecent } from './ui/recent';
import { startGame } from './ui/game';
import { startPacks } from './ui/packs';
import { CrashGuard } from './ui/Notices';
import './styles.css';

// Im Windows-Programm zeigt das System die Meldungen (desktop/preload.cjs).
const desktop = (window as { desktop?: Pick<Window, 'alert' | 'confirm'> }).desktop;
if (desktop) Object.assign(window, { alert: desktop.alert, confirm: desktop.confirm });

startRecent();
startBackup();
startFiles();
void startPacks();
void startGame();

createRoot(document.getElementById('root')!).render(<StrictMode><CrashGuard><App /></CrashGuard></StrictMode>);
