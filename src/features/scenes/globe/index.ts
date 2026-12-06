import { registerScene } from '../registry';
import { GlobeScene } from './Globe';

registerScene({
  id: 'globe',
  label: () => 'Globe',
  match: (_g, s) => s === 'world' || s === 'diplomacy',
  component: GlobeScene,
});
