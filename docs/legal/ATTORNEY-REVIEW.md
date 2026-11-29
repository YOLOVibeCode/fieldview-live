# FieldView legal packet for counsel

**Date:** 2026-11-29
**Product:** FieldView.Live (Noctusoft, Inc.)
**Status:** Draft. Paid streams stay un-promoted until you sign off.

This packet is the three documents a school or parent will see, plus the questions we will not invent in-product.

## What to review

| Document | Where it lives | Notes |
|---|---|---|
| Terms of Service | https://fieldview.live/terms (`apps/web/app/terms/page.tsx`) | SMS program section is carrier-registered. Do not rewrite it. |
| Privacy Policy | https://fieldview.live/privacy (`apps/web/app/privacy/page.tsx`) | SMS paragraphs are carrier-registered. Do not rewrite them. |
| Recipient (Payouts) Agreement v2 | https://fieldview.live/legal/recipient-agreement (`docs/legal/RECIPIENT-AGREEMENT-v2.md`) | Banner already says "Draft, pending legal review." Describes Stripe Connect through the Noctusoft Store, 10% platform fee. |

Coaches must tick "I agree to the Terms and Privacy Policy" at sign-up. The tick is stored on the login as `termsAcceptedAt` and `termsVersion` (`2026-11-29` for this text). Viewer paywall and chat forms link to the same two pages.

## How payments actually work

Live checkout is **not Square**. A viewer is sent to a checkout URL from the Noctusoft Store (`MarketplaceStoreService` / `@noctusoft/store-client`). The coach is the Stripe connected-account seller. FieldView stores only `marketplaceSellerKey`, never Stripe tokens, never card numbers. Refunds reverse the platform fee on the refunded amount. A completed paid checkout has not yet happened in production.

The home page, paywall, watch-link copy, and these Terms now say Stripe. Older Square comments remain in unused code paths; do not treat them as the live processor.

## Questions we left blank on purpose

Please draft or reject each of these. They are **not** in the live Terms:

1. Governing law and venue.
2. Arbitration vs courts, including class-action waiver.
3. Limitation of liability and disclaimer of warranties (caps, consequential damages, "as is").
4. Whether the Recipient Agreement's Stripe Connect description, fee example, tax-form language, and dispute allocation are complete and accurate for a youth-sports fundraiser.
5. Youth-sports filming: what consent a coach must have for minors on camera, and what FieldView should say (or must not say) about COPPA / state biometric and education-privacy laws.
6. Storing the coach's **Veo password** encrypted so we can sign in again when Veo's session ends. Privacy Policy discloses this as "for now." Revisit if Veo offers a sign-in that needs no password.
7. Device fingerprint at coach sign-up (abuse detection).
8. Whether a school fundraiser (coach records the game, hands parents one watch link, pay-per-view to the school) needs extra recipient, tax, or money-transmitter language beyond "the coach is the seller."

## SMS

The SMS program section on Terms and the SMS paragraphs on Privacy are the text the toll-free registration points at. Changing a word can break carrier approval. If you need SMS edits, say so separately from the rest.

## First real use

The owner wants to hand a watch link to a school as a fundraiser within about a week. Until this packet is signed off, that game should be a **free** stream with a working link, not a promoted paid checkout.
