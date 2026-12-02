---
title: "What a 90-Second Marathon Taught Me About Simulation"
description: "Thirteen checkpoints, four numbers, and one fade formula. How compressing 26.2 miles into a browser game forced a smaller, more honest model of a marathon."
pubDate: 2026-12-02
tags: ["engineering", "simulation", "game-design"]
featured: false
draft: false
---

A marathon is 26.2 miles and, for most people, somewhere between three and five hours of continuous decisions. I recently spent a few weeks turning that into something a phone can finish in about 90 seconds.

The obvious approach is to cut the distance. Run 5K instead, or make the player tap a button while a progress bar fills. Both are cheaper, and both lose the thing that makes a marathon interesting: the race is decided by how you spend a finite resource over a long, boring stretch of time, and the bill arrives late.

So the constraint became: keep the shape, shrink the clock. Thirteen decision points, four numbers, and a rule that the wall is computed rather than scripted. This is a note on what survived that compression, and why the survivors are the parts I would keep in any simulation.

## Thirteen decisions is the whole budget

Real races contain thousands of micro-decisions. Do I take water at this station or the next one. Is that stitch a warning or a nuisance. Do I respond to the person who just said "looking strong" or conserve the breath. A game cannot reproduce that texture at human speed, so I collapsed the race into segments:

```
2, 4, 6, 8, 10, 13.1, 16, 18, 20, 22, 24, 25.2, 26.2
```

Thirteen checkpoints. The odd entry is 25.2, not 25: the last mile of a marathon is a different unit of suffering from the one before it, and I wanted the player to feel the distance count down from something under a mile.

Each segment asks one question — how hard do you push? — and then resolves the consequences in a fixed order: physical damage, stomach damage, finish check, next event. Because the order is fixed, the same inputs always produce the same race. More on that in a later note about seeds.

<figure>
  <img src="/images/bq-or-bust/3d-run-hud.jpg" alt="BQ or Bust race screen at mile 2.2, showing stamina at 99, GI distress at 28, and a projected finish of 3:02:37 against a 3:00 target" width="896" height="1721" loading="lazy" />
  <figcaption>The race HUD at mile 2.2: stamina still high, GI distress already at 28, and a projection that is two minutes behind target.</figcaption>
</figure>

## Four numbers, one shape

Everything the race tracks fits in a small state object: stamina, GI distress, hype, and time against a target. Stamina and GI are both 0–100. Hype is vanity. Time is the only number that decides whether you qualified.

Effort is the only lever, and it moves all of them at once:

| Effort | Pace change | Stamina drain per mile | GI gain | Hype |
| --- | --- | --- | --- | --- |
| Zone 2 | +45 sec/mi | 3.5 | +2 | 0 |
| Steady | baseline | 6.0 | +5 | 0 |
| Send It | −20 sec/mi | 10.5 | +9 | +10 |

The archetypes set the baseline. A Carbon Plate Bro runs 6:40 per mile before any modifier, a Zone 2 Purist 7:20, a Hybrid Athlete 8:00, and a Barefoot Lunatic 9:00. Their GI multipliers run the other direction: the barefoot runner absorbs almost anything, the hybrid athlete absorbs nothing.

That inversion is the entire character system. Fast runners are fragile. Slow runners are durable. Nobody gets both, and the game does not pretend otherwise. It is a crude model of real trade-offs, but crude and legible beats detailed and opaque when the player has thirteen decisions to make.

## The wall is a formula, not a cutscene

The temptation with a marathon game is to schedule the wall: at mile 20, trigger the sad music. That produces a story beat, not a simulation, because every player hits the same wall at the same time regardless of what they did.

Instead, the fade is a function of distance past halfway and the stamina you have left:

```ts
const midMile = (currentMile + nextMile) / 2;
const lateMiles = Math.max(0, midMile - 13.1);
const fatigue = clamp((100 - stamina) / 100, 0, 1);

const fadeSec = Math.round(Math.min(60, lateMiles * (0.6 + 5 * fatigue)));
```

