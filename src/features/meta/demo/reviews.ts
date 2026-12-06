/**
 * Pre-written fiscal council reviews for demo mode. Each topic has a version for pushing a lever
 * up and one for pushing it down, with real precedents described as plainly and carefully as we can.
 * Where the evidence is thin the review says so and confidence drops to low.
 */

export type Dir = 'up' | 'down';
type Indicator = 'gdp_growth' | 'unemployment' | 'inflation' | 'debt_to_gdp' | 'deficit' | 'house_prices' | 'emigration' | 'gini';
type Group = 'young' | 'pensioners' | 'farmers' | 'business' | 'public_sector' | 'renters' | 'homeowners' | 'students';

export interface Template {
  precedents: { country: string; year: string; what_happened: string }[];
  /** deltas at scale 1; range is [low, high] as multiples of delta */
  effects: { indicator: Indicator; delta: number; range: [number, number]; lag_years: number }[];
  group_approval: { group: Group; delta: number }[];
  confidence: 'low' | 'medium' | 'high';
  review: string;
  winners: string[];
  losers: string[];
  score: number;
}

export interface TopicDef {
  id: string;
  /** matched against the lower-cased decision text, first match wins */
  match: RegExp;
  up: Template;
  down: Template;
}

const e = (indicator: Indicator, delta: number, lag_years: number, lo = 0.4, hi = 1.8): Template['effects'][number] => ({ indicator, delta, lag_years, range: delta >= 0 ? [delta * lo, delta * hi] : [delta * hi, delta * lo] });
const g = (group: Group, delta: number) => ({ group, delta });

