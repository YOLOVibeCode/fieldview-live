/**
 * Who owns a team page, and a way to move it to another account.
 *
 * A team page always belongs to one owner account, and that account must have an Owner, so only
 * accounts that have one are offered as a destination.
 */

'use client';

import { useState } from 'react';

import { apiRequest, ApiError } from '../../../lib/api-client';

export interface OwnerAccountChoice {
  id: string;
  name: string;
  contactEmail: string;
  ownerCount: number;
  members: { email: string; level: 'owner' | 'manager' }[];
}

interface OwnerAccountPanelProps {
  streamId: string;
  slug: string;
  currentAccountId: string;
  accounts: OwnerAccountChoice[];
  /** Called after the page has moved, so the list can reload. */
  onMoved: () => void;
  onError: (message: string) => void;
}

export function OwnerAccountPanel({
  streamId,
  slug,
  currentAccountId,
  accounts,
  onMoved,
  onError,
}: OwnerAccountPanelProps) {
  const [targetId, setTargetId] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [moving, setMoving] = useState(false);

  const current = accounts.find((a) => a.id === currentAccountId);
  const target = accounts.find((a) => a.id === targetId);
  const destinations = accounts.filter((a) => a.id !== currentAccountId && a.ownerCount > 0);

  async function move() {
    if (!target) return;
    setMoving(true);
    try {
      await apiRequest(`/api/admin/direct-streams/${streamId}`, {
        method: 'PATCH',
        body: JSON.stringify({ ownerAccountId: target.id }),
      });
      setTargetId('');
      setConfirming(false);
      onMoved();
    } catch (error) {
      onError(error instanceof ApiError ? error.message : 'Failed to move the team page');
    } finally {
      setMoving(false);
    }
  }

  return (
    <div className="mb-4 rounded border border-border bg-card p-4" data-testid={`panel-owner-${slug}`}>
      <p className="text-sm font-medium text-foreground">Owner account</p>
      <p className="text-sm text-foreground" data-testid={`text-owner-account-${slug}`}>
        {current?.name ?? 'Unknown account'}
      </p>
      {current && (
        <ul className="mt-1 text-xs text-muted-foreground" data-testid={`list-owner-members-${slug}`}>
          {current.members.map((m) => (
            <li key={m.email}>
              {m.email} · {m.level === 'owner' ? 'Owner' : 'Manager'}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label htmlFor={`move-owner-${slug}`} className="text-sm text-foreground">
          Move to
        </label>
        <select
          id={`move-owner-${slug}`}
          value={targetId}
          onChange={(e) => {
            setTargetId(e.target.value);
            setConfirming(false);
          }}
          className="rounded border border-border bg-input px-3 py-2 text-foreground"
          data-testid={`dropdown-move-owner-${slug}`}
        >
          <option value="">Choose an account…</option>
          {destinations.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({a.ownerCount} {a.ownerCount === 1 ? 'owner' : 'owners'})
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={!target || confirming}
          onClick={() => setConfirming(true)}
          className="rounded bg-secondary px-3 py-2 text-sm text-secondary-foreground disabled:opacity-50"
          data-testid={`btn-move-owner-${slug}`}
        >
          Move
        </button>
      </div>

      {target && confirming && (
        <div className="mt-3 rounded border border-border p-3" data-testid={`confirm-move-owner-${slug}`}>
          <p className="text-sm text-foreground">
            Move this team page to {target.name}? New sales will be paid to {target.name}.
          </p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              disabled={moving}
              onClick={() => void move()}
              className="rounded bg-primary px-3 py-2 text-sm text-primary-foreground disabled:opacity-50"
              data-testid={`btn-confirm-move-owner-${slug}`}
            >
              {moving ? 'Moving…' : 'Yes, move it'}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="rounded bg-secondary px-3 py-2 text-sm text-secondary-foreground"
              data-testid={`btn-cancel-move-owner-${slug}`}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
