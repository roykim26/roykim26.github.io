---
title: "The Share Card Is a Rendering Pipeline"
description: "A 1080×1350 share card looks like a screenshot. It is a deterministic Canvas pipeline: seeded route art, fitted text, a finish photo, and a download."
pubDate: 2026-12-19
tags: ["engineering", "simulation", "game-design"]
featured: false
draft: false
---

A share card is not a screenshot of the result page. It is a deterministic rendering pipeline: one data contract, a fixed 1080×1350 canvas, seeded route art, fitted type, and browser-side export. That pipeline decides whether a run can travel.

BQ or Bust is a browser marathon parody; its BQ bracket is satirical; real standards vary by age, gender, and year, and the card is a Strava-style activity-card parody.

<figure>
  <img src="/images/bq-or-bust/share-card-finished.png" alt="BQ or Bust share card for Zone2Enjoyer showing a finished 26.22-mile route, a finish photo, an UNPRODUCTIVE Garmin status, and seed ed828475." width="1080" height="1350" loading="lazy" />
  <figcaption>Finished card: Zone2Enjoyer, 26.22 mi, Garmin UNPRODUCTIVE, gear Alphafly 3, seed ed828475. Route labeled seed art; photo framed.</figcaption>
</figure>

## Why not a screenshot

A screenshot is the obvious first implementation, and sometimes the right one. It captures the interface automatically and cannot disagree with what the player saw. If the card should preserve that page, a screenshot is cheaper and more faithful.

Its trouble is portability. A screenshot inherits viewport, pixel ratio, loaded fonts, image timing, and component layout. Making it dependable requires a dedicated result layout and waiting for every asset; the screenshot has become a renderer fed by the DOM.

I wanted a card that keeps its shape when the result screen gains a button or wraps on a phone. `generateShareCard` draws a fixed 1080×1350 frame, a 4:5 portrait, and returns `canvas.toDataURL('image/png')`. It runs in the browser without a render service.

Nothing is inherited from CSS: coordinates, type sizes, and overflow rules become code. A fixed frame is not a solved layout; each slot must say what happens when content refuses to fit.

## The card is a contract

The renderer accepts one object; it neither reads the simulation nor fills gaps with an image model.

```ts
export interface ShareCardData {
  nickname: string;
  seed: string;
  status: Extract<RunStatus, 'BQ_QUALIFIED' | 'FINISHED' | 'DNF'>;
  distanceMiles: number;
  elapsedSec: number;
  avgPaceSec: number;
  garminStatus: GarminStatus;
  shoe: string;
  epitaph: string;
  dateLabel: string;
}
```

`ResultScreen` maps the run into it: distance and time from game state, average pace computed for the run, Garmin status and starting shoe from that same state. The nickname is input, `dateLabel` is generated at assembly, and an empty epitaph falls back to "No thoughts. Just miles."

The drawing code cannot decide a difficult run deserves a friendlier watch rating. A completed run gets the full route and a 26.22-mile readout. A DNF gets a red cross on a partial route, a DNF label, and the distance reached.

The footer asks "CAN YOU SURVIVE THIS EXACT RACE?" and the orange pill prints `SEED` plus the run's seed. It is readable state in a PNG, not a button: a viewer can enter the seed and meet the same course. That works because the race is reproducible, as I documented in [Seeded Runs: Designing a Fair Replayable Mini-Game](/blog/seeded-runs-deterministic-mini-game).

## Deterministic route art

The map label reads `GPS // SEED-ART ROUTE`. No runner carried a receiver around this course; the orange line is derived from the race seed.

`drawRouteMap` uses two generators. ``createSeededRng(`roads:${data.seed}`)`` draws three pale background roads. ``createSeededRng(`route:${data.seed}`)`` controls the route's phases and amplitude. The separate namespaces mean adding a road or reordering its rolls cannot shift the traces.

With `samples = 90`, looping from `i = 0` through `90` produces 91 points. Draw the shadow, the orange stroke, then nodes at fractions 0, 0.2, 0.4, 0.6, 0.8, and 1. A green dot marks the start; a checkered flag marks a finish.

For a DNF, `distanceMiles / 26.2` is clamped to 0.06–1 before the points are sliced. Even a run stopped near the start keeps a small trace, but never a finish flag. Only nodes at or before the reached fraction appear; the map prints `DNF @` and the distance to one decimal place, and the last drawn point gets a red cross. Determinism can admit an incomplete run.

