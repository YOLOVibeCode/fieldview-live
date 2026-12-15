'use client';

/**
 * Owner portal: a team page's season pass. One purchase opens every game until the season ends.
 * Game tickets a parent already bought for the season's games count toward it.
 * Only an Owner changes it; a Manager sees what is set.
 */

import { useEffect, useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiClient, type OwnerSeasonPassSettings } from '@/lib/api-client';

interface Props {
  teamPageId: string;
  teamSlug: string;
  ownerToken: string;
  /** Owners change the pass; Managers only see it. */
  canEdit: boolean;
}

/** `YYYY-MM-DD` in local time, for a date input. */
function toDateInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The start of a local day, or its last second. */
function fromDateInput(value: string, endOfDay: boolean): string | null {
  if (!value) return null;
  const [y, m, d] = value.split('-').map(Number);
  const date = endOfDay ? new Date(y!, m! - 1, d!, 23, 59, 59) : new Date(y!, m! - 1, d!, 0, 0, 0);
  return date.toISOString();
}

const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export function SeasonPassPanel({ teamPageId, teamSlug, ownerToken, canEdit }: Props) {
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState<OwnerSeasonPassSettings | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [price, setPrice] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [label, setLabel] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void apiClient
      .ownerSeasonPass(ownerToken, teamPageId)
      .then((s) => {
        if (cancelled) return;
        setSaved(s);
        setEnabled(s.enabled);
        setPrice(s.priceInCents ? String(s.priceInCents / 100) : '');
        setStart(toDateInput(s.startsAt));
        setEnd(toDateInput(s.endsAt));
        setLabel(s.label ?? '');
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [ownerToken, teamPageId]);

  const onSave = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatus(null);
    const dollars = Number(price);
    const settings: OwnerSeasonPassSettings = {
      enabled,
      priceInCents: price.trim() && Number.isFinite(dollars) ? Math.round(dollars * 100) : null,
      startsAt: fromDateInput(start, false),
      endsAt: fromDateInput(end, true),
      label: label.trim() || null,
    };
    setSaving(true);
    try {
      const result = await apiClient.saveOwnerSeasonPass(ownerToken, teamPageId, settings);
      setSaved(result);
      setStatus(
        result.extendedPasses > 0
          ? `Saved. ${result.extendedPasses} pass${result.extendedPasses === 1 ? '' : 'es'} already sold now run to the new end.`
          : 'Saved.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the season pass.');
    } finally {
      setSaving(false);
    }
  };

  if (!loaded) return null;

  if (!canEdit) {
    return (
      <div className="space-y-1 text-sm" data-testid={`panel-season-pass-${teamSlug}`}>
        <p data-testid={`summary-season-pass-${teamSlug}`}>
          Season pass:{' '}
          {saved?.enabled && saved.priceInCents
            ? `${usd(saved.priceInCents)}, every game through ${toDateInput(saved.endsAt)}`
            : 'not on sale'}
        </p>
        <p className="text-xs text-muted-foreground" data-testid={`note-season-pass-owner-only-${teamSlug}`}>
          Only an owner of this account sets the season pass.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void onSave(e)} className="space-y-3" data-testid={`panel-season-pass-${teamSlug}`}>
      <label className="flex min-h-[44px] items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
          data-testid={`checkbox-season-pass-${teamSlug}`}
        />
        Sell a season pass (every game until the season ends)
      </label>
      <p className="text-xs text-muted-foreground">
        Game tickets a parent already bought for this season&apos;s games count toward the pass. It never costs less
        than $1.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor={`season-price-${teamSlug}`}>Price ($)</Label>
          <Input
            id={`season-price-${teamSlug}`}
            inputMode="decimal"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="50"
            data-testid={`input-season-price-${teamSlug}`}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`season-label-${teamSlug}`}>Name (optional)</Label>
          <Input
            id={`season-label-${teamSlug}`}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="2026–27 Soccer"
            maxLength={80}
            data-testid={`input-season-label-${teamSlug}`}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`season-start-${teamSlug}`}>Season starts</Label>
          <Input
            id={`season-start-${teamSlug}`}
            type="date"
            value={start}
            onChange={(e) => setStart(e.target.value)}
            data-testid={`input-season-start-${teamSlug}`}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`season-end-${teamSlug}`}>Season ends</Label>
          <Input
            id={`season-end-${teamSlug}`}
            type="date"
            value={end}
            onChange={(e) => setEnd(e.target.value)}
            data-testid={`input-season-end-${teamSlug}`}
          />
        </div>
      </div>
      {error && (
        <p role="alert" className="text-xs text-red-600" data-testid={`error-season-pass-${teamSlug}`}>
          {error}
        </p>
      )}
      {status && (
        <p role="status" className="text-xs text-green-700" data-testid={`status-season-pass-${teamSlug}`}>
          {status}
        </p>
      )}
      <Button type="submit" size="sm" disabled={saving} data-testid={`btn-save-season-pass-${teamSlug}`}>
        {saving ? 'Saving…' : 'Save season pass'}
      </Button>
    </form>
  );
}
