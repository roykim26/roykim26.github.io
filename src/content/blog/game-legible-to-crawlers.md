---
title: "Making a Browser Game Legible to Crawlers"
description: "A browser game can work while its raw HTML is an empty shell. Shared data and server-rendered pages make it readable before JavaScript runs."
pubDate: 2027-03-02
tags: ["engineering", "architecture", "game-design"]
featured: false
draft: true
---

A browser game can feel finished to a player and still be almost empty over HTTP. BQ or Bust is a single-page game: setup, checkpoints, and results appear only after the client bundle runs. The original HTML response had a title, metadata, a mount point, and a script. A player could start. A crawler that did not execute JavaScript saw none of the race.

BQ or Bust is a browser marathon parody; its BQ bracket is satirical, and real running standards vary by age, gender, and year. The distribution problem is not satirical: search and answer systems need something in the response before the game boots.

## Rendering is not publishing

The old growth plan started with a useful contradiction. The product wanted to be the page that explains bonking, but five fixed URLs returned nearly the same shell. The plan proposed putting content in HTML, splitting vocabulary into distinct pages, and giving crawlers an explicit map of what exists.

That is publishing infrastructure, separate from the renderer that draws the game. A browser can assemble a screen as soon as JavaScript arrives. A search crawler or answer engine may read the first response and move on. Some systems execute JavaScript, but a page should not depend on every consumer making the same scheduling and network choices.

The DOM is a rendering output, not the publication format. If the answer exists only after state, effects, and a bundle finish, its discoverability depends on a second program choosing to rebuild it.

The raw response needs the page's subject and useful text. Storage, URLs, archive limits, and status codes then make those facts publishable rather than merely present.

## Put the page in the first response

`prerender.ts` does not screenshot React or start a headless browser. It fills the built document on the server from a small contract:

```ts
export interface PrerenderInput {
  route: string;
  title: string;
  description: string;
  canonicalPath: string;
  bodyHtml: string;
  /** Structured data blocks, already serialised. */
  jsonLd?: string[];
  /**
   * True when the server's HTML is the whole page and the client has no
   * equivalent screen.
   */
  staticPage?: boolean;
}
```

`renderPrerenderedPage` replaces the title and description, inserts canonical and JSON-LD, writes `bodyHtml` into the root, and keeps the client script. For a server-only screen, `staticPage` flags the app not to replace the archive with an unrelated setup screen.

Because the template keeps its original stylesheet and mount point, the server version is not a second design. It is the same screen's text before React takes over.

Routing enforces that contract before static files:

| Page family | Server response | Boundary |
| --- | --- | --- |
| Fixed pages | `prerenderInputFor` supplies HTML and metadata; home adds `VideoGame` JSON-LD. | Finite route list. |
| Glossary entries | Definition, game note, related links, and `DefinedTerm` JSON-LD. | The slug must resolve. |
| Daily archive | Seed, weather, rules, and board rows; `staticPage: true`. | `DAILY_EPOCH` through today. |
| Run shares | Run-specific social metadata and an image URL. | Existing run; client marks it `noindex, follow`. |

Unknown paths do not receive the home page with status 200. They pass through `isRenderedPage`; without a prerender input or valid daily date, the server returns a real 404 with `no-store`. A wildcard 200 would turn every typo into a duplicate.

## One definition, two surfaces

`shared/src/content/glossary.ts` holds five categories and 20 terms as plain data and functions. Each record has a runner's definition and a separate `gameNote` explaining how the simulator treats the concept.

Server pages and React read one array. `client/src/utils/seo.ts` uses the same lookup and slug rule for title, description, and canonical URL, so one rename cannot leave three copied strings disagreeing.

Each term also earns its own URL. `/glossary/bonking` gives one subject a definition, the game's interpretation, related entries, and a link into the race. JSON-LD names the term set; visible HTML still has to make the case without it.

The index remains a directory; individual pages map one URL to one intent. That also gives a definition a link worth sharing outside the game.

Server HTML and the client app are two paths to the same facts, a coexistence problem I described in [The Migration Nobody Noticed](/blog/the-migration-nobody-noticed). The check here is whether raw HTML contains the term, explanation, canonical URL, and important links.

## Give the archive a boundary

Daily pages look like an unlimited supply: every UTC date has a seed that fixes conditions and events. Rendering every date would be a mistake.

`dailyPage.ts` starts at `2026-11-27`. `resolveDailyDate` rejects earlier and future dates. Future pages would announce a race that has not happened; older ones would invent a daily nobody could enter.

`buildDailyPage` receives the date, today, seed, weather, and board rows, then sorts them for display. The live wrapper supplies recorded runs and generated pacer ghosts. The response explains the rules, course conditions, board, and valid previous or next days. It rebuilds from game inputs instead of maintaining a second summary.

Rows are ordered by distance before time, and generated pacer ghosts are labeled. A reader can distinguish a submitted result from scaffolding that fills the board.

`seoFiles.ts` lists the most recent 14 available daily pages, each with its own date as `lastmod`. The archive can keep growing; crawlers still get a bounded entry point and can follow navigation where it exists.

## Publish the map beside the territory

`seoFiles.ts` generates `sitemap.xml` and `llms.txt` from the same constants the pages use. The sitemap lists fixed pages, every term slug, and recent dailies. The plain-text map summarizes the site, links all 20 terms with the first sentence of each definition, and includes pace targets and citable facts.

Generation removes a familiar drift: a new term appears in the array while a hand-edited URL list stays behind. `llms.txt` also orients language-model and answer crawlers, though it is not a ranking switch. Whether a particular system reads it is outside the server's control.

`seoRoutes.ts` serves both files with cache headers. When configured, it also serves an IndexNow key for ownership verification. It does not submit URLs or prove acceptance; discovery, verification, and submission stay separate.

## Keep client navigation honest

Client metadata still matters after boot. `resolveRouteMeta` mirrors home, fixed-page, and term metadata; `applyRouteMeta` updates the title, description, and canonical link during navigation. Run shares become `noindex, follow`; unknown paths become `noindex`.

One module owns those rules, so client-side navigation cannot quietly label every screen as the home page or give an unknown path a canonical identity.

This runs only after JavaScript loads. It cannot rescue an empty first response. Server HTML owns the non-rendering view; client metadata owns the current tab.

## What must still be proved

The contract is inspectable in raw HTTP: useful body text, one title and description, one canonical link, applicable JSON-LD, and honest status codes before the bundle runs. Reading templates is not that audit. I report no crawl, indexing, ranking, or referral results here.

Those checks should cover fixed pages, glossary entries, daily pages, missing URLs, and run shares because each family takes a different route.

The outside evidence is separate: a crawler fetches, an engine chooses whether to retain the page, and a reader decides whether the entry helped. The code supplies a readable surface; it cannot manufacture that next step.

<a href="https://game.waystoneai.online/glossary?source=waystone-ai-blog&utm_source=blog-crawlers&utm_medium=blog&utm_campaign=bq-series-2027" rel="sponsored nofollow noopener">Open BQ or Bust, check a running term, then run a race</a>.
