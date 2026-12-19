---
title: "64 Events, Three Choices, Two Numbers"
description: "BQ or Bust has 64 seeded marathon events. Here is how its schema, mileage windows, single resolver, and golden fixtures keep content and consequences aligned."
pubDate: 2027-02-16
tags: ["engineering", "simulation", "game-design"]
featured: false
draft: true
---

BQ or Bust is a browser marathon parody; its BQ bracket is satirical, and real qualification standards vary by age, gender, and year. This is game engineering, not training advice.

The two numbers in the title are not stamina and time. They are `minMile` and `maxMile`. Every event also carries a title, prose, and choices that move up to four resources. Sixty-four is easy to count and a poor description of the work. Once a joke becomes simulation input, prose edits can change balance, event order, and replay results. The event pool is a content system.

## A pool is runtime data

`shared/src/events.ts` exports `EVENTS`: 64 `RaceEvent` objects with unique IDs. The interface, simulator, replay, and regression fixture all consume that data; there is no second choice table to keep in sync.

`RaceEventCard` renders an event's title, description, and choices. The simulator resolves the selected index and logs it later. A new event therefore follows a predictable path: supply existing fields, and no per-event component or layout is needed.

TypeScript can confirm that `minMile` is a number. It cannot tell me that a mile reference in the copy agrees with that number, or that a choice creates an interesting decision. Those remain review work.

## Two numbers decide when

`minMile` and `maxMile` are inclusive eligibility bounds. After a non-final segment, if the race is still running, `pickEvent` takes a seeded chance and then filters for events whose window contains the current mile and whose IDs are unused. An offered ID goes into `usedEventIds`, preventing a repeat in that run.

```ts
function pickEvent(mile: number, usedEventIds: readonly string[], rng: SeededRng) {
  if (!rng.chance(EVENT_CHANCE)) return null;

  const pool = EVENTS.filter(
    (event) => mile >= event.minMile && mile <= event.maxMile && !usedEventIds.includes(event.id),
  );

  return pool.length > 0 ? rng.pick(pool) : null;
}
```

In the current race structure, an event can be offered after the checkpoints from 2 through 25.2 miles, but not after the final segment. Checking every current range against those checkpoints, all 64 events have at least one possible placement. A window is not a promise to appear at one exact mile.

Copy review must respect that. The Birthday Cake Aid Station is eligible from mile 2 through mile 10, but its description mentions mile 4. It may appear at any checkpoint in that range; the screenshot captures it at mile 2. Either describe a recurring bit or narrow the window. The RNG cannot infer editing intent.

<figure>
  <img src="/images/bq-or-bust/birthday-cake-event.jpg" alt="BQ or Bust race screen at mile 2 showing the Birthday Cake Aid Station event card with three choices and stamina, GI, time, and hype effects" width="891" height="1718" loading="lazy" />
  <figcaption>The Birthday Cake card at mile 2. Its eligibility window runs from mile 2 through mile 10, although the description mentions mile 4.</figcaption>
</figure>

## Three choices are a convention

All 64 current events have exactly three choices. The type, however, declares `choices: RaceEventChoice[]`, and `RaceEventCard` maps over whatever array it receives. In the timed overlay, the last choice is the timeout fallback, and the keyboard hint uses the actual length. The type does not make three mandatory.

Useful flexibility should be deliberate. If three is a product rule, test it against the data rather than trust a scan like the one above. No test in `simulator.test.ts` asserts the count, unique IDs, or non-empty prose. Today those are data facts and review conventions, not compiler guarantees.

## One action, one resolver

The choice schema has a label, an outcome sentence, and an optional-effects object. The card presents the label and effect chips. It does not apply the deltas. `resolveEventChoice` is the one place that turns a selection into state: it ignores an invalid index, treats an omitted field as zero, applies the changes, clears the event, and logs `outcomeText` with a summary. Labels are pre-choice copy; outcome text is post-choice prose.

