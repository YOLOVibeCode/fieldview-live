import { SMS_BRAND, SMS_SUPPORT_EMAIL } from '@fieldview/data-model';
import type { Metadata } from 'next';

import { OperatedBy } from '@/components/OperatedBy';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: `Privacy policy for ${SMS_BRAND}`,
};

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 prose prose-neutral dark:prose-invert" data-testid="page-privacy">
      <h1>Privacy Policy</h1>
      <OperatedBy />
      <p>Last updated: November 29, 2026</p>
      <p>
        {SMS_BRAND} (&quot;we&quot;, &quot;us&quot;) operates the FieldView.Live streaming platform. This policy describes how we
        handle personal information, including mobile phone numbers used for SMS.
      </p>

      <h2>Text messages</h2>
      <p>
        With your opt-in consent, we may send SMS about game alerts, score updates, and payment links related to youth
        sports streams you follow or purchase. Message frequency varies. Message and data rates may apply. Reply STOP to
        opt out or HELP for help at any time.
      </p>
      <p data-testid="privacy-sms-third-party">
        We do not share, sell, or provide your mobile phone number or SMS opt-in data to third parties or affiliates for marketing or promotional purposes.
      </p>
      <p>
        For questions about this policy or your data, contact{' '}
        <a href={`mailto:${SMS_SUPPORT_EMAIL}`}>{SMS_SUPPORT_EMAIL}</a>.
      </p>

      <section id="what-we-collect">
        <h2>What we collect</h2>
        <ul>
          <li>
            <strong>Coach account.</strong> Name, email, password (stored as a hash), account type, and the time you
            agreed to the Terms. If you connect payouts, we store a seller key for the Noctusoft Store — not Stripe
            tokens, and not card numbers.
          </li>
          <li>
            <strong>Device check at coach sign-up.</strong> A fingerprint of the browser, and the IP address at
            registration, so we can flag many accounts from one device.
          </li>
          <li>
            <strong>Veo sign-in.</strong> The email and club page you type, plus the Veo password and session cookie,
            stored encrypted and bound to your account. The password is used only to sign in again when the Veo session
            ends. It is deleted when you disconnect. We will stop storing the password if Veo offers a sign-in that does
            not need one. APIs never return these secrets.
          </li>
          <li>
            <strong>Viewer.</strong> Name, email, and (when you opt in) phone number for a team page. We send a
            registration email with the watch link.
          </li>
          <li>
            <strong>Purchases.</strong> The email that paid, the amount, and the payment reference Stripe and the
            Noctusoft Store send us. We do not store card numbers, CVVs, or other card data.
          </li>
          <li>
            <strong>Page visits.</strong> We count page visits on our public pages with Umami, an open-source counter we
            run on our own server. It sets no cookies, is not used on signed-in pages or children&apos;s game pages, and
            does not collect names, emails or IP addresses we can tie to you.
          </li>
          <li>
            <strong>Chat and scoreboard.</strong> Messages, display names, and the scores and team names people type
            during a game.
          </li>
        </ul>
      </section>

      <section id="why">
        <h2>Why we collect it</h2>
        <p>
          To run your account, attach your live camera to the right game, show the watch page, send the emails and
          texts you asked for, take payment when a paywall is on, stop obvious abuse, and answer support requests. We
          do not sell personal information.
        </p>
      </section>

      <section id="who-processes">
        <h2>Who processes it</h2>
        <p>
          Noctusoft, Inc. runs FieldView. Payments are processed by Stripe through the Noctusoft Store. Live video is
          usually pulled from Veo and played with Mux. Email goes through Noctusoft&apos;s mail relay (SendGrid-compatible).
          Texts go through Noctusoft&apos;s text relay (Twilio-compatible). Hosting is on Railway. Those processors see
          only what they need to do that job.
        </p>
      </section>

      <section id="deletion">
        <h2>How to ask for deletion</h2>
        <p>
          Write to <a href={`mailto:${SMS_SUPPORT_EMAIL}`}>{SMS_SUPPORT_EMAIL}</a> from the email on the account and
          say what you want deleted. We will delete or anonymize what we can. We may keep records the law or the
          payment processor requires (for example a paid charge and its refund). Reply STOP to texts to stop messages
          to that number without deleting the rest of the account.
        </p>
      </section>

      <section id="children">
        <h2>Children</h2>
        <p>
          FieldView is for coaches, parents, and other adults around a youth-sports game. It is not directed at
          children under 13, and we do not knowingly collect personal information from a child under 13 as a FieldView
          user. A parent or guardian should register and pay. Games on camera will show minors; the coach is
          responsible for having the consent those recordings need. If you believe we have information from a child
          under 13, write to {SMS_SUPPORT_EMAIL} and we will delete it.
        </p>
      </section>
    </main>
  );
}
