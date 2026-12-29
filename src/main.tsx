import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { startAutosave, startMoneyFormat } from './store/project';
import { startTheme } from './theme';
import { installWriteGuard } from './sync/guard';
import { startFileAutosave, startLaunchQueue } from './io/fileSave';
import { startGoogleDriveAutosave } from './io/googleDrive';
import { startOffline } from './offline';
import { startCardTables } from './ui/cardTables';
import { startKeyboardInset } from './ui/responsive';
import { applyPrefs } from './prefs';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/courier-prime/400.css';
import '@fontsource/courier-prime/400-italic.css';
import '@fontsource/courier-prime/700.css';
import '@fontsource/courier-prime/700-italic.css';
import './styles.css';
import './ui/ui2.css';
import './ui/levi.css';
import '@fontsource/figtree/400.css';
import '@fontsource/figtree/500.css';
import '@fontsource/figtree/600.css';
import '@fontsource/figtree/700.css';
import '@fontsource/anton/400.css';
import './ui/film.css';

startAutosave();
startMoneyFormat();
startTheme();
installWriteGuard();
startFileAutosave();
startGoogleDriveAutosave();
startLaunchQueue();
startOffline();
startCardTables();
startKeyboardInset();
applyPrefs();
// Dev only: opengateAudit() in the console lists text running off its button, menu or the screen.
if (import.meta.env.DEV) void import('./ui/overflowAudit').then((m) => m.installOverflowAudit());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
