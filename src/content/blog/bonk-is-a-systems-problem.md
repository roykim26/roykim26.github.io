---
title: "The Bonk Is a Systems Problem, Not a Character Flaw"
description: "A marathon's failure modes map almost exactly onto production systems: retry budgets, backpressure, and a monitor that calls a good run unproductive."
pubDate: 2026-12-04
tags: ["engineering", "simulation", "architecture"]
featured: false
draft: false
---

At mile 20 of a marathon, a specific kind of arithmetic becomes visible. You have spent most of a finite resource, the remaining distance has not shrunk as fast as you hoped, and the cost per mile is rising. Nothing dramatic happens. The race simply stops being something you are running and starts being something that is happening to you.

Runners call it bonking, or hitting the wall. In software we would call it exhaustion under sustained load, and we would have a runbook for it.

I built a small browser game around that moment — thirteen checkpoints, four tracked numbers, one race that takes about 90 seconds. The interesting part was not the jokes. It was discovering that a marathon's failure modes map almost one-to-one onto the failure modes of production systems, and that the mapping is useful in both directions.

## A bonk is a budget, not a moment

The game gives you 100 stamina. Holding a steady effort costs 6 points per mile. Across 26.2 miles that is 157 points against a budget of 100, so a runner who never changes pace runs out somewhere past mile 16, regardless of talent.

Switching to an easier effort drops the cost to 3.5 points per mile, which fits the entire race in 92 points with almost nothing left over. Pushing harder costs 10.5 points per mile and burns the whole budget before the halfway point.

That is the entire strategy layer. Not "run fast", but "decide when you can afford to run fast", with a bill that arrives hours after the decision. Most of the game's comedy comes from how badly people — including me — estimate that bill.

The real-world version is not a stamina bar, and this is not training advice. But the structure is familiar: glycogen is finite, the rate of use depends on intensity, and the deficit compounds quietly until it becomes visible. The game abstracts the physiology into one number precisely because the interesting part is the planning error, not the biochemistry.

## Three failure modes, three philosophies

The simulation tracks three ways to lose, and each one is governed by a different rule.

| Failure | Game rule | Production analogue | What it teaches |
| --- | --- | --- | --- |
| Stamina | First zero triggers one revive; second ends the run | Retry budget | Unlimited retries hide degradation |
| GI distress | At 100, a stop costs 3 minutes and resets to 30; the third stop ends the run | Backpressure | Relief is temporary if the input rate is unchanged |
| Time | Finish, but slower than the target | SLO miss | A system can be up and still fail its purpose |

The stamina rule gets the most attention because it is the visible one. The first time you hit zero, a modal offers a revive and restores you to 32 stamina. The second time, the run ends.

Why allow one revive at all? Because a single failure that is always recoverable is not a failure state; it is decoration. And why not allow two? Because the first revive already buys you the thing you actually wanted — a second chance to finish the race — and a second revive would turn the wall into a speed bump.

In production terms, that is a retry budget. One retry with a known cost is a reasonable resilience pattern. Retries that always succeed mean the underlying saturation is invisible, and the system looks healthy right up until the day the budget cannot cover it.

## GI distress is backpressure with a memory

The stomach meter fills slowly. Every effort level adds to it, every gel and every questionable aid-station decision adds more. At 100, the run stops for three minutes, the meter resets to 30, and you keep going.

Two details make this a better model than a simple penalty. The reset goes to 30, not zero, because the underlying rate of accumulation has not changed; you bought relief, not a fix. And the third stop ends the run, because at that point the recovery mechanism has become the dominant cost.

That is what backpressure looks like when it is working and when it is not. Dropping a queue buys time. Dropping the same queue every few minutes means the producer is faster than the consumer and no amount of dropping changes that. The correct response is upstream, at the rate of intake, which in the game means choosing an easier effort or declining the birthday cake.

<figure>
  <img src="/images/bq-or-bust/share-card-finished.png" alt="BQ or Bust share card for a finished marathon: 26.22 miles in 3:05:14, 7:04 per mile average pace, Garmin status UNPRODUCTIVE, with the epitaph line quoted below." width="1080" height="1350" loading="lazy" />
  <figcaption>A finished race, a missed target, and a watch that is unimpressed. The card reports the outcome and the monitor's opinion as two different things.</figcaption>
</figure>

## The monitor is not the outcome

Every run ends with a Garmin status. Even a Boston-qualifying race has a 70 percent chance of being labelled unproductive, because the roll is independent of how well you did.

It is a joke about watches, but it is also the most realistic system in the game. Dashboards measure the model, not the business. A service can hit every latency target while failing its users, and a runner can qualify while the watch recommends recovery. When the metric and the outcome disagree, the metric is the one that is wrong, and the disagreement is information rather than noise.

The share card puts both numbers side by side: finish time, which is the outcome, and Garmin status, which is the opinion. Most monitoring tools would benefit from that layout. Put the thing you actually care about next to the thing you measure, and let the gap stay visible.

## Design failure so it can be read

The last design constraint was legibility. A run that ends at mile 21 should tell you which decision ended it, not just that it ended.

So the race log records every segment with its effects, and the seed makes the whole thing replayable. If you want to know whether the cake was a mistake, you can run the same seed, decline the cake, and compare. The failure stops being a feeling and becomes a diff.

That is the property I would steal for real systems: a failure that can be reproduced is a bug, and a failure that cannot be reproduced is a rumour. Determinism is what converts the second into the first.

If you want to read the failure modes yourself, <a href="https://game.waystoneai.online/?source=waystone-ai-blog" rel="sponsored nofollow noopener">the whole race fits in a browser tab</a>. The barefoot runner has an iron stomach and no speed; the carbon-plate runner has the opposite problem. Both are a lesson in picking which constraint you can live with.

The broader version of that lesson is the same one behind [slow APIs and the cost of convenience](/blog/slow-apis): the expensive part is rarely the single decision. It is the rate at which you keep making it.

## Questions people ask about bonking

**What does bonking mean in a marathon?**
In running slang, bonking means running out of usable energy late in a race, usually with sudden fatigue, a drop in pace, and difficulty thinking clearly. Runners also call it hitting the wall. The game models it as stamina reaching zero.

**Is hitting the wall unavoidable?**
In the game, no — pacing and event choices determine when, or whether, you reach zero. In real racing, the honest answer depends on fueling, fitness, conditions, and pacing, which is why the game does not offer training advice. It models the planning error, not the physiology.

**Why does the second bonk end the run?**
Because the first one already grants a full recovery to 32 stamina. Allowing a second would mean the failure state has no consequence, and the wall would stop being a wall.
