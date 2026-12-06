import { isHead } from '../../../game/selectors';
import { reviewViewOf } from '../chamber/division';
import { registerScene } from '../registry';
import { CabinetTable, inCabinetReview } from './CabinetTable';

registerScene({
  id: 'cabinet',
  label: (g) => g.country.titles.cabinet.replace(/^the /i, ''),
  priority: 3,
  match: (g, s) => (s === 'cabinet' && g.gov.inPower && isHead(g)) || (s === 'decisions' && inCabinetReview(g) && reviewViewOf(g) === 'cabinet'),
  component: CabinetTable,
});
