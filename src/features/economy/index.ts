// Economy depth: markets, budget breakdown, long-term outlook, league table.
import './ageing';
import './history';
import './markets';

// UI imports stylesheets, which headless scripts (tsx) cannot load.
if (typeof document !== 'undefined') await import('./ui');
