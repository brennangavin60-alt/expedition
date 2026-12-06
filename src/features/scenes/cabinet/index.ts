import { isHead } from '../../../game/selectors';
import { reviewViewOf, useDivision } from '../chamber/division';
import { registerScene } from '../registry';
import { CabinetTable, inCabinetReview } from './CabinetTable';

registerScene({
  id: 'cabinet',
  label: (g) => g.country.titles.cabinet.replace(/^the /i, ''),
  priority: 3,
  match: (g, s) => {
    // a division in progress belongs to the chamber
    if (useDivision.getState().div) return false;
    return (s === 'cabinet' && g.gov.inPower && isHead(g)) || (s === 'decisions' && inCabinetReview(g) && reviewViewOf(g) === 'cabinet');
  },
  component: CabinetTable,
});
