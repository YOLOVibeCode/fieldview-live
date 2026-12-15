'use client';

/**
 * Paywall Modal
 *
 * Two steps, no page navigation:
 *  1. Collect viewer email + name (required for receipt / viewer identity).
 *  2. Redirect to Stripe checkout on the Noctusoft Store. On return the stream
 *     unlocks in place (the parent's onSuccess marks paid + fetches the entitled URL).
 *
 * Replaces the previous mock card form + redirect to /checkout/{id} (a route that
 * does not exist) with a working, frictionless inline charge.
 */

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { CreditCard, Lock } from 'lucide-react';
import { apiClient, apiRequest } from '@/lib/api-client';
import { getUserFriendlyMessage } from '@/lib/error-messages';
import { LegalLinks } from '@/components/LegalLinks';
import { ErrorBanner } from '@/components/v2/ErrorBanner';
import { seasonEndLabel, type SeasonPassOffer } from '@/lib/season-pass';

interface PaywallModalProps {
  slug: string;
  isOpen: boolean;
  onClose: () => void;
  /** Called after a confirmed charge. Receives the email used to pay so the parent
   *  can resolve the (anonymous) viewer's entitlement and unlock the stream in place. */
  onSuccess: (email?: string) => void;
  priceInCents: number;
  /** 'game': the ticket opens only this game. 'team' (or unset): the whole team page. */
  paywallScope?: 'game' | 'team';
  paywallMessage?: string | null;
  allowSavePayment?: boolean;
  /** When false, payments are blocked (coach not ready). Undefined means ready. */
  paymentsReady?: boolean;
  /** The team page's season pass, offered next to the ticket. */
  seasonPass?: SeasonPassOffer | null;
  /** Sell only the season pass (the team page's "Season pass" card). */
  seasonOnly?: boolean;
}

interface SavedPaymentMethod {
  hasSavedCard: boolean;
  cardLastFour?: string;
  cardBrand?: string;
  squareCustomerId?: string;
}

