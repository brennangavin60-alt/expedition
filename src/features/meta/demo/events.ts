/** Pre-written events for demo mode: Ireland, 2008 to 2012. Titles read as newspaper headlines. */

export interface DemoEvent {
  title: string;
  description: string;
  choices: [string, string][];
}

/** One event per kind, written for Ireland in the crisis years. Used when no dated script matches. */
export const BY_KIND: Record<string, DemoEvent> = {
  recession: {
    title: 'Output falls for a third straight quarter',
    description: 'The Central Statistics Office confirms the economy is shrinking faster than the Department of Finance forecast. Retail sales are down and the live register has passed 300,000. Every month the budget forecast is revised down.',
    choices: [
      ['Public works to hold up jobs', 'Brings forward school and road projects. Costs money now, helps construction workers.'],
      ['Stick to the plan', 'Keeps borrowing down and relies on exports to pull the economy up.'],
      ['Wage support for firms', 'Pays part of wages for staff on shorter hours. Keeps people in work, if the downturn is short.'],
    ],
  },
  bond_market_panic: {
    title: 'Ireland pays more than Germany to borrow',
    description: 'The gap between Irish and German ten-year bond yields has widened sharply after a weak debt auction. Ratings agencies have signalled a downgrade. The National Treasury Management Agency says it can fund the state for months but not indefinitely.',
    choices: [
      ['Announce a multi-year plan', 'Sets out cuts and tax rises up front. Calms markets, hard to sell to backbenchers.'],
      ['Seek a credit line from Europe', 'Talks with the ECB and the European Commission, with conditions on the budget.'],
      ['Say the fundamentals are sound', 'Holds the line in public and hopes the next auction goes better.'],
    ],
  },
  energy_shock: {
    title: 'Home heating oil prices jump 30% in a month',
    description: 'Oil importers say supply from the Gulf has tightened. Rural households that rely on oil are facing winter bills well above last year’s. Farmers’ organisations are asking for relief on fuel.',
    choices: [
      ['Fuel allowance top-up', 'A one-off payment for low-income households. Targets the worst cases, leaves the rest.'],
      ['Cut excise duty on fuel', 'Helps everyone at the pump. Expensive, and it blunts the push to use less.'],
      ['Insulation grants', 'Cuts bills for good, but pays out slowly and costs the exchequer upfront.'],
    ],
  },
  pandemic: {
    title: 'Hospitals fill as new flu strain spreads',
    description: 'The HSE says emergency departments are running at over capacity. Schools in three counties have closed for a week and the Health Protection Surveillance Centre expects cases to double before they peak.',
    choices: [
      ['Mass vaccination programme', 'Buys vaccine early at high cost. Protects hospitals if supply arrives in time.'],
      ['Targeted advice and closures', 'Closes schools and big events where cases are highest. Cheap, patchy.'],
      ['Leave it to the HSE', 'Keeps national measures light. Risks hospitals being overwhelmed in January.'],
    ],
  },
  flood: {
    title: 'Rivers burst their banks across the midlands',
    description: 'More than 700 homes and 200 businesses are flooded after a week of heavy rain. Insurers say many will not be covered for a repeat, and county councils want money for flood defences they have been asking for since 2002.',
    choices: [
      ['Emergency grants', 'Pays flooded households and firms directly. Quick, and sets a precedent for next time.'],
      ['Multi-year flood defences', 'Builds walls and storage where flooding repeats. Slow, with the benefits years away.'],
      ['State-backed insurance', 'Offers a reinsurance pool so cover returns. Moves risk onto the exchequer.'],
    ],
  },
  major_strike: {
    title: 'Public service unions threaten a national strike',
    description: 'Unions representing nurses, teachers and civil servants have voted to strike if pay is cut again. The Irish Congress of Trade Unions says members will not accept a second round of cuts without a deal on jobs.',
    choices: [
      ['Offer a pay and reform deal', 'No further pay cuts in return for changes to working practices and job moves.'],
      ['Impose the cuts', 'Legislates the cuts. Saves the money, and risks a long dispute.'],
      ['Go to talks, offer nothing', 'Buys a few weeks. Unions will read it as stalling.'],
    ],
  },
  corruption_scandal: {
    title: 'Minister’s planning intervention under scrutiny',
    description: 'A tribunal document shows a junior minister wrote to a county council on behalf of a developer who had donated to the party. The minister says nothing improper was asked. The opposition has demanded a full inquiry.',
    choices: [
      ['Ask the minister to resign', 'Costs you a colleague and shows you act. Draws a line under it.'],
      ['Refer it to the Standards Commission', 'Removes you from the decision. Keeps the story going for weeks.'],
      ['Back the minister', 'Says nothing was done wrong. Safe only if no more comes out.'],
    ],
  },
  housing_crisis: {
    title: 'Unsold estates left half-built across the country',
    description: 'A survey finds hundreds of unfinished housing developments, many with no water or lighting, and residents living beside empty shells. Developers have stopped work after banks stopped lending. Councils want powers to finish the roads.',
    choices: [
      ['Fund councils to finish estates', 'Makes the worst sites safe. Spends public money on bad developments.'],
      ['Buy units for social housing', 'Turns empty homes into social homes. Needs the right homes in the right places.'],
      ['Demolish the worst', 'Cheapest where there is no demand. Hard to explain to residents who bought in.'],
    ],
  },
  employer_leaving: {
    title: 'Electronics plant to cut 1,900 jobs in the Mid-West',
    description: 'The company is moving assembly to Poland within a year. Local suppliers say another 3,000 jobs depend on it. The county already has the highest dole queue outside Dublin.',
    choices: [
      ['Offer a retention grant', 'Costs money and may only delay the move for a year or two.'],
      ['Fund retraining on site', 'Accepts the closure and spends on getting workers into new jobs quickly.'],
      ['Court a replacement employer', 'Use IDA Ireland to bring in a new investor. Slow, with no promises.'],
    ],
  },
  tariffs: {
    title: 'Exporters warn of lay-offs as trade barriers rise',
    description: 'A major trading partner has announced new customs checks on food and chemicals. Irish exporters say deliveries will be delayed by days and costs will rise. The Irish Exporters Association wants a response before the order books close.',
    choices: [
      ['Negotiate through the EU', 'Takes the issue to the Commission. Slow, and carries more weight.'],
      ['Support affected exporters', 'Pays for new customs systems and market development. Costs money, helps quickly.'],
      ['Hold back', 'Avoids escalation. Firms will bear the cost.'],
    ],
  },
  tech_boom: {
    title: 'Software firms announce 2,500 jobs in Dublin',
    description: 'Three international software and internet firms have each announced expansions in the city. Pay is above average and rents in Dublin 2 and 4 are already rising. Regional politicians ask why none of it is outside the capital.',
    choices: [
      ['Bank the revenue', 'Puts extra corporation tax into reducing the deficit rather than spending it.'],
      ['Push investment to the regions', 'Offers incentives to locate in Cork, Limerick and Galway. Slower to deliver.'],
      ['Invest in housing and transport', 'Spends on the pressure points. Costs money now, eases the boom.'],
    ],
  },
  windfall_receipts: {
    title: 'Tax receipts beat forecast, but officials urge caution',
    description: 'Corporation tax receipts came in well above forecast this quarter. The Department of Finance says part of it is a one-off from a small number of multinationals and should not be counted on next year.',
    choices: [
      ['Reduce the deficit', 'Uses the windfall to cut borrowing. Safe, and hard to claim credit for.'],
      ['Put it in a reserve', 'Saves it for a bad year. Needs discipline when ministers have asks.'],
      ['Spend on public services', 'Pays for health and schools. Popular, and a problem if receipts fall back.'],
    ],
  },
  celebrity: {
    title: 'Broadcaster attacks cuts on prime-time radio',
    description: 'A broadcaster with a daily audience of 400,000 spent the morning reading out letters from people losing medical cards and home help hours. The clip has been shared tens of thousands of times and callers are flooding the Taoiseach’s office.',
    choices: [
      ['Invite them in', 'Offer a meeting and listen. Shows you hear it; may raise expectations.'],
      ['Answer with the figures', 'Puts out the numbers on why the cuts are unavoidable. Accurate, and cold.'],
      ['Ignore it', 'Do not dignify it. The story moves on, or does not.'],
    ],
  },
  migration_surge: {
    title: 'Asylum applications double in a year',
    description: 'The Reception and Integration Agency says its centres are full and it is paying for hotel rooms. Local councillors in two towns have objected to new centres. Advocacy groups say processing times are the problem.',
    choices: [
      ['Speed up processing', 'Hires officers and decides cases faster. Costs money, cuts the queue.'],
      ['Tighten rules', 'Narrows who can apply and speeds up returns. Popular in some areas, challenged in the courts.'],
      ['Ask for an EU solution', 'Pushes for burden-sharing. Slow, and no one can be sure of the result.'],
    ],
  },
  sovereign_downgrade: {
    title: 'Ratings agency cuts Ireland’s credit rating',
    description: 'A major agency has lowered the sovereign rating by one notch and kept the outlook negative, citing the cost of the bank rescue and the weak tax base. Investors will now demand more to lend, and some pension funds must sell.',
    choices: [
      ['Publish a consolidation plan', 'Sets out multi-year cuts and tax rises. Reassures agencies, hurts at home.'],
      ['Challenge the agency', 'Argues the assessment is too harsh. Costs credibility if the numbers do not turn.'],
      ['Accept it and wait', 'Says nothing and hopes the next review is kinder.'],
    ],
  },
};

