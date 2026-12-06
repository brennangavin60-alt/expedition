// Diplomacy, pressure groups, protests, donations, referendums.
import './system';

export { campaignBonusOf } from './types';

// UI imports stylesheets, which headless scripts (tsx) cannot load.
if (typeof document !== 'undefined') await import('./ui');
