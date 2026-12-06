// Screens, navigation and panels. Loaded from index.ts only where there is a DOM.
import { registerNav, registerScreen, registerSlot } from '../../ui/slots';
import { BudgetScreen } from './BudgetScreen';
import { MarketsPanel, RatingResultsPanel } from './MarketsPanels';
import { OutlookScreen } from './OutlookScreen';
import { LeaguePanel, WorldScreen } from './WorldScreen';

registerScreen({ id: 'budget', component: BudgetScreen });
registerScreen({ id: 'outlook', component: OutlookScreen });
registerScreen({ id: 'world', component: WorldScreen });

const ruling = (g: { phase: string }) => g.phase === 'government' || g.phase === 'opposition';
registerNav({ id: 'budget', label: 'Budget', icon: 'coins', order: 25, show: ruling });
registerNav({ id: 'outlook', label: 'Outlook', icon: 'clock', order: 26, show: ruling });
registerNav({ id: 'world', label: 'League table', icon: 'map', order: 85, show: (g) => g.phase !== 'setup' });

registerSlot('briefing.side', { id: 'economy-markets', order: 20, component: MarketsPanel, show: (g) => g.phase === 'government' });
registerSlot('results.side', { id: 'economy-rating', order: 20, component: RatingResultsPanel, show: (g) => g.phase === 'government' });
registerSlot('popularity.main', { id: 'economy-league', order: 50, component: LeaguePanel });
