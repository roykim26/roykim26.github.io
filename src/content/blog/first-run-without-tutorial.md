---
title: "The First Run Should Not Need a Tutorial"
description: "Why this browser marathon parody needs no manual: complete defaults, visible effort choices, explicit trade-offs, and fast feedback that teaches by play."
pubDate: 2027-03-16
tags: ["engineering", "game-design", "simulation"]
featured: false
draft: true
---

A tutorial asks the player to postpone play. That can work in a long strategy game. A browser marathon parody advertised at 60–90 seconds across 13 checkpoints cannot spend its first minute explaining itself. The first run has to teach itself.

BQ or Bust is a browser marathon parody; its BQ brackets are satirical, and real standards vary by age, gender, and year. Its loop is a short sequence of decisions: how hard to run, how to answer a course event, and how those answers move time, stamina, and GI distress. The engineering behind the compressed race is covered in [What a 90-Second Marathon Taught Me About Simulation](/blog/ninety-second-marathon-simulation). This note concerns the player-facing contract around it.

The design bet is not that the rules are simple. It is that a run can present one legible decision at a time, attach a visible cost to each option, and show the consequence before the next decision arrives.

## The first screen is a starting position

A blank setup form asks a newcomer to choose before they know the vocabulary. BQ or Bust starts with a complete configuration instead:

```ts
function createInitialConfig(): SetupConfig {
  return {
    mode: 'standard',
    nickname: readStoredNickname() || randomNickname(),
    goalId: DEFAULT_GOAL_ID,
    archetypeId: ARCHETYPES[1].id,
    seed: readInitialSeed(),
  };
}
```

`mode` starts as `standard`. The name comes from local storage or is generated; the seed comes from the URL or is generated; the archetype is preselected. Nothing is missing when setup first renders, so `Start run` is already valid.

The default goal matters most. `GOAL_OPTIONS[0]` is `Just Beat Cutoff`, with a 4:30 target. The faster BQ-bracket goals are disabled for a new player, and `startRace` repeats that check. A finish marks the local `finishedOnce` flag; a DNF does not. The first goal is therefore legible without knowing what BQ means: finish the marathon, with 4:30 as a visible target.

Setup still shows five numbered sections for customization. Their existing values make editing optional. A newcomer can inspect one, leave everything alone, and start.

## A default is still a legible choice

The preselected runner is `Carbon Plate Bro`, the second entry in `ARCHETYPES`. Its card shows the tagline, pace, GI resistance and label, stamina, and starting shoe. The shared data makes the trade-off concrete: 400 seconds per mile, 100 stamina, a `1.1` GI multiplier labeled `Sensitive`, and `Alphafly 3`. The runner who sounds fast also carries a visible stomach cost. Speed and durability read as separate attributes before the race begins.

The other defaults follow the same rule. A generated nickname is a finished value, not an error to correct. The seed has a refresh control, and a URL seed can appear directly in setup. These are invitations to edit a complete state, not gates before play. The app creates the same kind of race from the resulting configuration whether the player edits it or presses start immediately.

## The next decision is how hard to run

`App` creates a race session and switches to the race screen. The classic `RaceScreen` keeps its pacing controls in a sticky bottom panel. It names three efforts: Zone 2, Steady, and Send It. Each button also shows a pace per mile calculated for the current state. The first comparison is concrete: slower, baseline, or faster.

The rest of the screen uses the same short vocabulary throughout:

| Surface | What a newcomer can infer |
| --- | --- |
| Header: mile, elapsed, projected finish, target, and signed difference | Whether the current path is ahead of or behind the goal |
| Stamina and GI distress meters | Time is not the only resource being spent |
| Three effort names with current pace per mile | One control chooses how hard to work |
| Event choices with signed effects | Responses trade resources rather than offer a correct answer |
| Race log with mile, title, and outcome | A later number connects to an earlier choice |

The header turns the target into feedback. A first-time player does not have to calculate whether a decision helped. The new projection is compared with the same target shown before.

## Put the cost on the option

`RaceEventCard` renders an event title and description, then one numbered button per choice. `EffectChips` prints only nonzero effects:

| Chip | Positive value | Negative value |
| --- | --- | --- |
| `STA` | Stamina gained; good | Stamina lost; bad |
| `GI` | GI distress gained; bad | GI distress relieved; good |
| `TIME` | Seconds added; warning | Seconds removed; good |
| `HYPE` | Accent styling | Neutral styling |

The signs matter. GI runs opposite stamina: more distress is bad. Time runs opposite a finish goal: fewer seconds is good. Printing the sign and quantity together exposes the trade before the click. Hype sits in a neutral register rather than becoming another pass/fail resource.

This instruction arrives where it is needed. A player can see that an option buys stamina while adding stomach distress and time, or protects the stomach while giving up time and hype. They may not yet know the size of each effect. They do know what they are about to spend, and the result supplies the scale.

The three responses also share one button shape and one location for consequences. No option hides behind a detail panel, and no outcome needs a key. The player reads down a short list and chooses.

## Feedback closes the loop

A choice enters the race state. In classic mode, `handleChoice` passes its index to the simulator, applies the returned state, and re-renders the header, meters, pacing strip, and log. The event title and outcome appear at the current mile. The next checkpoint reuses the displays; the next course event reuses the decision card.

That repetition is the instruction. The first event teaches the layout of later events. The first effort change shows where pace lives. The first projection swing explains the target in the header. `App` eventually moves from race to result, where the run can become a [share card rendered directly in the browser](/blog/share-card-rendering-pipeline). That artifact is downstream of the lesson: before sharing a run, the player has to recognize what kind of run they made.

## One decision card, two renderers

`RaceEventCard` has a classic variant and an overlay variant. `RaceScreen` renders it inline for the text renderer. The 3D HUD renders the same component over the scene, passing the remaining time and an eight-second window. The overlay adds a countdown and names the option chosen on timeout; it keeps the same title, description, numbered choices, and effect chips.

Presentation changes from page to overlay, and urgency changes when the countdown appears. The grammar of a decision does not. The text path is not a help mode with different lessons to learn. A player who reads one renderer already knows how to read the other.

## What the first run has not proved

The account above describes current design and implementation; it is not evidence that players understood it. I have not measured first-run comprehension, completion, sharing, or return behavior. A helpful-looking default can anchor everyone toward one runner. A signed chip can be clear on paper and dense under an eight-second overlay. Hype can read as important despite neutral styling.

Those are empirical questions. The narrower claim is that no separate course must be completed before play. Defaults, labels, meters, chips, and logs exist because the race needs them. The onboarding surface is the game surface.

## Start with one decision

<a href="https://game.waystoneai.online/?source=waystone-ai-blog&utm_source=blog-first-run&utm_medium=blog&utm_campaign=bq-series-2027" rel="sponsored nofollow noopener">Start a first run in BQ or Bust</a>. Leave the defaults in place for the shortest path. At the first event, read the chips, then check the projection and race log. One pass through default, choice, cost, and feedback is the tutorial the game tries to make unnecessary.
