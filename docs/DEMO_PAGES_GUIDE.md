# Demo and test pages

## Show someone the product

Send them to the Coaches pages. They run in the browser with made-up teams: no account, no API, and nothing a visitor does reaches a real page.

- https://fieldview.live/coaches — pick a game day, plus "Something went wrong"
- https://fieldview.live/coaches/one-game-night
- https://fieldview.live/coaches/three-teams-one-camera

`/demo-complete` and `/demo/v2` were removed and now redirect to `/coaches`. The old "complete demo" address (`/test/complete-demo`) has no page; do not send it to anyone.

### Change or add a practice run

| What | Where |
|---|---|
| Texts, replies, games and times | `packages/data-model/src/walkthroughs/coachTextExamples.ts` |
| The steps a coach taps through | `apps/web/lib/walkthroughs/<name>.ts`, listed in `index.ts` |
| "Something went wrong" | `apps/web/lib/walkthroughs/rescue.ts` |
| The player | `apps/web/components/walkthrough/` |
| Sitemap and page count | `SITEMAP_PATHS` in `apps/web/lib/seo.ts` |

The replies are not free text. `apps/api/src/modules/coach-text/__tests__/practiceGameDays.test.ts` sends every practice text through the real text engine and compares the reply word for word, so a change to a reply template fails that test until the practice run matches. Build `@fieldview/data-model` before running it.

Use made-up names only. This repository and the pages are public.

## Developer test pages

These need the API running on port 4301 and a team page with the address `e2e-test`.

| Page | Use it for |
|---|---|
| http://localhost:4300/test/chat | Chat on its own: register, send, receive in a second window |
| http://localhost:4300/test/chat-fullscreen | The chat overlay in fullscreen (C for chat, F for fullscreen) |

To check chat or the scoreboard with several people, open a game page on the development site in two browsers, or on a phone and a laptop.