## Typography is the hard part

Geometry is easy because I invented it. Player text is not: a nickname can be long, an epitaph can be a paragraph, and the seed is user input. What happens when a string is wider than its slot?

| Slot | Rule in `shareCard.ts` | Failure it prevents |
| --- | --- | --- |
| Nickname | Truncate to 20, start at 62px and step by 2px to 40px against 620px; `fitText` binary-searches an ellipsized prefix if still too wide. | Crossing the right status capsule. |
| Share-card quote | Wrap at 840px, keep at most two lines; on overflow drop the tail after line two's last space and append an ellipsis. | Collision with the footer. |
| Seed pill | Truncate to 14 characters, measure the rendered text, add 36px padding, and derive the width from that measurement. | Clipping the seed or hitting the footer copy. |
| Finish photo | Fit into 216×270, rotate by −0.025 radians, and clip to an inset rounded rectangle; skip if absent or zero-sized. | Escaping the frame or getting the wrong aspect ratio. |
| Fonts | Await `document.fonts.ready`; `ensureFontsReady()` loads Archivo and IBM Plex Mono with best-effort fallbacks. | Canvas freezing Arial before the self-hosted fonts swap in. |

`fitText` is the header's final guard:

```ts
function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;

  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = `${text.slice(0, mid)}…`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }

  return low > 0 ? `${text.slice(0, low)}…` : '…';
}
```

It measures candidate strings with the current canvas font and searches for the longest prefix whose ellipsis fits. At 40px the name is checked against 620px, so it ends by x = 684; the status capsule begins at x = 774. That gap is part of the layout.

The quote also needs vertical protection. At 26px Archivo, `wrapLines` measures whole words against 840px. The renderer keeps two lines; on overflow it strips everything after line two's final space and adds an ellipsis. This line-count guard protects the footer by refusing a third line.

Font loading decides whether those measurements describe the intended faces. `ensureFontsReady` requests seven weight-and-family combinations, tolerates failures, and waits for `fonts.ready`. Fallbacks keep the screen usable; awaiting prevents Arial or Consolas from being baked into the image because they beat a font file.

## The parts that fail

If the Canvas 2D context is unavailable, `generateShareCard` throws `Canvas 2D context is unavailable.` The effect in `ResultScreen` catches the failure and sets `cardUrl` to `null`. The preview stays a placeholder, and a download click without a URL only raises the "Share card is still rendering." toast. This avoids a broken image but cannot distinguish a slow render from a permanent failure.

The photo has a quieter fallback. `loadImage` resolves to `null` on error, and `drawRouteMap` calls `drawFinishPhoto` only for a non-null image. The helper also checks both natural dimensions. A failed photo produces the route card without the tilted frame.

Download is separate from rendering. The effect only creates `cardUrl`. `track('share_download', { channel: 'image' })` runs inside the click handler after the missing-URL guard, before `downloadShareCard`. That helper creates a temporary anchor pointing at the data URL, sets `download` to `bq-or-bust-${safeName}.png`, clicks it, and removes it. A preview is not a download, and a failed render is not a conversion.

There is no pixel-level regression test today. Guards protect particular failures, not appearance after a color, spacing, or font change. A small harness would export the same data twice in one browser context and compare hashes, then render a long nickname, a short-distance DNF, and a card without a photo. That work is still ahead.

## What this buys the product

The result screen tells the player what happened. The card carries a question to someone else: the footer names the site, the seed preserves the challenge, and the fixed frame makes the artifact recognizable. Because export lives beside the simulation, the distribution asset changes with the thing it represents, with no separate design to drift or server queue to hold an image the browser already drew.

That makes the card product infrastructure, not a share button bolted on. The intended benefit needs no invented conversion rate: the artifact should be legible alone and preserve enough information for another attempt.

## Bring back the broken cards

The remaining proof comes from real renders. The slots now have budgets and fallbacks, and a DNF has an honest representation.

<a href="https://game.waystoneai.online/?source=waystone-ai-blog&utm_source=blog-share-card&utm_medium=blog&utm_campaign=bq-series-2027" rel="sponsored nofollow noopener">Run one race and download the card</a>. Then try to break it. If a nickname, epitaph, or seed escapes its slot, send me the seed and the input that did it. A card that survives only a default string is a drawing; one that survives the name someone typed is a shareable system.
