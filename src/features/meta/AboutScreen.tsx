import { Button, Panel } from '../../ui/kit';
import { closePage } from './shell';

/** Plain account of how the game works and where it can be wrong. */
export function AboutScreen() {
  return (
    <div className="page mt-page">
      <div className="page-head">
        <div>
          <div className="eyebrow">About</div>
          <h1>How Mandate works, and where it can be wrong</h1>
          <p className="sub">Mandate is a game about finding out whether your ideas for running a country would work. It tries to be honest about how little anyone can know in advance.</p>
        </div>
        <Button variant="secondary" icon="back" onClick={closePage}>
          Back
        </Button>
      </div>

      <div className="mt-prose">
        <Panel eyebrow="The engine" title="A deterministic model, plus estimates with ranges">
          <p>
            Each year has two parts. The first is a seeded macro model written as plain code: growth, unemployment, inflation, debt, the deficit, house prices, emigration and inequality respond to your tax rates, your spending, the economic cycle and shocks. With the same seed and the same decisions it gives the same numbers every time, so you can replay a year and change one thing.
          </p>
          <p>
            The second part is judgement. When you write a policy in your own words, the AI works out what you mean, finds real historical cases and proposes effects on the indicators. Every effect comes with a range, a lag in years and a confidence rating. Ranges are wide where the evidence is mixed. The model then draws one value from inside each range using the seed, so the same year can come out better or worse than the central guess. That is deliberate: real policies have uncertain results.
          </p>
          <p>
            Effects do not all land at once. A pension change may bite in year three, a housing programme in year five. Those delayed effects are queued and arrive in the year they are due, and the Why? breakdown names the year they were decided.
          </p>
        </Panel>

        <Panel eyebrow="Evidence" title="How precedents are used and checked">
          <p>
            The AI is asked for two or three real cases for each decision: a country, a year and what happened, in a sentence or two. It is told to prefer close analogues, to say how a case differs from yours, and to leave a precedent out if it is not confident the case is real and correctly described. It is not allowed to invent statistics or studies.
          </p>
          <p>
            Precedents are not verified against a database. They are written by a language model, which can still get details wrong. Treat them as pointers to look up, not as citations. When the evidence is thin the review says so and the confidence rating drops to low.
          </p>
        </Panel>

        <Panel eyebrow="Explanations" title="How the Why? breakdown is computed">
          <p>
            Click an indicator or the approval figure on the results screen and you see what moved it. For the economy, the model re-runs the year twice with the same random seed: once with no budget change and no decision or event effects, which gives the underlying trend, and once with your budget but still no effects, which gives the budget’s contribution. Each decision, event and delayed effect from an earlier year is then listed at the size it actually entered the model, with the year it was decided. Whatever is left is the chain reaction between indicators, such as slower growth pushing up unemployment, shown as knock-on effects. Contributions are listed largest first and add up to the change you saw.
          </p>
          <p>
            For approval, each decision’s effect on each voter group is averaged by the group’s weight, and the economy’s pull is shown separately. The pieces are rough: the knock-on and drift lines are what is left after the named causes, so they absorb anything the model cannot attribute. The year’s random variation sits inside the totals.
          </p>
        </Panel>

        <Panel eyebrow="Fairness" title="Political neutrality">
          <ul>
            <li>Policies are judged by likely outcomes and historical evidence, not by whether they are left or right. The same scrutiny applies to every side.</li>
            <li>Opponents, critics and debate rivals are written to be equally sharp whatever your politics.</li>
            <li>Every politician, journalist, adviser, citizen and foreign leader is fictional, even in real countries. Real countries, years and policies appear only as precedents.</li>
            <li>Parties use real names where a real country is played, but their leaders and members are invented. Nothing a character says is a quote from a real person.</li>
          </ul>
        </Panel>

        <Panel eyebrow="Limits" title="What this cannot tell you">
          <ul>
            <li>It is a simplified model of eight indicators and eight voter groups. Real economies have far more moving parts, and events outside the model (wars, pandemics, a change in a trading partner’s policy) can swamp a decision.</li>
            <li>Starting values for real countries are approximate, taken from public statistics, and rounded. The historical scenarios compare your results with what actually happened, but history only ran once, so a better score than the real government does not prove you would have done better.</li>
            <li>The AI’s numbers are estimates. A different run can give a different review. Difficulty changes how strict reviewers are, how often shocks hit and how patient voters are.</li>
            <li>Elections are modelled from vote shares by region and the electoral system. Local candidates, scandals and tactical voting are only roughly represented.</li>
            <li>A good score here is not evidence that a policy would work in a real country.</li>
          </ul>
        </Panel>

        <Panel eyebrow="Your data" title="Privacy and demo mode">
          <p>
            Your game is saved in this browser only. The AI key lives on the server and is never sent to your browser. In demo mode no requests are made at all: every AI answer comes from pre-written text for Ireland, 2008 to 2012, and other countries use the offline text. Settings shows how many AI calls this session used, how many failed and how many fell back to offline text.
          </p>
        </Panel>
      </div>
    </div>
  );
}
