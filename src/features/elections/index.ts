// Manifestos and promises, campaigns, constituency map, PR-STV count, candidates.
import './system';

// UI imports stylesheets, which headless scripts (tsx) cannot load.
if (typeof document !== 'undefined') await import('./ui');
