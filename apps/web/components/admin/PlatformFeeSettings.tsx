'use client';

/**
 * Super-admin setting for FieldView's fee on each sale, plus a per-coach rate.
 * Rates are typed as percents and stored as basis points (5% = 500).
 */

import { platformFeePercentLabel, split } from '@fieldview/data-model';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type { AdminOwnerFee, AdminPlatformConfig } from '@/lib/api-client';

export interface PlatformFeeApi {
  getConfig(): Promise<AdminPlatformConfig>;
  updateFee(platformFeeBps: number): Promise<AdminPlatformConfig>;
  findOwnerFee(email: string): Promise<AdminOwnerFee>;
  setOwnerFee(ownerAccountId: string, platformFeeBps: number | null): Promise<AdminOwnerFee>;
}

const EXAMPLE_PRICES = [100, 500, 1000];

const money = (cents: number) =>
  (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });

/** "5" → 500; null when it isn't a number from 0 to the ceiling with at most two decimals. */
function percentToBps(value: string, maxBps: number): number | null {
  if (!/^\d+(\.\d{1,2})?$/.test(value.trim())) return null;
  const bps = Math.round(parseFloat(value) * 100);
  return bps >= 0 && bps <= maxBps ? bps : null;
}

const errorText = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback);

export function PlatformFeeSettings({ api }: { api: PlatformFeeApi }) {
  const [config, setConfig] = useState<AdminPlatformConfig | null>(null);
  const [percent, setPercent] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const [email, setEmail] = useState('');
  const [owner, setOwner] = useState<AdminOwnerFee | null>(null);
  const [ownerPercent, setOwnerPercent] = useState('');
  const [ownerError, setOwnerError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getConfig()
      .then((c) => {
        setConfig(c);
        setPercent(String(c.platformFeeBps / 100));
      })
      .catch((err: unknown) => setError(errorText(err, 'Could not load the platform fee.')));
  }, [api]);

  const maxBps = config?.maxPlatformFeeBps ?? 3000;
  const rangeText = `Enter a fee between 0% and ${maxBps / 100}%.`;
  const previewBps = percentToBps(percent, maxBps);

  async function saveFee() {
    setSaved(null);
    const bps = percentToBps(percent, maxBps);
    if (bps === null) {
      setError(rangeText);
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const next = await api.updateFee(bps);
      setConfig(next);
      setSaved(`Saved. New sales use a ${platformFeePercentLabel(next.platformFeeBps)} platform fee.`);
    } catch (err) {
      setError(errorText(err, 'Saving the fee failed.'));
    } finally {
      setSaving(false);
    }
  }

  async function findOwner() {
    setOwnerError(null);
    setOwner(null);
    try {
      const found = await api.findOwnerFee(email.trim());
      setOwner(found);
      setOwnerPercent(found.overrideBps === null ? '' : String(found.overrideBps / 100));
    } catch (err) {
      setOwnerError(errorText(err, 'No coach found with that email.'));
    }
  }

  async function saveOwner(bps: number | null) {
    if (!owner) return;
    setOwnerError(null);
    try {
      const next = await api.setOwnerFee(owner.ownerAccountId, bps);
      setOwner({ ...owner, ...next });
      setOwnerPercent(next.overrideBps === null ? '' : String(next.overrideBps / 100));
    } catch (err) {
      setOwnerError(errorText(err, "Saving the coach's fee failed."));
    }
  }

  function saveOwnerRate() {
    const bps = percentToBps(ownerPercent, maxBps);
    if (bps === null) {
      setOwnerError(rangeText);
      return;
    }
    void saveOwner(bps);
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Platform fee</CardTitle>
          <CardDescription>
            FieldView&apos;s share of each sale. Stripe takes exactly this as the application fee on new checkouts.
            Sales already paid keep the rate they were charged at.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-end gap-3">
            <label className="space-y-1">
              <span className="text-sm font-medium">Fee (%)</span>
              <Input
                type="number"
                inputMode="decimal"
                min={0}
                max={maxBps / 100}
                step={0.01}
                value={percent}
                onChange={(e) => setPercent(e.target.value)}
                className="w-32"
                aria-label="Platform fee percent"
                data-testid="platform-fee-input"
              />
            </label>
            <Button onClick={() => void saveFee()} disabled={saving || !config} data-testid="btn-save-platform-fee">
              {saving ? 'Saving…' : 'Save'}
            </Button>
          </div>

          {error && (
            <p className="text-sm text-destructive" role="alert" data-testid="platform-fee-error">
              {error}
            </p>
          )}
          {saved && (
            <p className="text-sm text-green-700" role="status" data-testid="platform-fee-saved">
              {saved}
            </p>
          )}

          {previewBps !== null && (
            <table className="text-sm w-full max-w-md" aria-label="What a coach keeps">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="font-normal py-1">Sale</th>
                  <th className="font-normal py-1">FieldView</th>
                  <th className="font-normal py-1">Stripe (est.)</th>
                  <th className="font-normal py-1">Coach keeps</th>
                </tr>
              </thead>
              <tbody>
                {EXAMPLE_PRICES.map((cents) => {
                  const parts = split({ chargedCents: cents, feeBps: previewBps });
                  return (
                    <tr key={cents} data-testid={`fee-example-${cents}`}>
                      <td className="py-1">{money(cents)}</td>
                      <td className="py-1">{money(parts.platformFeeCents)}</td>
                      <td className="py-1">{money(parts.processingCents)}</td>
                      <td className="py-1 font-medium">{money(parts.coachNetCents)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Fee for one coach</CardTitle>
          <CardDescription>Give a coach or school their own rate. Clear it to put them back on the platform fee.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-end gap-3">
            <label className="space-y-1 flex-1 max-w-sm">
              <span className="text-sm font-medium">Coach email</span>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-label="Coach email"
                data-testid="owner-fee-email"
              />
            </label>
            <Button variant="outline" onClick={() => void findOwner()} disabled={!email.trim()} data-testid="btn-find-owner-fee">
              Find
            </Button>
          </div>

          {owner && (
            <div className="space-y-3">
              <p className="text-sm" data-testid="owner-fee-result">
                <span className="font-medium">{owner.name ?? owner.contactEmail ?? owner.ownerAccountId}</span>
                {' pays '}
                <span className="font-medium">{platformFeePercentLabel(owner.effectiveBps)}</span>
                {owner.overrideBps === null ? ' (the platform fee).' : ' (their own rate).'}
              </p>
              <div className="flex items-end gap-3">
                <label className="space-y-1">
                  <span className="text-sm font-medium">Their fee (%)</span>
                  <Input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={maxBps / 100}
                    step={0.01}
                    value={ownerPercent}
                    onChange={(e) => setOwnerPercent(e.target.value)}
                    className="w-32"
                    aria-label="Coach fee percent"
                    data-testid="owner-fee-input"
                  />
                </label>
                <Button onClick={saveOwnerRate} data-testid="btn-save-owner-fee">
                  Save rate
                </Button>
                {owner.overrideBps !== null && (
                  <Button variant="ghost" onClick={() => void saveOwner(null)} data-testid="btn-clear-owner-fee">
                    Use platform fee
                  </Button>
                )}
              </div>
            </div>
          )}

          {ownerError && (
            <p className="text-sm text-destructive" role="alert" data-testid="owner-fee-error">
              {ownerError}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
