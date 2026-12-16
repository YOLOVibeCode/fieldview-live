'use client';

import { useState, useEffect, FormEvent } from 'react';
import { InlineError } from '../InlineError';
import { savedGuestName, saveGuestName } from '@/lib/guest-name';

export interface GuestNamePromptProps {
  slug: string;
  /** Joins under the name. May reject with an Error whose message is shown under the field. */
  onSubmit: (name: string) => void | Promise<void>;
  /** A problem from an earlier try (a refused saved name, no connection). */
  error?: string | null;
  submitLabel?: string;
  'data-testid'?: string;
}

/**
 * "What should we call you?": the one field a guest fills in to take part when
 * the coach allows joining with just a name.
 */
export function GuestNamePrompt({
  slug,
  onSubmit,
  error: outsideError = null,
  submitLabel = 'Join Chat',
  'data-testid': dataTestId,
}: GuestNamePromptProps) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Pre-fill from the name used before on this page or this device
  useEffect(() => {
    const cached = savedGuestName(slug);
    if (cached) {
      setName(cached);
    }
  }, [slug]);

  useEffect(() => {
    if (outsideError) setError(outsideError);
  }, [outsideError]);

  const validate = (value: string): string | null => {
    const trimmed = value.trim();
    if (!trimmed) {
      return 'Name is required';
    }
    if (trimmed.length > 30) {
      return 'Name must be 30 characters or less';
    }
    return null;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const validationError = validate(name);
    if (validationError) {
      setError(validationError);
      return;
    }

    const trimmedName = name.trim();
    saveGuestName(slug, trimmedName);

    setIsSubmitting(true);
    try {
      await onSubmit(trimmedName);
    } catch (err) {
      // The prompt stays up with the reason, so the guest can try another name.
      setError(err instanceof Error && err.message ? err.message : 'Could not join. Try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleChange = (value: string) => {
    setName(value);
    // Clear error when user types
    if (error) {
      setError(null);
    }
  };

  const inputId = `guest-name-input-${slug}`;

  return (
    <div
      className="max-w-md mx-auto p-6 rounded-lg border border-border bg-card text-card-foreground shadow-md"
    >
      <form data-testid={dataTestId || 'form-guest-name'} onSubmit={handleSubmit}>
        <div className="mb-4">
          <label
            htmlFor={inputId}
            className="block text-sm font-medium text-foreground mb-2"
          >
            What should we call you?
          </label>
          
          <input
            id={inputId}
            data-testid="input-guest-name"
            type="text"
            value={name}
            onChange={(e) => handleChange(e.target.value)}
            placeholder="Enter your name"
            maxLength={50}
            autoComplete="nickname"
            className="w-full px-3 py-2 border border-border bg-background text-foreground rounded-md focus:outline-none focus:ring-2 focus:ring-ring"
            aria-describedby={error ? 'error-guest-name' : undefined}
            aria-invalid={!!error}
            autoFocus
          />

          {error && (
            <div className="mt-2">
              <InlineError message={error} data-testid="error-guest-name" />
            </div>
          )}
        </div>

        <button
          type="submit"
          data-testid="btn-join-chat"
          disabled={isSubmitting}
          className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-medium py-2 px-4 rounded-md transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {isSubmitting ? 'Joining…' : submitLabel}
        </button>
      </form>
    </div>
  );
}