export const TOPICS: TopicDef[] = [
  {
    id: 'banks',
    match: /\b(bank|guarantee|nama|bad bank|bailout|recapitali|nationalis|bondholder)/,
    up: {
      precedents: [
        { country: 'Sweden', year: '1992', what_happened: 'The government guaranteed all bank creditors but not shareholders, took stakes in failing banks and moved bad loans into separate asset-holding companies. The net cost was a few per cent of GDP and the banking system recovered within about four years.' },
        { country: 'Ireland', year: '2008', what_happened: 'A blanket guarantee covering six domestic banks was announced in September 2008. Bank losses on property loans were far larger than expected and the state eventually put about €64bn into the banks, close to 40% of GDP.' },
      ],
      effects: [e('gdp_growth', 0.25, 0, 0.2, 1.6), e('debt_to_gdp', 3.5, 1, 0.4, 3), e('deficit', 1.2, 1, 0.3, 3), e('unemployment', -0.2, 1, 0.1, 2)],
      group_approval: [g('business', 4), g('homeowners', 2), g('young', -4), g('public_sector', -2), g('renters', -2)],
      confidence: 'low',
      review: 'Backing the banks stops the immediate run and keeps credit flowing, which is why Sweden’s version worked. The risk is the size of the hole. If property losses turn out larger than the banks admit, the state inherits them, as happened in Ireland. How much you protect creditors, and whether you know what is on the banks’ books before you commit, matters more than the headline decision.',
      winners: ['Depositors', 'Firms that need credit', 'Bank bondholders'],
      losers: ['Future taxpayers', 'Young people who pay the bill later'],
      score: 0.1,
    },
    down: {
      precedents: [
        { country: 'Iceland', year: '2008', what_happened: 'The three largest banks were allowed to fail and capital controls were imposed. GDP fell by roughly a tenth over two years and unemployment peaked below 8%, but the state did not take on the banks’ foreign debts and growth returned from 2011.' },
        { country: 'United States', year: '2008', what_happened: 'Lehman Brothers was allowed to fail in September 2008. Credit markets froze within days and the government reversed course with a rescue of the wider system within weeks.' },
      ],
      effects: [e('gdp_growth', -0.6, 0, 0.5, 2), e('unemployment', 0.6, 1, 0.3, 2), e('debt_to_gdp', -2, 1, 0.3, 2.5)],
      group_approval: [g('business', -5), g('homeowners', -3), g('young', 2), g('public_sector', -1)],
      confidence: 'low',
      review: 'Letting a bank fail limits what the state owes, but only if the rest of the system holds. Iceland could do it because its banks were mostly funded abroad and its currency could fall. A country in the euro with domestic depositors has no such cushion, and a failure can spread to the next bank within days. This is the higher-risk path with the better long-run balance sheet.',
      winners: ['Taxpayers in later years'],
      losers: ['Depositors above any insured limit', 'Firms dependent on bank credit', 'Bank staff'],
      score: -0.05,
    },
  },
  {
    id: 'imf',
    match: /\b(imf|troika|ecb support|external support|haircut|default|restructur|burn the)/,
    up: {
      precedents: [
        { country: 'Ireland', year: '2010', what_happened: 'Ireland agreed an €85bn EU and IMF programme in November 2010 as bond yields passed 8%. It came with a four-year plan for cuts and tax rises and a reform timetable, and the country returned to market borrowing in 2013.' },
        { country: 'Argentina', year: '2001', what_happened: 'Argentina defaulted on about $95bn of debt, broke the peso’s peg to the dollar and lost roughly 11% of GDP in 2002. Growth of 8% or more a year returned from 2003, helped by a cheap currency and high crop prices.' },
      ],
      effects: [e('gdp_growth', -0.3, 0, 0.3, 2), e('deficit', -1.5, 1, 0.4, 2), e('debt_to_gdp', 2, 1, 0.3, 2.5), e('unemployment', 0.3, 1, 0.2, 2)],
      group_approval: [g('business', 2), g('public_sector', -5), g('pensioners', -3), g('young', -3)],
      confidence: 'medium',
      review: 'Outside support buys time and a lower borrowing rate, and in return sets the budget for several years. It tends to bring harder cuts sooner than a government would choose alone, and the political price is paid by whoever signs. Seeking support before the market closes entirely gets better terms.',
      winners: ['Bond investors', 'Anyone fearing a disorderly default'],
      losers: ['Public sector workers', 'Welfare recipients', 'The government’s standing'],
      score: 0.1,
    },
    down: {
      precedents: [
        { country: 'Greece', year: '2012', what_happened: 'Private holders of Greek government bonds took a loss of more than half the face value in March 2012. The economy was by then about a fifth smaller than in 2008, and a further bailout followed.' },
      ],
      effects: [e('gdp_growth', -0.4, 0, 0.3, 2), e('debt_to_gdp', 1, 1, 0.2, 3)],
      group_approval: [g('business', -2), g('pensioners', -1)],
      confidence: 'low',
      review: 'Refusing outside help only works if markets keep lending. If they stop, the choice is made for you, with less time and worse terms. There is little direct precedent for a euro member going it alone and the evidence is thin either way.',
      winners: ['National pride, briefly'],
      losers: ['Anyone relying on market access', 'Savers if the banks come under pressure'],
      score: -0.2,
    },
  },
  {
    id: 'pay',
    match: /(public (sector )?(pay|wage|salar|service)|pay cut|pay freeze|croke park|pension levy|civil serv|teachers.? pay|nurses.? pay)/,
    up: {
      precedents: [
        { country: 'Ireland', year: '2000-2008', what_happened: 'Public pay grew faster than private pay under successive national pay deals. By 2008 the pay bill was a major reason the state could not cut spending quickly when tax receipts fell.' },
      ],
      effects: [e('inflation', 0.1, 1, 0.3, 2), e('deficit', 0.3, 0, 0.5, 1.5), e('gdp_growth', 0.05, 0, -1, 2)],
      group_approval: [g('public_sector', 6), g('business', -2)],
      confidence: 'medium',
      review: 'A pay rise helps recruitment and morale in a sector where the unions are strong, and it spends quickly into local shops. It also raises a bill that is hard to reverse later. In a year when tax receipts are falling, the deficit effect is the main thing to weigh.',
      winners: ['Public sector workers', 'Local shops'],
      losers: ['Taxpayers', 'Private employers competing for staff'],
      score: -0.1,
    },
    down: {
      precedents: [
        { country: 'Ireland', year: '2009-2010', what_happened: 'A public service pension levy averaging 7.5% was introduced in March 2009, followed by pay cuts of 5% to 15% in the 2010 budget. The 2010 Croke Park Agreement then traded no further pay cuts for changes to working practices.' },
        { country: 'Latvia', year: '2009', what_happened: 'Public wages were cut by roughly a fifth and the country went through a deep recession, with GDP down by around a fifth. The exchange rate was held and growth returned in 2011.' },
      ],
      effects: [e('deficit', -0.6, 0, 0.5, 1.4), e('gdp_growth', -0.2, 0, 0.3, 2), e('unemployment', 0.1, 1, 0.1, 2)],
      group_approval: [g('public_sector', -9), g('business', 2), g('young', -1)],
      confidence: 'medium',
      review: 'Pay is the largest line in current spending, so cuts there save real money fast. Ireland’s experience is that unions will accept cuts if they come with a promise of no more, which is what Croke Park gave. Without a deal, expect strikes and some loss of experienced staff.',
      winners: ['The exchequer', 'Private sector workers in relative terms'],
      losers: ['Public sector workers', 'Services if experienced staff leave'],
      score: 0.15,
    },
  },
  {
    id: 'welfare',
    match: /(welfare|pension|dole|jobseeker|child benefit|social protection|benefit rate|payment rate|social security)/,
    up: {
      precedents: [
        { country: 'United Kingdom', year: '1999-2010', what_happened: 'Tax credits and higher benefits for families and pensioners cut relative child and pensioner poverty by a large margin over a decade. The cost rose well above original forecasts.' },
      ],
      effects: [e('gini', -0.25, 1, 0.3, 2), e('deficit', 0.35, 0, 0.6, 1.4), e('gdp_growth', 0.08, 0, -0.5, 2)],
      group_approval: [g('pensioners', 5), g('renters', 2), g('young', 1), g('business', -2)],
      confidence: 'medium',
      review: 'Higher payments reduce poverty directly and spend quickly, since low-income households spend most of what they get. They are a permanent cost, and welfare bills tend to rise further when unemployment is rising. Check how many years of this you can fund before it lands on the deficit.',
      winners: ['Pensioners', 'Low-income families'],
      losers: ['Taxpayers', 'Future budgets'],
      score: 0.05,
    },
    down: {
      precedents: [
        { country: 'Germany', year: '2005', what_happened: 'The Hartz IV reform merged long-term unemployment benefit with social assistance at a lower level and tightened work requirements. Unemployment fell from about 11% to under 8% by 2008, though economists disagree on how much was the reform and how much was wage restraint and the cycle.' },
        { country: 'Ireland', year: '2009', what_happened: 'The December 2009 budget cut core welfare payment rates for the first time in many years, alongside cuts to child benefit, as the deficit passed 12% of GDP.' },
      ],
      effects: [e('deficit', -0.4, 0, 0.5, 1.4), e('gini', 0.3, 1, 0.3, 2), e('emigration', 0.2, 1, 0.2, 2), e('gdp_growth', -0.1, 0, 0.3, 2)],
      group_approval: [g('pensioners', -6), g('young', -3), g('renters', -3), g('public_sector', -2), g('business', 1)],
      confidence: 'medium',
      review: 'Cutting payments saves money quickly, and in a downturn welfare is the biggest line after health. It also pulls demand out of local shops and widens inequality, and it hits people with the least slack. Make any cut to pensions and disability payments separate from cuts to payments for people of working age, because voters judge them differently.',
      winners: ['The exchequer'],
      losers: ['Pensioners', 'Households on welfare', 'Local shops'],
      score: 0.0,
    },
  },
  {
    id: 'health',
    match: /(health|hospital|hse|gp visit|medical card|nurse|waiting list|doctor)/,
    up: {
      precedents: [
        { country: 'United Kingdom', year: '2000-2010', what_happened: 'NHS spending roughly doubled in real terms with national waiting-time targets. Waits fell sharply, though measured productivity fell and it took years to see results.' },
      ],
      effects: [e('gdp_growth', 0.05, 1, -0.5, 2), e('deficit', 0.25, 0, 0.6, 1.4), e('gini', -0.05, 2, 0, 2)],
      group_approval: [g('pensioners', 5), g('public_sector', 4), g('young', 1), g('business', -1)],
      confidence: 'medium',
      review: 'More money for health is popular and is partly spent on pay and staff, which takes time to hire. The UK’s experience is that money alone made waits fall only once it came with targets and reform. Without that, a large part is absorbed by pay.',
      winners: ['Patients on waiting lists', 'Health workers'],
      losers: ['The deficit'],
      score: 0.1,
    },
    down: {
      precedents: [
        { country: 'Greece', year: '2010-2012', what_happened: 'Public health spending was cut by roughly a third. Shortages of medicines and longer waits were reported, and more people paid out of pocket or went without.' },
      ],
      effects: [e('deficit', -0.25, 0, 0.5, 1.4), e('gini', 0.1, 2, 0, 2), e('gdp_growth', -0.05, 0, 0.3, 2)],
      group_approval: [g('pensioners', -7), g('public_sector', -6), g('young', -2)],
      confidence: 'medium',
      review: 'Health is the largest single call on day-to-day spending, so it is where large savings come from, and where the worst headlines come from. Cuts to staff and beds show up as waiting lists within a year. Efficiency savings are real but smaller than the first estimate in most countries.',
      winners: ['The exchequer'],
      losers: ['Patients', 'Health staff', 'Older voters'],
      score: -0.1,
    },
  },
  {
    id: 'education',
    match: /(education|school|teacher|universit|college|student|tuition|fees|grant)/,
    up: {
      precedents: [
        { country: 'Ireland', year: '1996', what_happened: 'Undergraduate tuition fees were abolished. Participation had already been rising quickly since the early 1990s, so the effect of the change itself is hard to separate from the trend.' },
      ],
      effects: [e('gdp_growth', 0.04, 4, -0.5, 2.5), e('deficit', 0.15, 0, 0.7, 1.3), e('emigration', -0.05, 2, 0, 3)],
      group_approval: [g('students', 5), g('young', 3), g('public_sector', 3)],
      confidence: 'medium',
      review: 'Education spending pays back slowly. The growth effect is real but arrives years later, and it depends on there being jobs for graduates, which is the problem in a recession. In the short run it is popular with students, parents and teachers.',
      winners: ['Students', 'Teachers', 'Employers in later years'],
      losers: ['The deficit now'],
      score: 0.1,
    },
    down: {
      precedents: [
        { country: 'Ireland', year: '2010-2012', what_happened: 'The student contribution charge was raised from €1,500 to €2,000 in 2011 and to €2,250 in 2012, in place of reintroducing tuition fees. Participation stayed high through the recession.' },
      ],
      effects: [e('deficit', -0.12, 0, 0.6, 1.4), e('gdp_growth', -0.03, 3, 0, 2.5), e('emigration', 0.1, 1, 0.2, 2)],
      group_approval: [g('students', -7), g('young', -3), g('public_sector', -4)],
      confidence: 'medium',
      review: 'Cuts here save little in the first year and cost most in the long run. Raising the student charge shifts cost to families and fell hardest on students in Ireland during the recession. Larger class sizes or fewer teachers show up quickly in the polls of parents.',
      winners: ['The exchequer'],
      losers: ['Students and parents', 'Teachers'],
      score: -0.05,
    },
  },
  {
    id: 'housing',
    match: /(hous|rent|homes|mortgage|landlord|planning|stamp duty|property tax|developer|affordable)/,
    up: {
      precedents: [
        { country: 'Austria', year: 'Vienna, ongoing', what_happened: 'Around half of Viennese live in municipal or limited-profit housing. Rents have stayed far below those in comparable cities, but the system rests on land and subsidy decisions taken over a century.' },
        { country: 'Ireland', year: '2006-2011', what_happened: 'Completions peaked at about 93,000 homes in 2006 and fell to roughly 10,000 by 2011. Unfinished estates and unsold houses were left behind where building ran ahead of demand.' },
      ],
      effects: [e('house_prices', -0.8, 3, 0.3, 2), e('gdp_growth', 0.1, 1, 0.2, 2), e('deficit', 0.2, 0, 0.6, 1.4), e('unemployment', -0.1, 1, 0.2, 2)],
      group_approval: [g('renters', 5), g('young', 4), g('students', 3), g('homeowners', -2), g('business', 1)],
      confidence: 'medium',
      review: 'Building more is the one lever that works on prices in the long run. It takes three to five years to show up, because planning, land and construction capacity all come first. The Irish boom shows the risk of building where demand is not, so where and how fast matter. Housing is the area where announced targets are most often missed.',
      winners: ['Renters', 'First-time buyers', 'Construction workers'],
      losers: ['Existing owners if prices ease', 'The deficit now'],
      score: 0.2,
    },
    down: {
      precedents: [
        { country: 'Germany', year: 'Berlin, 2020-2021', what_happened: 'A five-year rent cap lowered rents for tenants in existing flats, but new lettings fell sharply. It was struck down by the constitutional court in April 2021.' },
        { country: 'Ireland', year: '2009-2011', what_happened: 'Residential construction fell by around 80% from its peak as lending dried up. The loss of building jobs was one of the largest sources of the rise in unemployment.' },
      ],
      effects: [e('house_prices', 1, 2, 0.3, 2), e('unemployment', 0.15, 1, 0.2, 2), e('deficit', -0.1, 0, 0.5, 1.4)],
      group_approval: [g('renters', -5), g('young', -4), g('students', -3), g('homeowners', 1)],
      confidence: 'medium',
      review: 'Holding back on building or tightening supply pushes prices and rents up with a lag, and the people who pay are renters and young buyers. If the plan is a rent cap or freeze, the evidence says it helps sitting tenants and reduces the number of homes to let. Read the long run before the headline.',
      winners: ['Existing owners'],
      losers: ['Renters', 'First-time buyers', 'Construction workers'],
      score: -0.15,
    },
  },
  {
    id: 'corp',
    match: /(corporat|12\.5|business tax|company tax|capital gains|cgt|multinational)/,
    up: {
      precedents: [
        { country: 'Ireland', year: '1999-2003', what_happened: 'The headline rate was brought down in stages to 12.5%. Foreign direct investment inflows rose strongly in the same years, though the dot-com boom, EU membership and the English-speaking workforce were also at work.' },
        { country: 'Germany', year: '2008', what_happened: 'Germany cut the combined corporate tax rate from about 39% to 30% and broadened the base. Revenue held up, and the reform was credited with limiting profit shifting abroad.' },
      ],
      effects: [e('gdp_growth', -0.2, 1, 0.3, 2), e('deficit', -0.15, 0, 0.5, 1.5), e('unemployment', 0.1, 1, 0.1, 2.5)],
      group_approval: [g('business', -7), g('homeowners', -1), g('public_sector', 1)],
      confidence: 'low',
      review: 'A higher company tax rate raises money only if firms do not move profits or investment. For a small open economy that hosts multinationals, the headline rate is part of why they are there, and survey evidence on how much is mixed. The revenue risk is larger than the revenue gain in countries like Ireland. Ratings agencies and investors will read it as a signal.',
      winners: ['The exchequer, if firms stay'],
      losers: ['Business', 'Workers at footloose firms'],
      score: -0.2,
    },
    down: {
      precedents: [
        { country: 'Ireland', year: '1999-2003', what_happened: 'The headline rate was brought down in stages to 12.5%. Foreign direct investment inflows rose strongly in the same years, though the dot-com boom, EU membership and the English-speaking workforce were also at work.' },
        { country: 'Germany', year: '2008', what_happened: 'Germany cut the combined corporate tax rate from about 39% to 30% and broadened the base. Revenue held up, and the reform was credited with limiting profit shifting abroad.' },
      ],
      effects: [e('gdp_growth', 0.2, 1, 0.2, 1.8), e('deficit', 0.2, 0, 0.5, 1.5), e('unemployment', -0.1, 2, 0.2, 2.5)],
      group_approval: [g('business', 6), g('public_sector', -1), g('young', -1)],
      confidence: 'low',
      review: 'A lower rate costs money straight away and brings in more investment only over several years, if it does at all. Cutting from an already low rate helps least. Ireland’s case is often cited, but it combined the rate with other advantages most countries do not have.',
      winners: ['Business', 'Workers at new firms later'],
      losers: ['The exchequer now'],
      score: 0.0,
    },
  },
  {
    id: 'income',
    match: /(income tax|top rate|higher rate|income levy|usc|universal social|paye|tax credit|tax band|wealth tax|property tax)/,
    up: {
      precedents: [
        { country: 'Ireland', year: '2009-2011', what_happened: 'An income levy was introduced in 2009 and replaced by the universal social charge in 2011, with the tax base widened to take in people who had paid no income tax. Together they brought in roughly two to four billion euro a year.' },
        { country: 'United Kingdom', year: '2010-2013', what_happened: 'A 50% top rate was introduced in 2010 and cut to 45% in 2013. The tax authority later estimated it raised far less than forecast, as some income was moved or delayed.' },
      ],
      effects: [e('deficit', -0.4, 0, 0.4, 1.3), e('gdp_growth', -0.15, 1, 0.3, 2), e('emigration', 0.1, 1, 0.2, 2.5), e('gini', -0.2, 0, 0.5, 1.5)],
      group_approval: [g('business', -5), g('homeowners', -3), g('public_sector', -2), g('young', -1), g('renters', 1)],
      confidence: 'medium',
      review: 'Raising income tax brings in money immediately, and a wide-based rise brings in more than a narrow one. Higher rates on top earners raise less than headline sums suggest because some income is shifted or delayed. Expect a modest drag on spending and growth, with the larger political cost with middle earners.',
      winners: ['The exchequer', 'Lower earners if protected'],
      losers: ['Higher earners', 'Middle-income households'],
      score: 0.05,
    },
    down: {
      precedents: [
        { country: 'Slovakia', year: '2004', what_happened: 'A single 19% rate on income, profits and VAT replaced a graduated system. Revenue held up thanks partly to better compliance and strong growth, and the flat tax was replaced by a progressive one from 2013.' },
        { country: 'United States', year: '2001-2003', what_happened: 'Large income tax cuts added roughly one to two per cent of GDP a year to the federal deficit and gave a modest, short boost to growth; revenue did not recover enough to pay for them.' },
      ],
      effects: [e('deficit', 0.4, 0, 0.5, 1.4), e('gdp_growth', 0.15, 1, 0.1, 2), e('gini', 0.15, 0, 0.5, 1.5), e('emigration', -0.05, 2, 0, 3)],
      group_approval: [g('business', 4), g('homeowners', 4), g('public_sector', 1), g('young', 2), g('renters', -1)],
      confidence: 'medium',
      review: 'A tax cut leaves people with more money and pays for itself only in part. Evidence on how much comes back is mixed and depends on the starting rate: cuts from high rates return more than cuts from low ones. With a deficit above 10% of GDP, the arithmetic is the main constraint.',
      winners: ['Taxpayers', 'Higher earners most'],
      losers: ['The exchequer', 'Public services over time'],
      score: -0.1,
    },
  },
  {
    id: 'vat',
    match: /(vat|sales tax|excise|duty on|vrt|fuel tax|consumption tax)/,
    up: {
      precedents: [
        { country: 'United Kingdom', year: '2011', what_happened: 'VAT rose from 17.5% to 20% in January 2011. Inflation ran up to about a point higher for a year and shop spending was soft for several months.' },
        { country: 'Germany', year: '2007', what_happened: 'VAT rose from 16% to 19% in January 2007. Households brought purchases forward into 2006, then spending dipped briefly, and growth continued strongly.' },
      ],
      effects: [e('deficit', -0.35, 0, 0.5, 1.3), e('inflation', 0.4, 0, 0.5, 1.4), e('gdp_growth', -0.15, 0, 0.3, 2), e('gini', 0.1, 0, 0.3, 2)],
      group_approval: [g('pensioners', -4), g('renters', -3), g('young', -2), g('business', -2), g('homeowners', -1)],
      confidence: 'high',
      review: 'A VAT rise is the most predictable tax rise: it raises money quickly with little room to avoid it. The costs are a short burst of inflation and weaker retail sales, and it falls harder on lower incomes who spend most of what they earn. It is easier to collect than to explain.',
      winners: ['The exchequer'],
      losers: ['Low-income households', 'Retailers'],
      score: 0.1,
    },
    down: {
      precedents: [
        { country: 'United Kingdom', year: '2008-2009', what_happened: 'VAT was cut from 17.5% to 15% for thirteen months from December 2008. Studies found shops passed on only part of the cut, and the boost to spending was small.' },
      ],
      effects: [e('deficit', 0.35, 0, 0.6, 1.3), e('inflation', -0.3, 0, 0.4, 1.5), e('gdp_growth', 0.1, 0, 0.2, 1.8)],
      group_approval: [g('pensioners', 3), g('renters', 3), g('young', 2), g('business', 2)],
      confidence: 'medium',
      review: 'A VAT cut is quick, visible and costly. The UK’s temporary cut passed through to prices only partly and gave a small lift to spending for the money lost. It is a poor way to boost growth and a good way to make a deficit larger.',
      winners: ['Households', 'Retailers'],
      losers: ['The exchequer'],
      score: -0.1,
    },
  },
  {
    id: 'infra',
    match: /(infrastructure|metro|road|rail|broadband|capital programme|public works|motorway|airport|grid|water)/,
    up: {
      precedents: [
        { country: 'Spain', year: '2009', what_happened: 'A €8bn local public works plan was launched to create jobs. It was credited with a couple of hundred thousand short-term jobs, but unemployment kept rising and some projects were not useful afterwards.' },
        { country: 'Ireland', year: '2006', what_happened: 'The Dublin Port Tunnel opened after a long build, at a cost well above its original estimate. Large Irish projects have repeatedly run late and over budget.' },
      ],
      effects: [e('gdp_growth', 0.2, 1, 0.2, 1.8), e('unemployment', -0.15, 1, 0.2, 2), e('deficit', 0.3, 0, 0.7, 1.4), e('gdp_growth', 0.05, 4, 0, 3)],
      group_approval: [g('business', 3), g('farmers', 3), g('public_sector', 1), g('young', 1)],
      confidence: 'medium',
      review: 'Public works can create jobs during a downturn and leave something useful behind. It depends on speed and choice. Projects that start in year three miss the recession they were meant to cushion, and large schemes tend to run over. Delivery risk is high, so expect to hear about delays.',
      winners: ['Construction workers', 'Regions that get the project'],
      losers: ['The deficit', 'Taxpayers if costs overrun'],
      score: 0.1,
    },
    down: {
      precedents: [
        { country: 'United Kingdom', year: '2010-2012', what_happened: 'Planned public investment was cut by roughly half as a share of GDP over four years. Construction output fell, and infrastructure spending only began to recover after 2013.' },
      ],
      effects: [e('gdp_growth', -0.2, 0, 0.3, 2), e('unemployment', 0.15, 1, 0.2, 2), e('deficit', -0.25, 0, 0.6, 1.4)],
      group_approval: [g('business', -3), g('farmers', -3), g('public_sector', -1)],
      confidence: 'medium',
      review: 'Capital spending is the easiest budget line to cut because nothing stops immediately. It also costs jobs now, and defers projects that are dearer to restart. It saves money in the short run and costs more in later years.',
      winners: ['The exchequer now'],
      losers: ['Construction workers', 'Regions waiting for projects'],
      score: -0.05,
    },
  },
  {
    id: 'climate',
    match: /(climate|carbon|emission|energy|wind|renewable|solar|insulat|retrofit|fossil|peat|green)/,
    up: {
      precedents: [
        { country: 'Sweden', year: '1991', what_happened: 'A carbon tax was introduced and raised over time. Emissions fell while the economy grew, though other policies and a switch to biomass in district heating did much of the work.' },
        { country: 'Ireland', year: '2010', what_happened: 'A carbon tax of €15 a tonne was introduced on fuels. Fuel use fell modestly alongside the recession, and rises were politically easier because the revenue went to closing the deficit.' },
      ],
      effects: [e('inflation', 0.1, 0, 0.3, 2), e('gdp_growth', -0.05, 1, 0.2, 2.5), e('deficit', -0.1, 0, 0.5, 1.5), e('gdp_growth', 0.05, 4, -0.5, 2.5)],
      group_approval: [g('farmers', -4), g('renters', -1), g('young', 3), g('students', 3), g('business', -1)],
      confidence: 'medium',
      review: 'Pricing carbon works, slowly, and the cost is visible at the pump and the boiler while the benefit is spread. Farmers and rural households pay most and have the fewest alternatives. Pairing it with rebates or insulation grants softens the politics at some cost.',
      winners: ['Young voters', 'Future emissions targets'],
      losers: ['Farmers', 'Rural households', 'Heavy energy users'],
      score: 0.1,
    },
    down: {
      precedents: [
        { country: 'Australia', year: '2014', what_happened: 'A carbon price introduced in 2012 was repealed in 2014. Electricity prices fell somewhat and emissions from power stations, which had been falling, began to rise.' },
      ],
      effects: [e('inflation', -0.05, 0, 0.3, 2), e('deficit', 0.1, 0, 0.5, 1.5), e('gdp_growth', 0.03, 0, -0.5, 2.5)],
      group_approval: [g('farmers', 4), g('business', 2), g('young', -4), g('students', -4)],
      confidence: 'low',
      review: 'Dropping or delaying climate measures cuts costs now and pushes the bill to later years, with emissions targets harder to reach. It is popular with those who pay most today, and unpopular with young voters. The evidence on cost savings is thin because costs depend on the world fuel price.',
      winners: ['Farmers', 'Motorists', 'Heavy energy users'],
      losers: ['Young voters', 'Emissions targets'],
      score: -0.1,
    },
  },
  {
    id: 'defence',
    match: /(defence|army|military|garda|police|security|navy)/,
    up: {
      precedents: [
        { country: 'Poland', year: '2010s', what_happened: 'Poland raised defence spending towards 2% of GDP and later higher, with equipment purchases timed years ahead. The largest contracts took several years to deliver.' },
      ],
      effects: [e('deficit', 0.2, 0, 0.7, 1.4), e('gdp_growth', 0.03, 1, -0.5, 2.5)],
      group_approval: [g('business', 1), g('public_sector', 1)],
      confidence: 'low',
      review: 'More defence spending has a small effect on growth and a lasting cost. For a neutral or small state the case rests on policing the sea and air approaches and on peacekeeping, not on a threat that the public can see. Procurement delays are common.',
      winners: ['Armed forces', 'Defence suppliers'],
      losers: ['The deficit'],
      score: 0.0,
    },
    down: {
      precedents: [
        { country: 'United Kingdom', year: '2010', what_happened: 'The Strategic Defence and Security Review cut defence spending by about 8% in real terms over four years, retiring ships and aircraft early. Several capabilities had to be rebuilt or borrowed from allies.' },
      ],
      effects: [e('deficit', -0.15, 0, 0.6, 1.4), e('unemployment', 0.03, 1, 0, 3)],
      group_approval: [g('public_sector', -2), g('business', -1)],
      confidence: 'medium',
      review: 'A small saving for a small political cost, since defence has few voters behind it. The savings are real if they come from fewer posts and slower purchases. Cuts to equipment can be costly to reverse.',
      winners: ['The exchequer'],
      losers: ['Armed forces'],
      score: 0.05,
    },
  },
  {
    id: 'jobs',
    match: /(stimulus|jobs|unemploy|training|activation|apprentic|short.time|kurzarbeit|wage subsid|work scheme|redundan|labour market)/,
    up: {
      precedents: [
        { country: 'Germany', year: '2009', what_happened: 'A short-time work scheme paid part of the wages of staff on reduced hours. At its peak about 1.5 million people were covered, and unemployment barely rose even though GDP fell by about 5%.' },
        { country: 'United States', year: '2009', what_happened: 'A $787bn recovery act mixed tax cuts, state aid and public works. Most estimates put its effect at several hundred thousand to a few million jobs saved or created, with wide disagreement.' },
      ],
      effects: [e('unemployment', -0.4, 0, 0.3, 1.8), e('gdp_growth', 0.2, 0, 0.2, 1.8), e('deficit', 0.4, 0, 0.7, 1.4)],
      group_approval: [g('young', 4), g('public_sector', 2), g('business', 2), g('students', 2)],
      confidence: 'medium',
      review: 'Wage subsidies and training keep people attached to work through a downturn, which is easier than getting them back later. Germany’s scheme worked because firms were expected to recover quickly. If the downturn is longer, it can end up propping up jobs that will not come back.',
      winners: ['Workers at risk of redundancy', 'Young jobseekers'],
      losers: ['The deficit now'],
      score: 0.15,
    },
    down: {
      precedents: [
        { country: 'Spain', year: '2010-2013', what_happened: 'After stimulus ended and spending was cut, unemployment rose from about 20% to over 26%, with youth unemployment above 50%.' },
      ],
      effects: [e('unemployment', 0.3, 0, 0.3, 1.8), e('gdp_growth', -0.15, 0, 0.3, 1.8), e('deficit', -0.2, 0, 0.5, 1.4)],
      group_approval: [g('young', -4), g('public_sector', -2), g('students', -3)],
      confidence: 'medium',
      review: 'Withdrawing employment support saves money in the budget and costs it back in welfare and lost tax if unemployment rises. Long spells out of work leave scars, especially for the young, and emigration is the usual response.',
      winners: ['The exchequer short term'],
      losers: ['Young jobseekers', 'Regions with closures'],
      score: -0.1,
    },
  },
  {
    id: 'migration',
    match: /(immigra|asylum|migrant|visa|work permit|refugee|border)/,
    up: {
      precedents: [
        { country: 'Ireland', year: '2004', what_happened: 'Ireland, with the UK and Sweden, opened its labour market to the ten new EU members on accession. Well over 100,000 people arrived over the next few years, mostly to work, and many left again after 2008.' },
      ],
      effects: [e('emigration', -0.5, 0, 0.3, 2), e('gdp_growth', 0.1, 1, 0.1, 2.5), e('unemployment', 0.05, 0, -1, 3)],
      group_approval: [g('business', 3), g('young', 1), g('renters', -2)],
      confidence: 'medium',
      review: 'Opening the door to workers has helped growth and filled skill shortages where there were jobs, and it pushes up demand for housing. In a downturn the arrivals fall by themselves, as Ireland saw after 2008. The politics are driven more by housing and services than by the economics.',
      winners: ['Employers', 'The tax base over time'],
      losers: ['Renters in the short run', 'Services in high-arrival areas'],
      score: 0.0,
    },
    down: {
      precedents: [
        { country: 'United Kingdom', year: '2010-2015', what_happened: 'A target to cut net migration to tens of thousands was set in 2010 and missed every year. Student and work visa rules were tightened, with higher fees and some shortages in sectors like social care.' },
      ],
      effects: [e('emigration', 0.3, 0, 0.3, 2), e('gdp_growth', -0.05, 1, 0.2, 2.5)],
      group_approval: [g('business', -2), g('young', -1), g('pensioners', 1)],
      confidence: 'low',
      review: 'Tighter rules reduce arrivals at some cost to sectors that depend on foreign workers. A numerical target is hard to deliver because most of the flows (returning citizens, EU nationals) are not under the government’s control. The evidence on wages and jobs for existing workers is small in either direction.',
      winners: ['Voters who want lower numbers'],
      losers: ['Employers', 'Universities'],
      score: -0.05,
    },
  },
];

export const GENERIC: { up: Template; down: Template } = {
  up: {
    precedents: [],
    effects: [e('gdp_growth', 0.05, 1, -1, 3), e('deficit', 0.1, 0, 0.5, 1.5)],
    group_approval: [g('public_sector', 1)],
    confidence: 'low',
    review: 'The council could not match this to a close precedent. The effect is likely small, the cost is uncertain, and the details will decide how it works. Treat the estimate as a rough guess, not a forecast.',
    winners: ['Whoever it is aimed at'],
    losers: ['Whoever pays for it'],
    score: 0.0,
  },
  down: {
    precedents: [],
    effects: [e('deficit', -0.08, 0, 0.5, 1.5), e('gdp_growth', -0.03, 1, 0.5, 3)],
    group_approval: [g('public_sector', -1)],
    confidence: 'low',
    review: 'The council could not match this to a close precedent. The saving is likely small, and the cost will fall on whoever uses the service or pays the charge. Treat the estimate as a rough guess, not a forecast.',
    winners: ['The exchequer'],
    losers: ['Whoever relied on it'],
    score: 0.0,
  },
};