/** Dated scripts: the story of each year as it actually felt, matched to the first suitable event kind. */
export const BY_YEAR: Record<number, { kinds: string[]; event: DemoEvent }[]> = {
  2008: [
    {
      kinds: ['bond_market_panic', 'sovereign_downgrade', 'recession'],
      event: {
        title: 'Banks lose wholesale funding as property loans sour',
        description: 'Three Irish banks cannot roll over short-term borrowing and depositors are moving money abroad. The Central Bank says one lender could fail within days. Developers owe the banks more than the state collects in a year in tax.',
        choices: [
          ['Guarantee all bank liabilities', 'Stops a run tonight. Puts the state behind debts several times the size of the economy.'],
          ['Guarantee deposits only', 'Protects savers and lets bondholders take losses. Risks a funding panic at the weaker banks.'],
          ['Let the weakest bank fail', 'Limits the state’s exposure and sets an example. If depositors panic, the others follow.'],
        ],
      },
    },
    {
      kinds: ['recession', 'employer_leaving'],
      event: {
        title: 'Construction jobs vanish as sites go quiet',
        description: 'Building sites across the country have stopped work and more than 100,000 jobs in construction are gone or going. The live register is rising by about 10,000 a month and stamp duty and capital gains receipts have collapsed.',
        choices: [
          ['Public works to employ builders', 'Brings forward school and road projects. Costs money, uses idle workers.'],
          ['Retraining for builders', 'Funds courses for people who will not go back to building. Slow to show up.'],
          ['Hold the line on spending', 'Cuts elsewhere to protect the deficit. Unemployment will rise faster.'],
        ],
      },
    },
  ],
  2009: [
    {
      kinds: ['recession', 'bond_market_panic', 'sovereign_downgrade'],
      event: {
        title: 'Tax receipts fall short again as the gap passes €15bn',
        description: 'The Exchequer returns show income tax, VAT and corporation tax all down on last year. The Department of Finance says another €4bn must be found in the next budget and the first emergency budget did not go far enough.',
        choices: [
          ['Cut spending and raise taxes together', 'Splits the adjustment between cuts and revenue. Spreads the pain; everyone is annoyed.'],
          ['Mostly cut spending', 'Protects tax rates and the 12.5% corporate rate. Hits services and public pay hardest.'],
          ['Mostly raise taxes', 'Protects services. Risks pushing people and investment abroad.'],
        ],
      },
    },
    {
      kinds: ['major_strike', 'celebrity'],
      event: {
        title: 'Public sector unions reject pay cuts as pension levy bites',
        description: 'Union leaders say the pension levy was a 7% pay cut in all but name. Hospitals and schools are bracing for work-to-rule action and the Irish Congress of Trade Unions has called a national day of protest.',
        choices: [
          ['Negotiate a pay deal', 'Agree the cuts in return for no more and changes to working practices.'],
          ['Legislate the cuts', 'Acts alone and quickly. Saves money, and costs goodwill for years.'],
          ['Delay and see', 'Waits for the unions to blink. They may not.'],
        ],
      },
    },
  ],
  2010: [
    {
      kinds: ['bond_market_panic', 'sovereign_downgrade'],
      event: {
        title: 'Bank bill doubles and the ten-year yield passes 8%',
        description: 'The cost of rescuing the failed lender is now put at more than €30bn. Investors have stopped buying Irish debt at any sensible price and the ratings agencies are due back next week.',
        choices: [
          ['Open talks on outside support', 'Gets the ECB and IMF in the room. Costs sovereignty and sets conditions on the budget.'],
          ['Announce a four-year plan', 'Sets out cuts and tax rises up front to calm markets. Hard to sell to your own backbenchers.'],
          ['Say nothing and wait', 'Avoids a fight this week. Leaves the next move to the markets.'],
        ],
      },
    },
    {
      kinds: ['housing_crisis', 'recession'],
      event: {
        title: 'Nearly 3,000 unfinished estates dot the country',
        description: 'A government survey counts close to 3,000 unfinished developments, with hundreds of thousands of empty homes. Residents in some are living next to unlit, unfinished roads. Councils say they cannot afford to finish them.',
        choices: [
          ['Fund councils to finish estates', 'Makes the worst sites safe. Spends public money on bad developments.'],
          ['Buy units for social housing', 'Turns empty homes into social homes. Needs the right homes in the right places.'],
          ['Demolish the worst', 'Cheapest where there is no demand. Hard to explain to residents who bought in.'],
        ],
      },
    },
  ],
  2011: [
    {
      kinds: ['recession', 'bond_market_panic', 'sovereign_downgrade'],
      event: {
        title: 'EU and IMF inspectors ask for more at quarterly review',
        description: 'Inspectors say the budget is on track but want a further adjustment next year and faster progress on bank deleveraging. Emigration is now close to 40,000 a year and the opposition says the programme is breaking up families.',
        choices: [
          ['Accept the targets', 'Keeps the money flowing and the programme on track. Costs more cuts.'],
          ['Ask for easier terms', 'Argues the interest rate on the loans is too high. May win a concession.'],
          ['Switch the mix towards tax', 'Raises more revenue and cuts less. Needs the inspectors to agree.'],
        ],
      },
    },
    {
      kinds: ['employer_leaving', 'major_strike', 'celebrity'],
      event: {
        title: 'Young emigrants queue at Dublin airport for Australia and Canada',
        description: 'Farewell parties for those leaving have become a fixture in rural clubs. Net emigration is back at levels not seen since the 1980s and county councils report falling school enrolments.',
        choices: [
          ['Launch a jobs and training drive', 'Spends on graduate placements and apprenticeships. Costs money, may slow the exodus.'],
          ['Make a diaspora appeal', 'Asks emigrants to come home for investment and ideas. Low cost, low effect.'],
          ['Do nothing special', 'Treats it as part of the recovery. Does little for those who stay.'],
        ],
      },
    },
  ],
  2012: [
    {
      kinds: ['housing_crisis', 'recession'],
      event: {
        title: 'Mortgage arrears climb as negative equity spreads',
        description: 'The Central Bank says more than one in ten home loans are behind on payments, and tens of thousands of households owe more than their home is worth. Banks have been slow to agree restructured payments.',
        choices: [
          ['Force banks to restructure', 'Sets targets for agreed solutions. Helps homeowners, hurts bank balance sheets.'],
          ['Introduce a personal insolvency regime', 'Gives a legal route out of unsustainable debt. Takes time to set up.'],
          ['Leave it to the banks', 'Avoids intervening in private contracts. Risks repossession headlines.'],
        ],
      },
    },
    {
      kinds: ['bond_market_panic', 'sovereign_downgrade', 'recession'],
      event: {
        title: 'Return to the bond markets tested with a small sale',
        description: 'The Treasury is testing the market with a short-dated bond sale. If investors buy it at a reasonable price, it is the first step out of the programme. If not, a second bailout looks closer.',
        choices: [
          ['Sell a small amount at a fair rate', 'Tests the market gently. Shows progress and costs little.'],
          ['Wait for better conditions', 'Avoids a bad outcome. Delays the exit date.'],
          ['Push for a big return to markets', 'Aims for a larger sale and a quicker exit. Risks a failure.'],
        ],
      },
    },
  ],
};

/** Picks the event for a kind in a year: a dated script first (each used once), then the generic one. */
export function pickEvent(year: number, kind: string, used: Set<DemoEvent>): DemoEvent | undefined {
  const scripts = BY_YEAR[year] ?? [];
  const hit = scripts.find((s) => s.kinds.includes(kind) && !used.has(s.event));
  if (hit) {
    used.add(hit.event);
    return hit.event;
  }
  return BY_KIND[kind];
}
