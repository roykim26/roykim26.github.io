---
title: "Seeded Runs: Designing a Fair Replayable Mini-Game"
description: "Same seed, same choices, same race. A working note on deterministic randomness, why 3D breaks the promise, and how golden fixtures keep balance changes honest."
pubDate: 2026-12-03
tags: ["engineering", "simulation", "game-design"]
featured: false
draft: false
---

The most interesting feature of a small race simulator is not the art or the jokes. It is the seed.

A seed turns a run into a claim: *this exact race exists, and you can try it*. Share a link, and your friend gets the same weather, the same event deck, the same bad luck at mile 18. Without that, a score is a story. With it, a score is a reproducible result.

Making that promise true is mostly bookkeeping, and the bookkeeping is the part I want to write down, because it applies to far more than games.

## Determinism is a contract, not a property

It is easy to say a program is deterministic. It is harder to specify what it is deterministic *with respect to*. For the text version of the game, the contract is:

> The same seed and the same sequence of choices produce the same race, down to the finish time and the epitaph.

That sentence hides a lot of obligations. Every random draw has to come from one stream, and the stream has to be consumed in a fixed order. The implementation is a thin wrapper over `seedrandom`:

```ts
export function createSeededRng(seed: string): SeededRng {
  const prng = seedrandom(seed);

  return {
    next: () => prng(),
    chance: (probability) => prng() < probability,
    int: (min, max) => Math.floor(prng() * (max - min)) + min,
    pick: (items) => items[Math.floor(prng() * items.length)],
  };
}
```

One instance per run. No `Math.random` anywhere in the simulation. The wrapper exists so that random calls are greppable rather than scattered through event handlers.

The order matters as much as the source. After each segment, the simulation settles in this sequence:

```
applyCodeBrown → applyBonk → evaluateFinish → pickEvent
```

Stomach failure is resolved before stamina failure, stamina before the finish check, and the next event is drawn only if the run is still alive. Reorder those four calls and every seed in the game produces a different race — not a slightly different race, a different one, because each call consumes a different number of random values.

That is the real fragility of deterministic systems. Adding one innocent `rng.chance()` near the top of the loop shifts every downstream draw. The simulation still works. It just stops matching the past.

## The 3D version breaks the promise, so the promise changes

The 3D runner is real-time. You dodge photographers, collect water, and hit or miss gels with your thumbs. Two players can enter the same seed, make the same event choices, and finish with different times, because their inputs differed at the millisecond level.

I could have hidden that behind a smoothing pass. Instead the determinism definition changed:

- Classic text mode: `seed + choices`.
- 3D mode: `seed + choices + input trace`.

The trace is a per-segment record of hits, stamina hits, water pickups, gel pickups, and whether you posed for the photographer. It is converted into small deltas with hard clamps:

```ts
timeDeltaSec: clamp((hits === 0 ? -4 : 0) + hits * 2, -4, 8),
staminaDelta: clamp(waters * 4 + gels * 6 - staminaHits * 6, -24, 10),
giDelta: gels * 4,
hypeDelta: performance.photoPosed ? 8 : 0,
```

The clamping is not a detail. Without it, a lucky player could bank enough water and gels to make the stamina system irrelevant, and the run would stop being a race and become a collection game.

The honest consequence: the 3D mode is reproducible, but not shareable by URL. A trace is not something you paste into a message. The version you can challenge a friend with is the text mode, because both players can prove they took the same path through the same decisions.

That is a product decision disguised as an engineering constraint, and I think it is the right one. A determinism claim that only holds when nobody moves is worse than a narrower claim that holds every time.

## Presentation randomness must not touch gameplay randomness

The weather is seeded too, but it lives on a separate stream:

```ts
export function weatherFromSeed(seed: string): WeatherKind {
  const roll = createSeededRng(`sky:${seed}`).next();
  ...
}
```

The `sky:` prefix is doing real work. If the weather rolled on the main stream, adding a new sky variant would change the event sequence for every existing seed, and a challenge link from last week would produce a different race. Deriving visual variation from a namespaced seed keeps the presentation free to change without invalidating history.

The same rule applies to textures, crowd placement, and audio cues: all seeded, none allowed to consume the gameplay stream.

## Daily mode is one seed everyone shares

The daily run is the same idea with a social twist. At UTC midnight the server computes a date string and derives a seed from it:

```ts
getDailySeed(date) // `daily-2026-12-02`
```

Everyone who plays that day gets `daily-2026-12-02`, the same weather, and the same event deck. The leaderboard is scoped to the same date, so it compares runs that are actually comparable.

There is a subtle failure mode here that has nothing to do with random numbers: time zones. If the seed changed at local midnight, two players on different continents would disagree about which day it is. Anchoring to UTC removes the ambiguity at the cost of a strange reset time for most of the world. That trade is worth it, because a shared challenge is only shared if the boundary is unambiguous.

## Golden fixtures make balance changes expensive on purpose

Twenty fixed runs — five seeds across four archetypes — are recorded in a fixture file and asserted on every test run. Any change to pace math, event effects, or RNG order breaks the suite.

That sounds annoying, and it is. It is also the only thing that has stopped me from quietly "improving" balance and shipping a different game under the same seed. When the tests fail, the question is not "how do I fix the test". The question is "do I intend to invalidate every existing seed, and if so, what is the migration story".

Most of the time the answer is no. Once in a while it is yes, and the fixture file gets regenerated deliberately, with the diff reviewed like any other behavior change. This is the same discipline as treating the pipeline as the product: the tests encode what you promised, not what the code happens to do today.

## What actually breaks determinism

If you are building something similar, these are the leaks I hit or deliberately closed off:

- **`Math.random` in a component.** It does not break the simulation, but it breaks the share card and the "same run" feeling. Every visible random value should derive from the seed.
- **`Date.now` inside the engine.** It makes replays unreproducible and tests time-dependent. The clock is an input, not an ambient resource.
- **Iteration order of loosely keyed maps.** Event pools built from objects can reorder. Sort before you pick.
- **Floating-point accumulation.** Sum thousandths of a second across thirteen segments and rounding drift appears. Round per segment, not at the end.
- **Frame timing.** In real-time mode, the number of frames is not an input you can replay; the aggregated performance record is.

None of these are game-specific. The same leaks show up in data pipelines, billing systems, and anything else where "run it again and see" is supposed to be a valid debugging strategy.

## The check

The way to verify a determinism claim is not to read the code. It is to run the same inputs twice and diff the output, then run them on a different machine, then change one thing that should be irrelevant and confirm nothing moves.

If you want to test the claim from the outside, <a href="https://game.waystoneai.online/?source=waystone-ai-blog" rel="sponsored nofollow noopener">run the same seed twice</a> and compare the finish time, the Garmin status, and the epitaph. If any of the three differ, the contract is broken and I want to know about it.
