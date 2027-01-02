// The page on which the two see each other's progress: their coloured days, and what they drink today. It's shared from
// the start, and either of them can stop that. Nothing else about a person ever gets
// here, but where somebody is in their cycle if they turned that on themselves.

import { days, today } from './calendar.js';
import { dateLine } from './course.js';
import { cycleFacts, cycleFor } from './cycle.js';
import { litres, runOf, runText } from './daily-parts.js';
import { nameOf } from './document.js';
import { drawers } from './drawers.js';
import { togetherSwitch } from './forms.js';
import { html } from './html.js';
import { PLAN } from './plan.js';
import { bothOf } from './records.js';

const BOTH = ['his', 'her'];

/** How somebody is doing: { shares, done, course, water, goal, cycle }. There is no water if it can't be read. */
async function progressOf(env, now, who, { done, course }) {
  const [mine, plan] = await drawers(env, who, [`day-${course.current ?? 0}`, 'plan']);
  const { together, goal, cycle } = { ...PLAN, ...plan.value };
  return {
    shares: together && !plan.locked, // nobody can tell what they chose if it can't be read
    done,
    course,
    goal,
    cycle: cycle ? await cycleFor(env, who, today(now)) : null,
    water: mine.locked ? null : (mine.value?.water ?? []).reduce((sum, { ml }) => sum + ml, 0),
  };
}

const facts = ({ done, course: { current, reached, paused, dateOf: dated }, water, goal, cycle }, whose) => html`<ul class="facts">
<li><b>${done.size}</b> ${days(done.size)} coloured in</li>
${runOf(done, reached) > 1 && html`<li>${runText(runOf(done, reached))}</li>
`}${reached < 1 && !paused && html`<li>Day 1 is ${dated(1).long}</li>
`}${paused && html`<li>Paused before Day ${paused.next}</li>
`}${current !== null && html`<li>Day ${current} is ${done.has(current) ? 'coloured in' : 'still open'}</li>
${water !== null && html`<li>${litres(water)} of ${litres(goal)} litres today</li>
`}`}${cycle && cycleFacts(cycle, whose)}</ul>`;

export async function togetherPage(look, context) {
  const { env, now, me } = context;
  const both = await bothOf(env, now);
  const all = Object.fromEntries(await Promise.all(BOTH.map(async (who) => [who, await progressOf(env, now, who, both[who])])));
  const isShown = (who) => who === me.who || all[who].shares;
  const picture = look.pictures(Object.fromEntries(BOTH.map((who) => [who, isShown(who) ? all[who] : null])));
  const one = (who) => html`<div class="each ${who}">${isShown(who) ? html`<h3>${nameOf(who)}</h3>${picture[who]}
${facts(all[who], who === me.who ? 'your' : who)}${!all[who].shares && html`
<p class="small">Only you see this.</p>`}` : html`<p>${nameOf(who)} isn’t sharing at the moment.</p>`}</div>`;
  const same = [...all.his.done].filter((other) => all.her.done.has(other)).length;
  return look.roomPage(context, {
    title: 'Together',
    line: dateLine(context.course, 'You two'),
    at: '/together',
    look: 'together',
    figure: picture.figure,
    sections: [
      { kicker: 'So far', title: 'Both of you', body: html`<div class="pair">${picture.both}${BOTH.map(one)}</div>${BOTH.every(isShown) && same > 0 && html`
<p class="same">You both coloured in <b>${same}</b> of the same days.</p>`}` },
      { kicker: 'Up to you', title: 'Sharing', body: togetherSwitch(me.who, all[me.who].shares) },
    ],
  });
}
