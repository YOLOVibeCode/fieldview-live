import { platformFeePercentLabel, SMS_BRAND, SMS_PURPOSE_PHRASE, SMS_SUPPORT_EMAIL } from '@fieldview/data-model';
import type { Metadata } from 'next';

import { OperatedBy } from '@/components/OperatedBy';
import { fetchPlatformFeeBps } from '@/lib/platform-fee';

export const metadata: Metadata = {
  title: 'Terms of Service',
  description: `Terms of service for ${SMS_BRAND}`,
};

export default async function TermsPage() {
  const feeLabel = platformFeePercentLabel(await fetchPlatformFeeBps());
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 prose prose-neutral dark:prose-invert" data-testid="page-terms">
      <h1>Terms of Service</h1>
      <OperatedBy />
      <p>Last updated: November 29, 2026</p>
      <p>
        These terms describe how {SMS_BRAND} works today. They are not a substitute for a lawyer&apos;s review.
        Paid streams are not promoted until counsel has signed off.
      </p>

      <section id="sms" data-testid="section-terms-sms">
        <h2>SMS program</h2>
        <p>
          <strong>Program name:</strong> {SMS_BRAND} SMS Alerts
        </p>
        <p>
          <strong>Description:</strong> We send {SMS_PURPOSE_PHRASE} for youth sports live streams on {SMS_BRAND}.
        </p>
        <p>
          <strong>How to opt in:</strong> Check the SMS opt-in box when you provide your mobile number on our checkout,
          subscription, or score-alert forms. You may also text a game keyword to our toll-free number to receive a
          payment link.
        </p>
        <p>Message frequency varies.</p>
        <p>Message and data rates may apply.</p>
        <p>Reply STOP to opt out; reply HELP for help.</p>
        <p>
          <strong>Support:</strong>{' '}
          <a href={`mailto:${SMS_SUPPORT_EMAIL}`}>{SMS_SUPPORT_EMAIL}</a>
        </p>
        <p>Carriers are not liable for delayed or undelivered messages.</p>
      </section>

      <section id="the-service">
        <h2>The service</h2>
        <p>
          {SMS_BRAND} is a live-stream site for youth sports, operated by Noctusoft, Inc. A coach (or other stream
          owner) creates a team page, adds games, and shares a watch link. Viewers open that link to watch, chat, and
          — when the coach turns on a paywall — pay for access. The live picture usually comes from the coach&apos;s
          own camera platform (today, Veo). FieldView hosts the watch page, the scoreboard, chat, and checkout.
        </p>
      </section>

      <section id="accounts">
        <h2>Accounts</h2>
        <p>
          A coach account is for the person who runs the team page. You must give a working email and a password, and
          you must agree to these terms and the Privacy Policy when you sign up. Keep your password to yourself. You
          are responsible for what happens on your account, including games you create, streams you attach, prices you
          set, and messages sent from your team page.
        </p>
        <p>
          A viewer does not need a password. Opening a watch link and giving a name and email is enough to register for
          that team page, receive a watch-link email, and join chat when the coach allows it.
        </p>
      </section>

      <section id="coach-streams">
        <h2>What a coach may stream</h2>
        <p>
          You may only stream games and events you have the right to record and to show. That includes permission from
          the league, the facility, and the other team when those rules apply, and it includes the people who appear on
          camera. Youth sports streams show minors. You are responsible for having the consent you need from a parent
          or guardian of each minor who appears, and for following the policies of the school, club, or league. Do not
          stream anything illegal, anything you do not have rights to, or anything meant to harass or exploit a child.
        </p>
        <p>
          FieldView does not review every stream before it goes live. We may take a stream down when we learn of a
          problem. Taking it down does not mean we approve what remains.
        </p>
      </section>

      <section id="viewer-conduct">
        <h2>Viewer conduct and chat</h2>
        <p>
          Watch links are for the people the coach intends to share them with. Do not scrape, rebroadcast, or sell
          access. Chat is for the game in front of you. Do not post abuse, threats, sexual content involving minors, or
          anyone&apos;s personal information. The coach or FieldView may remove messages and block a viewer.
        </p>
      </section>

      <section id="purchases">
        <h2>Purchases and refunds</h2>
        <p>
          When a coach turns on a paywall, viewers pay through a checkout page hosted by Stripe for the Noctusoft Store
          (store.noctusoft.com). The coach is the seller. The charge is made on the coach&apos;s own Stripe account.
          FieldView does not store card numbers, CVVs, or other card data, and does not hold the coach&apos;s funds.
          Noctusoft keeps a platform fee of {feeLabel} of the purchase price, collected at the moment of the charge. Stripe
          also charges its own processing fees on the coach&apos;s account.
        </p>
        <p>
          A completed payment unlocks that stream for the email that paid. If you already paid on another device, use
          the &quot;already paid&quot; link on the paywall to have the watch link sent to the email that paid.
        </p>
        <p>
          Refunds, when issued, go back through the same checkout. The platform fee on the refunded amount is returned.
          Stripe&apos;s processing fee on the original charge may not be. Ask the coach or write to{' '}
          <a href={`mailto:${SMS_SUPPORT_EMAIL}`}>{SMS_SUPPORT_EMAIL}</a> if a charge looks wrong. Free streams have no
          charge.
        </p>
      </section>

      <section id="outside-services">
        <h2>Outside services</h2>
        <p>
          FieldView uses other companies to run. Payments go through the Noctusoft Store and Stripe. Live video is
          usually pulled from Veo and played with Mux. Email and text messages go through Noctusoft&apos;s mail and
          text relays (SendGrid- and Twilio-compatible). Those companies have their own terms. A problem on their side
          can interrupt a stream, a payment, or a message.
        </p>
      </section>

      <section id="takedown">
        <h2>Takedown requests</h2>
        <p>
          If you believe a stream, a recording, a chat message, or a page on FieldView uses your work or shows someone
          without the right to do so, write to{' '}
          <a href={`mailto:${SMS_SUPPORT_EMAIL}`}>{SMS_SUPPORT_EMAIL}</a> with the page address, what is wrong, and how
          we can reach you. We will look at it and may remove the material or ask the coach to.
        </p>
      </section>

      <section id="suspension">
        <h2>Suspension</h2>
        <p>
          We may suspend or close an account, take down a stream, or refuse a payment setup when we believe these terms
          are broken, when a payment processor requires it, or when we need to protect viewers, coaches, or the
          service. Existing payouts still follow the Recipient Agreement and Stripe&apos;s schedule, less refunds and
          fees already due.
        </p>
      </section>

      <section id="limits">
        <h2>Limits of the service</h2>
        <p>
          A live stream depends on the coach&apos;s camera, the network at the field, Veo, Mux, and FieldView all
          working at once. We do not promise a stream will start on time, stay up for the whole game, or look a certain
          way. Scoreboard names and scores are typed by people on the sideline; they can be wrong. Emails and texts can
          be delayed or blocked by a carrier.
        </p>
      </section>

      <p>
        Questions: <a href={`mailto:${SMS_SUPPORT_EMAIL}`}>{SMS_SUPPORT_EMAIL}</a>.
      </p>
    </main>
  );
}
