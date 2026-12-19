---
title: "A Daily Leaderboard Without Accounts"
description: "A leaderboard without accounts still needs bounded identity, replayable claims, and honest rankings. Here is how the Daily Marathon draws those lines."
pubDate: 2027-02-02
tags: ["engineering", "architecture", "simulation"]
featured: false
draft: true
---

A leaderboard does not need accounts to be useful. It needs a shared clock, results the server can recompute, and a ranking a reader can explain. BQ or Bust's Daily Marathon gets those properties from a small API, a SQLite table, and a narrow identity claim: a nickname and a share ID, not a user.

BQ or Bust is a browser marathon parody; its BQ bracket is satirical, and real qualifying standards vary by age, gender, and year.

## One clock, one day

A daily contest first needs agreement on when the day ends. On the server, `getUtcDate()` keeps the ISO date, and `getDailySeed(date)` returns `daily-${date}`. `/api/daily` derives the date, seed, weather, and board together.

The client mirrors that date and seed logic for its offline fallback. When a daily run is submitted, however, `validateRunPayload` sets `dailyDate` to the server's current `getUtcDate()` value. Any `daily_date` posted in the body is ignored.

That sets the clock boundary, not a complete integrity boundary. Validation accepts any nonempty seed up to 64 sanitized characters in daily mode and never compares it with `getDailySeed(date)`. The server stamps the day; the submitted course remains a separate value. If a row should prove it ran today's exact seed, that equality belongs at the submission boundary. Today it is absent.

## The request contains choices, not scores

`SubmitRunInput` contains a seed, mode, nickname, archetype ID, target time, and action list. It deliberately contains no status, distance, finish time, Garmin value, or epitaph. `submitRun` serializes the choices to `POST /api/runs`; the response contains an ID, share path, and rank. Everything displayed as a result is supposed to come back from the server.

A browser is good at collecting intent and game input. It should not be the authority on a number the system plans to rank. Removing the result from the request is simpler than detecting suspicious result fields afterward.

The read path is narrow too. `getDaily()` requests `/api/daily` with a 2.5-second timeout. On failure it returns the same local date, seed, and weather logic, no runs, and `offline: true`. The modal shows an unavailable live board with a retry control. Offline play does not become an offline rank.

## Replay is the validation boundary

`validateRunPayload` checks more than JSON shape: a known mode and archetype, nonempty nickname, target time from 3,600 to 32,400 seconds, and one to 200 actions. Efforts come from a fixed set, choice indexes must be nonnegative and are floored, performance counters are clamped, and unknown action kinds are rejected.

```ts
const replay = replayRun({
  seed,
  archetypeId,
  mode: mode as RunMode,
  targetTimeSec,
  actions: actions.value,
});

if (!replay.ok) {
  return { ok: false, error: `Run could not be verified: ${replay.error}` };
}
```

The server replays accepted actions through the same simulation engine. Impossible action order, choices outside an event's options, and incomplete races are rejected; rescue actions fit only where a [bonk](/blog/bonk-is-a-systems-problem) is pending. Status, distance, finish time, shoe, Garmin value, and epitaph are written from `replay.result`.

That is stronger than accepting a claimed finish time, but it does not prove a person produced the inputs in real time. Segment performance reports come from the client and are clamped, not independently measured. Replay verifies a legal race under the engine, not a wall-clock performance. It turns the [seeded-run contract](/blog/seeded-runs-deterministic-mini-game) into a write check.

## A run row is not a user row

The no-account choice is concrete in storage:

```sql
CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  seed TEXT NOT NULL,
  mode TEXT NOT NULL CHECK(mode IN ('standard', 'daily')),
  daily_date TEXT,
  nickname TEXT NOT NULL,
  archetype_id TEXT NOT NULL,
  shoe TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('BQ_QUALIFIED', 'FINISHED', 'DNF')),
  distance_miles REAL NOT NULL,
  finish_time_sec INTEGER NOT NULL,
  hype INTEGER NOT NULL,
  garmin_status TEXT NOT NULL,
  epitaph TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_daily_board
  ON runs(mode, daily_date, distance_miles DESC, finish_time_sec ASC);
```

