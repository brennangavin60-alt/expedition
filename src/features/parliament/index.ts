// Political capital, votes and rebels, cabinet, and the "What if?" preview.
import './system';

export { signCurrentPackage } from './actions';

// UI imports stylesheets, which headless scripts (tsx) cannot load.
if (typeof document !== 'undefined') await import('./ui');