| Effect field | Unit | Displayed as benefit | What the resolver does |
| --- | --- | --- | --- |
| `staminaDelta` | stamina points | Positive | Adds the delta and clamps stamina to the archetype's maximum. |
| `giDelta` | GI distress points | Negative | Adds the delta and clamps distress to 0–100. |
| `timeDeltaSec` | seconds | Negative | Adds seconds to elapsed time, never letting it fall below zero. |
| `hypeDelta` | hype points | Positive | Adds the delta and floors hype at zero. |

The component assigns tones separately because positive GI or time is a cost, while positive stamina or hype is a reward. The simulator owns the arithmetic; the component owns the display. A mismatch would make a correct calculation look wrong.

An event also is not a closed reward dialog. After applying a choice, the resolver runs the same downstream checks as a normal segment. GI distress reaching 100 can trigger a bathroom stop; reaching zero stamina can trigger the bonk rescue. The downstream rules are part of [The Bonk Is a Systems Problem, Not a Character Flaw](/blog/bonk-is-a-systems-problem). Replay uses the same resolver after checking that an event is actually pending and that the selected index exists.

## What a golden run locks

The regression utility defines 20 seeds and cycles all four archetypes. `runGoldenScenario` follows one deterministic effort policy and chooses a branch with a survival-first score: stamina weighted by 10, minus GI weighted by 3, minus time weighted by 0.1. It snapshots the initial state and the state after every segment, revive, and event resolution.

The fixture has version 2, 20 runs, and 451 snapshots. Across those snapshots, 61 distinct event IDs are offered at least once. The golden test reruns the scenario and compares each complete snapshot array with the fixture. Progress, resources, effort, status, event ID, Garmin label, epitaph, revive and bathroom counters, log summary, and used-event list all participate.

This catches drift: the same seed and policy no longer produce the same trace, and event data participates in it. Eligibility filters preserve pool order, and `rng.pick` chooses an index into that filtered pool. Adding an event ahead of an existing one, or widening a window, can change which event a later roll selects even when the edited event's numbers are untouched. The four-resource economy behind those traces is covered in [What a 90-Second Marathon Taught Me About Simulation](/blog/ninety-second-marathon-simulation).

The fixture is a tripwire, not a balance oracle. It exercises one choice per offered event under one policy. Three of the 64 IDs do not appear in it, and unselected branches need not change a snapshot. It cannot say whether a cost is fair or a joke lands. A small content test for IDs, choice counts, effect keys, and checkpoint reachability would complement it, but that test is not present in the files I inspected.

## A review checklist for new content

| Question | Why the engine cannot answer it |
| --- | --- |
| Does the premise fit every eligible checkpoint? | The simulator understands the window, not a contradiction between “mile 4” and a range of 2–10. |
| Is each branch a different decision? | The type accepts duplicate or dominated effect vectors. |
| Are benefits and costs legible in seconds, not vibes? | The engine can add numbers; it cannot judge whether the exchange feels fair. |
| Do label, description, outcome, and numbers tell one story? | All are strings beside the effects, with no semantic validator. |
| Does a changed trace match the intended edit? | A diff shows drift, not whether every changed seed or event was deliberate. |

For an intentional balance change, I want the fixture diff reviewed as carefully as the event diff. Did the change affect only seeds that encountered the event? Did a wider window pull in another event and alter later draws? Was an unexpected branch chosen? Those questions turn a regenerated fixture from an inconvenience into evidence.

## What the pool buys

Sixty-four events are inventory. Each becomes a typed decision: offered under seeded constraints, priced in known units, resolved once, and traced through a replayable run. Content can grow through a known route rather than a new interface special case. The data says what the joke is; the resolver says what the choice does.

<a href="https://game.waystoneai.online/?source=waystone-ai-blog&utm_source=blog-event-pool&utm_medium=blog&utm_campaign=bq-series-2027" rel="sponsored nofollow noopener">Run a race and challenge its seed</a>. After the run, try the same seed with different choices.
