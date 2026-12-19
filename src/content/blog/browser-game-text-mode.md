---
title: "A 3D Game That Falls Back to Text"
description: "How a browser marathon stays playable when WebGL fails: a separate DOM renderer, a lazy 3D path, and adaptive quality tiers."
pubDate: 2027-01-19
tags: ["engineering", "performance", "game-design"]
featured: false
draft: true
---

A 3D game usually treats text mode as an apology: the real product failed to load, so here is a consolation screen. BQ or Bust makes it a second renderer. When WebGL 2 is missing, a URL flag requests text mode, or Three.js fails after selection, the same race continues through a DOM interface.

BQ or Bust is a browser marathon parody; its BQ bracket is satirical, and real qualifying standards vary. A fallback becomes dependable when it owns a complete contract rather than covering a dead canvas with a message.

## The fallback is a second renderer

`RendererMode` is `3d` or `classic`. `App` mounts `RaceScreen` for the classic path and `RaceGame` for 3D. They are not two copies of the race rules; they are two control surfaces over one `RaceSession`.

`RaceScreen` is turn-based. Effort buttons call `setEffort`, the forward button calls `advanceSegment`, and an event choice calls `resolveEventChoice`. `GameController` lets the player drive and dodge, then calls `completeActiveSegment` with recorded hits, pickups, and photo pose. Both paths update the same session and return state to the shared result and submission flow in `App`.

That model is the thirteen-checkpoint race described in [What a 90-Second Marathon Taught Me About Simulation](/blog/ninety-second-marathon-simulation), and its replay promise is covered in [Seeded Runs: Designing a Fair Replayable Mini-Game](/blog/seeded-runs-deterministic-mini-game). The renderer does not own the seed, event deck, or finish calculation. It owns presentation and the actions available next.

The distinction matters. A text imitation of every 3D frame would inherit the same timing and graphics assumptions. Instead, classic mode exposes the race through explicit moves: read state, choose effort, advance, resolve. The presentation contract changes; the gameplay contract stays put.

## Choose the renderer before the race mounts

`detectRendererMode` runs during `App` initialization. Its order is deliberate:

```ts
function detectRendererMode(): RendererMode {
  const params = new URLSearchParams(window.location.search);
  if (params.get('classic') === '1') return 'classic';
  if (import.meta.env.VITE_DISABLE_3D === '1') return 'classic';
  return supportsWebGL2() ? '3d' : 'classic';
}
```

The URL check comes first, so `?classic=1` forces the DOM renderer even with a capable GPU. `VITE_DISABLE_3D=1` gives a deployment the same override. Otherwise `supportsWebGL2` creates a probe canvas, asks for a `webgl2` context, and releases it through `WEBGL_lose_context` when that extension exists; missing context or a thrown error returns `false`.

The 3D module uses `lazy(() => import('./game/RaceGame'))`. When the initial decision is classic, `App` never mounts it, so a browser without WebGL 2 need not download and parse the Three.js path just to reject it. `SetupScreen` receives the mode and prints the `CLASSIC TEXT MODE` notice before the run.

## Every failure lands in the same place

Lazy loading handles cost, not a renderer that loads and then fails. A boundary, startup watchdog, and controller provide routes into `classic`.

| Signal | Where it is detected | What the player gets |
| --- | --- | --- |
| No WebGL 2 at startup | `supportsWebGL2()` returns false | `classic` selected before the race mounts |
| `?classic=1` or `VITE_DISABLE_3D=1` | `detectRendererMode()` | `classic` selected even when 3D is available |
| No first rendered 3D frame within 8,000 ms | `App` startup watchdog | `rendererMode` switches to `classic` without restarting the race |
| A render, construction, start, or frame error | `GameErrorBoundary` or `GameController` | Failure callback switches to `RaceScreen` |
| WebGL context stays lost for 2,000 ms | `handleContextLost` timer | Controller fails and the app switches to `RaceScreen` |

These timings are implementation thresholds, not measurements. If restoration arrives before the two-second timer fires, `handleContextRestored` clears it, resumes frame updates, and keeps 3D. Otherwise the loss becomes failure, not endless loading.

