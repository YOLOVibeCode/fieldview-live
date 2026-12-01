# School fundraiser week

The goal: record a school game, hand parents **one FieldView watch link**, and collect pay-per-view for the school.

Today (2026-11-29) production, UAT, and dev still run **v1.3.0.005**. They still say Square, Terms are SMS-only, and a coach cannot add a game from the owner UI. The coach path lives in open PRs. (Those PRs, #297–#304, were promoted to production on 2026-11-29.)

## Merge order (into `develop`, then promote)

1. [#297](https://github.com/YOLOVibeCode/fieldview-live/pull/297) — pin + `planAttach` (Phase 5 needs this)
2. [#298](https://github.com/YOLOVibeCode/fieldview-live/pull/298) — email links + one registration email
3. [#299](https://github.com/YOLOVibeCode/fieldview-live/pull/299) — Stream Settings / scoreboard
4. [#300](https://github.com/YOLOVibeCode/fieldview-live/pull/300) — half picker
5. [#301](https://github.com/YOLOVibeCode/fieldview-live/pull/301) — coach adds a game
6. [#302](https://github.com/YOLOVibeCode/fieldview-live/pull/302) — attach live Veo by game-on-now (after #297)
7. [#303](https://github.com/YOLOVibeCode/fieldview-live/pull/303) — sealed Veo password + reconnect
8. [#304](https://github.com/YOLOVibeCode/fieldview-live/pull/304) — Stripe copy, Terms/Privacy, sign-up tick (`termsAcceptedAt` migration)

Apply the #304 migration on each environment. Do not skip #297 before #302.

## Walk after each promotion (dev, then UAT, then a prod dry run)

1. Register a new coach. The Terms box is required.
2. Make a team page. Connect Veo. Add a game (opponent + time + home/away). Copy the **game** link (`/direct/{team}/{YYYYMMDD-opponent}`).
3. Go live on Veo. Confirm the game page attaches the stream (or **Use this stream**).
4. Open the game link in a private window. One registration email, working watch link, scoreboard names match the teams.
5. Before charging a school: one paid checkout succeeds in UAT (test card), then one real $1 checkout on production, refunded. Attorney review is not a gate (owner decision, 2026-11-30).

## First school game

- **Free stream.** Hand the FieldView game link, not a Veo URL.
- You watch from the stands. The coach (you) works the owner path alone: add game, confirm attach, share link.
- Pass: Veo connected, game added, stream attached without typing a Mux/HLS address, each parent got one email with a working link, board names right, no API 5xx.

Fundraising (pay-per-view to the school) is the same path with the paywall on, after one real paid checkout. FieldView never holds the funds; Stripe splits at charge time to the connected seller.
