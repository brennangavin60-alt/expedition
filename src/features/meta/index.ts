// Title screen, quick-starts, demo mode, settings, achievements, past runs, tutorial, memoir.
import { setDemoResolver } from '../../game/api';
import { registerScreen, registerSlot } from '../../ui/slots';
import './achievements';
import { AboutScreen } from './AboutScreen';
import { MetaMenu } from './MenuEntries';
import { PastRunsScreen } from './PastRunsScreen';
import { QuickStartScreen } from './QuickStartScreen';
import { SettingsScreen } from './SettingsScreen';
import { startSfxWatcher } from './sfx';

registerScreen({ id: 'settings', component: SettingsScreen, noGame: true });
registerScreen({ id: 'about', component: AboutScreen, noGame: true });
registerScreen({ id: 'runs', component: PastRunsScreen, noGame: true });
registerScreen({ id: 'quick', component: QuickStartScreen, noGame: true });
registerSlot('menu', { id: 'meta-menu', order: 10, component: MetaMenu });

// Demo answers are loaded on first use so the main bundle does not carry them.
setDemoResolver((path, body) => import('./demo').then((m) => m.resolveDemo(path, body)));

startSfxWatcher();