Ownership matters. `sessionRef` and `gameState` live in `App`, above either renderer. Changing `rendererMode` unmounts `RaceGame` and mounts `RaceScreen` with current state; the course does not restart. If a race is already over during a failed 3D finish sequence, `handleRendererFailure` marks that sequence complete so the normal result screen can appear.

## What text mode keeps, and what it drops

`RaceScreen` is not a post-race log. It is a DOM interface containing seed, mile, elapsed time, projection, stamina, GI distress, hype, race log, event card, effort buttons, and a forward button. That button is enabled only while the race runs, no event waits, and the finish is not reached. The event component requires a choice before play continues.

Continuous lane dodging is gone. No paragraph pretends to be a road. What survives is what the player reasons about: limited resources, a target time, uncertain events, and a legible record of change.

Controls are native HTML buttons, and selected effort buttons expose `aria-pressed`. That gives assistive technology navigable targets and text, a credible accessibility advantage, not a certification. No screen-reader audit or browser matrix is in these files, and classic mode still uses icons, CSS meters, animation, and automatic scrolling.

## A lazy chunk is not a resilient renderer

`Suspense` shows `GameLoading` while the chunk loads. Once mounted, `RaceGame` constructs and starts `GameController` in a try block. Each frame is also guarded; errors reach `fail()` and `onFailure`. `GameErrorBoundary` catches React rendering errors and calls the same parent callback. Only the first successful `scene.render()` triggers `onReady`; the watchdog covers its absence.

This defines availability. Passing a capability probe or downloading a chunk is not enough. A renderer is available after construction, state synchronization, and a rendered frame. Until then, the classic path owns the race.

## Quality tiers before the final fallback

The 3D path tries to stay in 3D when merely expensive. `GameController` reads optional `bqb:quality` and otherwise starts at `medium`. The tiers change connected costs:

| Tier | Scene pixel-ratio cap | Crowd instances drawn | Rain particles | Confetti pieces |
| --- | --- | --- | --- | --- |
| `high` | 2 | 96 | 400 | 140 |
| `medium` | 1.5 | 63 | 200 | 100 |
| `low` | 1.25 | 32 | 0 | 50 |

`GameScene` tightens fog bounds by tier. `Effects` reduces low-tier footstep dust, impact dust, and splashes; these presentation-only changes do not consume gameplay randomness.

Adaptation measures frame rate. Once a window reaches 1.5 seconds, the controller divides frames by elapsed window time. Two consecutive windows below 45 fps step high to medium or medium to low. Four consecutive windows above 57 fps can promote medium to high, once, when `isHighEndDevice()` sees at least eight logical cores and a user agent without Android, iPhone, iPad, or Mobile. That is a heuristic, not a verdict about the device in hand.

Lower quality never selects text mode. Even `low` keeps 3D running; `classic` answers an unavailable or broken renderer, not one slow sample.

## What this does not prove

This describes current code, not a benchmark. It does not show every phone finishes, DOM mode is fast on weak hardware, or fallback improves completion. There are no user counts or conversion claims. CSS layout, animation, and a growing race log can still cost time on a constrained device.

There is no fallback parity suite in the inspected files. Repository tests cover simulation, layout, weather, formatting, and services, but no automated browser matrix here blocks the chunk, removes WebGL 2, forces a startup timeout, or loses and restores a context. These are explicit paths, not evidence every environment was exercised.

Maintenance risk remains. Two renderers over one state model can drift: a new action must be reachable from both surfaces, and a new result must make sense without a canvas. Shared types and session ownership expose drift earlier; they do not remove the obligation.

## Play the race your browser can draw

Capability chooses the route, not a guess about whether a device counts as mobile. The URL flag makes the other renderer inspectable even when 3D works.

<a href="https://game.waystoneai.online/?source=waystone-ai-blog&utm_source=blog-text-mode&utm_medium=blog&utm_campaign=bq-series-2027" rel="sponsored nofollow noopener">Open the race on this device</a>. If it starts in 3D and you want classic mode, append `&classic=1` to the address and reload. The seed, next milestone, and finish should still belong to the race you started.