There is no user table, user ID, password hash, or account foreign key. A standard run has a null `daily_date`; a daily run carries the server-stamped UTC date. The index matches the board's sort fields.

The server generates an eight-character `nanoid` as the primary key. It distinguishes records, not people: nicknames can repeat, and a nickname is a 20-character display label. The ID also makes a run addressable at `/r/:id`; `/api/runs/:id` returns the stored record to anyone holding it. That is a shareable capability, not private ownership.

## Ranking is a policy

The query orders daily rows by `distance_miles DESC, finish_time_sec ASC`. The API asks for 20 real rows, then fills remaining slots with pacer ghosts. `getDailyRank` counts real runs that are strictly better: more distance, or equal distance and less time. Equal results receive the same real-row rank.

`POST /api/runs` also adds `countGhostsAhead` for every generated ghost that sorts ahead. The comment says this should match the visible board, but the top-20 limit makes that subtle. With 20 real runs, `mergeBoard` displays no ghosts, while `countGhostsAhead` still sees all 14 generated entries and counts those ahead. The returned rank can include rows the board omits. The modal numbers displayed rows by sorted index instead.

The ordering rule remains valid. The lesson is to define the ranking contract: a capped display position, a count of stored rows, and a ghost-inclusive rank are different values.

## Ghosts are labeled infrastructure

When few real runs exist, `buildPacerGhosts(date)` generates 14 entries from `pacer-ghosts:v1:${date}`. They are never written to SQLite, every entry carries `ghost: true`, and the next UTC date produces a deterministic new cast.

`mergeBoard` sorts and caps real rows first, then chooses only enough ghosts to fill the room. The UI adds a `Ghost` badge and a footer explaining that a ghost is a pacer, not a runner. Synthetic records should be explicit in the data shape, visible in the interface, and absent from the durable write set. A cold-start aid is honest when every layer labels it.

## Sharing works because the URL carries context

The server creates `/r/${id}`, and `server/src/og.ts` injects per-run metadata into the SPA shell. Titles vary for finishes and DNFs; descriptions vary for `BQ_QUALIFIED`, `FINISHED`, and `DNF`. The renderer removes generic social tags, escapes player-controlled text for HTML, and adds script-context escaping to the bootstrap payload.

A shared link can therefore identify its runner, distance, time, and Garmin roast before the full app mounts. It does not make the result page fully server-rendered; it supplies crawler context and leaves the rest to the client.

The daily archive takes a different route. `dailyPage.ts` builds `/daily/<YYYY-MM-DD>` from the date, weather, stored rows, and date-seeded ghosts. `prerender.ts` places that HTML into the shell and replaces title, description, and canonical URL. Pages run from `2026-11-27` through the current UTC date; future dates return nothing. Yesterday's board is rebuilt from the same inputs.

## Where the trust boundary ends

Each layer makes a bounded claim:

| Promise | Implemented | Limit |
| --- | --- | --- |
| Shared course | Server derives UTC date, seed, and weather. | Submitted daily seed is not matched to the date. |
| Derived result | Actions replayed through the shared engine. | Client supplies actions and performance; no wall clock. |
| Identity | Nickname and run ID. | No ownership, uniqueness, or privacy. |
| Ranking | Distance then time; ghosts labeled. | Returned rank can count hidden ghosts. |

One planned claim does not survive this audit: rate limiting. `server/src/index.ts` applies `isRateLimited` to analytics tracking. `POST /api/runs` has no matching check. Validation rejects malformed runs, not excess frequency, and there is no account to suspend.

Those limits do not make the board worthless. They define a casual, open, inspectable leaderboard rather than a verified competition. The lesson is not that accounts are obsolete. Every no-account claim should name what the system knows, what it can recompute, and what it refuses to promise.

Inspect the result in the game: <a href="https://game.waystoneai.online/?source=waystone-ai-blog&utm_source=blog-daily-board&utm_medium=blog&utm_campaign=bq-series-2027" rel="sponsored nofollow noopener">open BQ or Bust and run today's Daily Marathon</a>. A nickname can be repeated, a link can be forwarded, and a row can be replayed. That is enough for a daily ritual if the system states it plainly and stops there.
