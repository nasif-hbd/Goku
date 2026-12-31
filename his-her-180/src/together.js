// The page on which the two see each other's progress: their coloured days, and what they drink today. It's shared from
// the start, and either of them can stop that. Nothing else about a person ever gets
// here, but where somebody is in their cycle if they turned that on themselves.

import { DAYS, dateOf, days, today } from './calendar.js';
import { cycleFacts, cycleFor } from './cycle.js';
import { litres, runOf, runText } from './daily-parts.js';
import { nameOf } from './document.js';
import { drawers } from './drawers.js';
import { togetherSwitch } from './forms.js';
import { html } from './html.js';
import { PLAN } from './plan.js';
import { coloured } from './records.js';

const BOTH = ['his', 'her'];

/** How somebody is doing: { shares, done, water, goal, cycle }. There is no water if it can't be read. */
async function progressOf(env, who, day) {
  const [done, [mine, plan]] = await Promise.all([coloured(env, who), drawers(env, who, [`day-${day}`, 'plan'])]);
  const { together, goal, cycle } = { ...PLAN, ...plan.value };
  return {
    shares: together && !plan.locked, // nobody can tell what they chose if it can't be read
    done,
    goal,
    cycle: cycle ? await cycleFor(env, who, day) : null,
    water: mine.locked ? null : (mine.value?.water ?? []).reduce((sum, { ml }) => sum + ml, 0),
  };
}

const facts = ({ done, water, goal, cycle }, day, whose) => html`<ul class="facts">
<li><b>${done.size}</b> ${days(done.size)} coloured in</li>
${runOf(done, day) > 1 && html`<li>${runText(runOf(done, day))}</li>
`}${day >= 1 && day <= DAYS && html`<li>Today is ${done.has(day) ? 'coloured in' : 'still open'}</li>
${water !== null && html`<li>${litres(water)} of ${litres(goal)} litres today</li>
`}`}${cycle && cycleFacts(cycle, whose)}</ul>`;

export async function togetherPage(look, context) {
  const { env, now, me } = context;
  const day = today(now);
  const all = Object.fromEntries(await Promise.all(BOTH.map(async (who) => [who, await progressOf(env, who, day)])));
  const isShown = (who) => who === me.who || all[who].shares;
  const picture = look.pictures(Object.fromEntries(BOTH.map((who) => [who, isShown(who) ? all[who].done : null])), day);
  const one = (who) => html`<div class="one ${who}">${isShown(who) ? html`<h3>${nameOf(who)}</h3>${picture[who]}
${facts(all[who], day, who === me.who ? 'your' : who)}${!all[who].shares && html`
<p class="small">Only you see this.</p>`}` : html`<p>${nameOf(who)} isn’t sharing at the moment.</p>`}</div>`;
  const same = [...all.his.done].filter((other) => all.her.done.has(other)).length;
  return look.roomPage(context, {
    title: 'Together',
    line: day >= 1 && day <= DAYS ? html`Day ${day}, ${dateOf(day).long}` : 'You two',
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
