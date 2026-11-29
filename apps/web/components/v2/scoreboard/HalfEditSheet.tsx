/**
 * HalfEditSheet — sideline picks the period from the sport catalog.
 * Choosing a half does not move the match clock.
 */

'use client';

import { useState } from 'react';
import { sportRegistry } from '@fieldview/data-model';
import { BottomSheet, TouchButton } from '@/components/v2/primitives';

export interface HalfEditSheetProps {
  isOpen: boolean;
  sportId: string;
  onSave: (period: number) => void | Promise<void>;
  onClose: () => void;
}

function halfOptions(sportId: string): { period: number; label: string }[] {
  const sport = sportRegistry.getSport(sportId);
  const total = sport.periods.count + 1;
  return Array.from({ length: total }, (_, index) => {
    const period = index + 1;
    return { period, label: sport.periods.labelFor(period) };
  });
}

export function HalfEditSheet({ isOpen, sportId, onSave, onClose }: HalfEditSheetProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const options = halfOptions(sportId);

  const choose = async (period: number) => {
    try {
      setIsLoading(true);
      setError(null);
      await onSave(period);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to change the half');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      snapPoints={[0.5]}
      initialSnap={0}
      enableDrag
      enableBackdrop
      aria-labelledby="half-edit-title"
    >
      <div className="space-y-4" data-testid="sheet-change-half">
        <div className="text-center">
          <h2 id="half-edit-title" className="text-2xl font-bold text-[var(--fv-color-text-primary)]">
            Change the half
          </h2>
          <p className="text-sm text-[var(--fv-color-text-secondary)] mt-1">
            Pick the period. The clock keeps running.
          </p>
        </div>

        <div className="grid gap-2">
          {options.map((option) => (
            <TouchButton
              key={option.period}
              type="button"
              variant="secondary"
              data-testid={`btn-half-${option.period}`}
              disabled={isLoading}
              onClick={() => choose(option.period)}
            >
              {option.label}
            </TouchButton>
          ))}
        </div>

        {error && (
          <p data-testid="error-half" role="alert" className="text-sm text-red-600 text-center">{error}</p>
        )}

        <TouchButton type="button" variant="ghost" onClick={onClose} disabled={isLoading} data-testid="btn-cancel-half">
          Cancel
        </TouchButton>
      </div>
    </BottomSheet>
  );
}