export function PaywallModal({
  slug,
  isOpen,
  onClose,
  onSuccess,
  priceInCents,
  paywallScope,
  paywallMessage,
  paymentsReady,
  seasonPass,
  seasonOnly,
}: PaywallModalProps) {
  const canAcceptPayments = paymentsReady !== false;
  const [choice, setChoice] = useState<'ticket' | 'season'>(seasonOnly ? 'season' : 'ticket');
  const buyingSeason = Boolean(seasonPass) && (Boolean(seasonOnly) || choice === 'season');
  const [email, setEmail] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [savedPayment, setSavedPayment] = useState<SavedPaymentMethod | null>(null);
  const [creatingPurchase, setCreatingPurchase] = useState(false);
  const [purchaseId, setPurchaseId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<'info' | 'payment'>('info');
  const [accessLinkOpen, setAccessLinkOpen] = useState(false);
  const [accessLinkEmail, setAccessLinkEmail] = useState('');
  const [accessLinkSending, setAccessLinkSending] = useState(false);
  const [accessLinkSent, setAccessLinkSent] = useState(false);
  const [alreadyPaidEmail, setAlreadyPaidEmail] = useState<string | null>(null);

  const usd = (cents: number) => (cents / 100).toFixed(2);
  const priceDisplay = usd(priceInCents);

  // Check for a saved card when the email looks valid (informational badge only).
  useEffect(() => {
    if (email && email.includes('@')) {
      void checkSavedPayment();
    } else {
      setSavedPayment(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [email]);

  const checkSavedPayment = async () => {
    try {
      const data = await apiRequest<SavedPaymentMethod>(
        `/api/direct/${slug}/payment-methods?email=${encodeURIComponent(email)}`,
        { retries: 1 }
      );
      setSavedPayment(data);
    } catch {
      // Not critical — ignore.
    }
  };

  // Step 1 -> create the purchase server-side, then advance to inline payment.
  const handleInfoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !firstName || !lastName) {
      setError('Please fill in all fields');
      return;
    }
    setError(null);
    setCreatingPurchase(true);
    try {
      const result = await apiRequest<{ purchaseId?: string; alreadyPaid?: boolean }>(
        `/api/direct/${slug}/checkout`,
        {
          method: 'POST',
          body: JSON.stringify({ email, firstName, lastName, ...(buyingSeason ? { seasonPass: true } : {}) }),
        }
      );
      if (result.alreadyPaid) {
        // This email already has access (paid on another device): the server
        // emailed the watch link instead of charging again.
        setAlreadyPaidEmail(email);
        return;
      }
      if (!result.purchaseId) {
        throw new Error('Checkout could not start. Please try again.');
      }
      setPurchaseId(result.purchaseId);
      setStep('payment');
    } catch (err) {
      setError(getUserFriendlyMessage(err));
    } finally {
      setCreatingPurchase(false);
    }
  };

  // Already paid (another device, lost the tab): email the watch link to the
  // address that paid. Only the inbox owner gets the link.
  const handleSendAccessLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessLinkEmail.includes('@')) {
      setError('Enter the email you paid with');
      return;
    }
    setError(null);
    setAccessLinkSending(true);
    try {
      await apiRequest<{ sent: boolean }>(`/api/direct/${slug}/access-link`, {
        method: 'POST',
        body: JSON.stringify({ email: accessLinkEmail }),
      });
      setAccessLinkSent(true);
    } catch (err) {
      setError(getUserFriendlyMessage(err));
    } finally {
      setAccessLinkSending(false);
    }
  };

  const handleEdit = () => {
    // Editing contact info invalidates the created purchase — start fresh.
    setPurchaseId(null);
    setStep('info');
  };

  if (!isOpen) return null;

  return (
    <div
      data-testid="paywall-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="paywall-title"
    >
      <Card className="w-full max-w-lg bg-elevated border-outline max-h-[90vh] overflow-y-auto">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Lock className="h-5 w-5 text-primary" />
              <CardTitle id="paywall-title">Access Required</CardTitle>
            </div>
            <Button
              data-testid="btn-close-paywall"
              variant="ghost"
              size="sm"
              onClick={onClose}
              aria-label="Close paywall"
            >
              ✕
            </Button>
          </div>
          <CardDescription>
            {seasonOnly && seasonPass ? (
              <span data-testid="paywall-season-note">
                Season pass · <strong className="text-accent">${usd(seasonPass.priceInCents)}</strong> · every game
                through {seasonEndLabel(seasonPass.endsAt)}
              </span>
            ) : paywallScope === 'game' ? (
              <span data-testid="paywall-scope-note">
                This game only · <strong className="text-accent">${usd(priceInCents)}</strong>
              </span>
            ) : (
              <>
                One-time payment to access this stream: <strong className="text-accent">${usd(priceInCents)}</strong>
              </>
            )}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-6">
          {paywallMessage && (
            <div
              data-testid="paywall-custom-message"
              className="p-4 bg-primary/10 border border-primary/20 rounded-lg text-sm"
              role="note"
            >
              <p className="text-foreground whitespace-pre-wrap">{paywallMessage}</p>
            </div>
          )}

          {error && (
            <ErrorBanner message={error} onDismiss={() => setError(null)} data-testid="error-paywall" />
          )}

          {seasonPass && !alreadyPaidEmail && step === 'info' && (
            <div className="space-y-2" data-testid="paywall-choice">
              {!seasonOnly && (
                <>
                  <label
                    data-testid="choice-ticket"
                    className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg border border-outline p-3"
                  >
                    <input
                      type="radio"
                      name="paywall-choice"
                      data-testid="input-choice-ticket"
                      checked={choice === 'ticket'}
                      onChange={() => setChoice('ticket')}
                    />
                    <span>
                      {paywallScope === 'game' ? 'This game' : 'This stream'} · <strong>${usd(priceInCents)}</strong>
                    </span>
                  </label>
                  <label
                    data-testid="choice-season"
                    className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg border border-outline p-3"
                  >
                    <input
                      type="radio"
                      name="paywall-choice"
                      data-testid="input-choice-season"
                      checked={choice === 'season'}
                      onChange={() => setChoice('season')}
                    />
                    <span>
                      Whole season{seasonPass.label ? ` (${seasonPass.label})` : ''} ·{' '}
                      <strong>${usd(seasonPass.priceInCents)}</strong> · every game through{' '}
                      {seasonEndLabel(seasonPass.endsAt)}
                    </span>
                  </label>
                </>
              )}
              <p data-testid="paywall-season-credit-note" className="text-xs text-muted-foreground">
                Tickets you already bought for this season&apos;s games count toward the season pass. Your price is shown
                at checkout.
              </p>
            </div>
          )}

          {alreadyPaidEmail && (
            <div
              data-testid="paywall-already-paid-sent"
              className="rounded-md border border-green-300 bg-green-50 p-4 text-sm text-green-900"
              role="status"
            >
              <p className="font-medium">
                {buyingSeason ? 'You already have the season pass.' : 'You already paid for this game.'}
              </p>
              <p className="mt-1">
                We emailed your watch link to <strong>{alreadyPaidEmail}</strong>. Open it on this device to watch.
                You were not charged again.
              </p>
            </div>
          )}

          {/* Step 1: Viewer info */}
          {step === 'info' && !alreadyPaidEmail && (
            <form data-testid="form-paywall-info" onSubmit={handleInfoSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="paywall-email">Email Address</Label>
                <Input
                  id="paywall-email"
                  data-testid="input-paywall-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  required
                  autoComplete="email"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="paywall-first-name">First Name</Label>
                  <Input
                    id="paywall-first-name"
                    data-testid="input-paywall-first-name"
                    type="text"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="John"
                    required
                    autoComplete="given-name"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="paywall-last-name">Last Name</Label>
                  <Input
                    id="paywall-last-name"
                    data-testid="input-paywall-last-name"
                    type="text"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Doe"
                    required
                    autoComplete="family-name"
                  />
                </div>
              </div>

              {savedPayment?.hasSavedCard && (
                <div
                  data-testid="saved-card-detected"
                  className="p-3 bg-success/10 border border-success/20 rounded-lg text-sm"
                >
                  <div className="flex items-center gap-2 text-success font-semibold mb-2">
                    <CreditCard className="h-4 w-4" />
                    <span>Saved Payment Found</span>
                  </div>
                  <p className="text-muted">
                    {savedPayment.cardBrand} ending in {savedPayment.cardLastFour}
                  </p>
                </div>
              )}

              {!canAcceptPayments ? (
                <p
                  data-testid="error-payments-unavailable"
                  className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
                  role="alert"
                >
                  Payments not yet available for this stream
                </p>
              ) : (
                <Button
                  data-testid="btn-continue-to-payment"
                  type="submit"
                  className="w-full"
                  size="lg"
                  disabled={creatingPurchase}
                  data-loading={creatingPurchase}
                >
                  {creatingPurchase ? 'Preparing checkout…' : 'Continue to Payment'}
                </Button>
              )}
              <LegalLinks prefix="By continuing you agree to our" testId="legal-links-paywall" />
            </form>
          )}

          {step === 'info' && !alreadyPaidEmail && (
            <div className="border-t border-outline pt-4" data-testid="paywall-already-paid">
              {accessLinkSent ? (
                <p data-testid="access-link-sent" className="text-sm text-muted-foreground" role="status">
                  If that email paid for this stream, we&apos;ve sent your watch link. Check your inbox.
                </p>
              ) : accessLinkOpen ? (
                <form onSubmit={(e) => void handleSendAccessLink(e)} className="space-y-3">
                  <Label htmlFor="access-link-email">Email you paid with</Label>
                  <Input
                    id="access-link-email"
                    type="email"
                    value={accessLinkEmail}
                    onChange={(e) => setAccessLinkEmail(e.target.value)}
                    placeholder="you@example.com"
                    data-testid="input-access-link-email"
                    autoComplete="email"
                  />
                  <Button
                    type="submit"
                    variant="outline"
                    className="w-full min-h-[44px]"
                    disabled={accessLinkSending}
                    data-testid="btn-send-access-link"
                  >
                    {accessLinkSending ? 'Sending…' : 'Email me my watch link'}
                  </Button>
                </form>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full min-h-[44px]"
                  onClick={() => setAccessLinkOpen(true)}
                  data-testid="btn-paywall-already-paid"
                >
                  Already paid? Email me my watch link
                </Button>
              )}
            </div>
          )}

          {/* Step 2: Inline one-tap payment */}
          {step === 'payment' && (
            <div data-testid="form-paywall-payment" className="space-y-4">
              <div className="text-sm text-muted">
                <p>
                  <strong>Email:</strong> {email}
                </p>
                <p>
                  <strong>Name:</strong> {firstName} {lastName}
                </p>
                <Button
                  data-testid="btn-back-to-info"
                  type="button"
                  variant="link"
                  size="sm"
                  onClick={handleEdit}
                  className="p-0 h-auto"
                >
                  Edit
                </Button>
              </div>

              {!canAcceptPayments ? (
                <p
                  data-testid="error-payments-unavailable"
                  className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
                  role="alert"
                >
                  Payments not yet available for this stream
                </p>
              ) : purchaseId ? (
                <Button
                  type="button"
                  className="w-full"
                  size="lg"
                  data-testid="btn-open-store-checkout"
                  onClick={() => {
                    void (async () => {
                      try {
                        const session = await apiClient.createPurchaseCheckoutSession(purchaseId);
                        window.location.href = session.checkoutUrl;
                      } catch (err) {
                        setError(getUserFriendlyMessage(err));
                      }
                    })();
                  }}
                >
                  {buyingSeason ? 'Pay securely' : `Pay $${priceDisplay} securely`}
                </Button>
              ) : (
                <p className="text-sm text-muted" data-testid="loading-paywall-payment">
                  Preparing secure checkout…
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