Read it as three rules. There is no fade before the halfway point, because a fresh runner does not slow down for no reason. Past 13.1, the penalty grows with every mile. And it grows much faster when stamina is low: at full stamina a late mile costs a fraction of a second extra, at zero stamina it costs up to a minute.

There is a second wall rule at mile 20. If stamina is below 35, stamina drain is multiplied by 1.35. There is deliberately no additional pace penalty there, because the fade formula already punishes a depleted runner and stacking both would double-count the same problem.

That is the whole wall. No script, no event, no music cue. It arrives because the arithmetic arrived, which means the player can see it coming in the projection and still fail to prevent it.

## Comedy is a mechanics problem

The event pool has 64 entries, each with three choices. The jokes are cheap to write; the expensive part is making every choice move at least two numbers in opposite directions.

A birthday cake station at mile 4 offers a full slice, a polite bite, or running past it:

- Full slice: +18 stamina, +22 GI distress, +30 seconds, +10 hype.
- One polite bite: +9 stamina, +10 GI, +12 seconds, +4 hype.
- Run past: −3 GI, −5 seconds, −4 hype.

None of these is correct. The full slice buys energy with a stomach debt that may cost three minutes later. Running past keeps you fast and hydrated and slightly hollow. The player is not choosing between good and bad; they are choosing which bill to pay.

<figure>
  <img src="/images/bq-or-bust/birthday-cake-event.jpg" alt="BQ or Bust event card for the Birthday Cake Aid Station at mile 4, with three choices and their stamina, GI, time, and hype effects" width="891" height="1718" loading="lazy" />
  <figcaption>The cake event. Every option trades one resource for another. The third option is not "the safe one"; it just moves the cost from your stomach to your ego.</figcaption>
</figure>

Two design rules came out of this. If a choice has no cost, it is not a decision. If a choice has no benefit, it is a punishment. A pool of 64 events only works if each one can be read in about four seconds and still produce a small argument in the player's head.

Events also do not fire on every checkpoint. The roll is 0.72 per segment, which means a given seed produces a rhythm of quiet miles and chaotic ones instead of a guaranteed conveyor belt of gags.

## Hype does nothing, which is the point

Hype is tracked, shown in the HUD, and printed on the share card. It does not make you faster. It cannot save a run.

That is intentional. Running culture is full of numbers that feel like performance and are actually narration: kudos, follower counts, the watch badge that says you were productive. The game keeps one of those numbers and refuses to let it help you. You can finish with maximum hype and a DNF, and the card will be honest about both.

The Garmin status follows the same logic. Even when you qualify for Boston, there is a 70 percent chance the watch calls the run unproductive. The monitoring system is not measuring the outcome; it is measuring a model of the outcome, and the two disagree often enough to be funny.

## What got cut

The first draft had weather that changed mid-race, a shoe durability system, and a full nutrition plan. All three were interesting and all three diluted the core loop, because each one added state the player had to track without adding a meaningfully different decision.

What shipped is four archetypes, three effort levels, thirteen segments, and a 64-event pool. That is not a small game, but it is a shallow one in the way that matters: every mechanic touches the same four numbers, so a player can hold the entire model in their head after one run.

The test of a model is not fidelity. It is whether failure is legible. When a run ends at mile 21, the log should tell you which decision did it, and a replay with the same seed and the same choices should end in exactly the same place.

If you want to see whether the model holds up, <a href="https://game.waystoneai.online/?source=waystone-ai-blog" rel="sponsored nofollow noopener">the game runs in a browser</a> with no download or account. Pick the barefoot runner if you want to understand how much of a marathon is stomach management.

The same instinct shows up outside games. A system that does one thing with a small, visible state is easier to reason about than one with five features and a hidden model, which is roughly [the case for boring architecture](/blog/boring-architecture).
