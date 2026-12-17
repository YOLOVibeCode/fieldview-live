/**
 * ChatInput Component
 * 
 * Message input with send button
 * Mobile-optimized with Enter key support
 * 
 * Usage:
 * ```tsx
 * <ChatInput
 *   onSend={(message) => sendMessage(message)}
 *   placeholder="Type a message..."
 *   disabled={false}
 *   isLoading={false}
 * />
 * ```
 */

'use client';

import { useState, useRef, useEffect } from 'react';
import { Flag } from 'lucide-react';
import { cn } from '@/lib/utils';
import { TouchButton, Icon } from '@/components/v2/primitives';

export interface ChatInputProps {
  /** May return a promise; when it rejects, the text comes back and the reason is shown. */
  onSend: (message: string) => void | Promise<void>;
  placeholder?: string;
  disabled?: boolean;
  isLoading?: boolean;
  maxLength?: number;
  autoFocus?: boolean;
  className?: string;
  onReportClick?: () => void;
  /**
   * A message the server refused because the sign-in had run out. The chat leaves the
   * screen while the page signs the viewer in again, so the page keeps the text and
   * hands it to the new field, which starts with it and says why it was not sent.
   */
  unsentMessage?: string | null;
  /** Called once the field has taken the unsent message, so the page can let go of it. */
  onUnsentMessageShown?: () => void;
}

const SIGNED_OUT_NOTE = 'You were signed out, so this message was not sent. Send it again.';

/**
 * ChatInput Component
 * 
 * Input field for composing and sending messages
 */
export function ChatInput({
  onSend,
  placeholder = 'Type a message...',
  disabled = false,
  isLoading = false,
  maxLength = 240, // the server refuses anything longer
  autoFocus = false,
  className,
  onReportClick,
  unsentMessage,
  onUnsentMessageShown,
}: ChatInputProps) {
  const [message, setMessage] = useState(unsentMessage ?? '');
  const [sendError, setSendError] = useState<string | null>(unsentMessage ? SIGNED_OUT_NOTE : null);
  const inputRef = useRef<HTMLInputElement>(null);

  // The field took the unsent message when it appeared; tell the page once.
  const tookUnsentMessage = useRef(!!unsentMessage);
  useEffect(() => {
    if (!tookUnsentMessage.current) return;
    tookUnsentMessage.current = false;
    onUnsentMessageShown?.();
  }, [onUnsentMessageShown]);
  
  useEffect(() => {
    if (autoFocus && inputRef.current) {
      inputRef.current.focus();
    }
  }, [autoFocus]);
  
  const handleSend = () => {
    const trimmed = message.trim();
    if (trimmed && !disabled && !isLoading) {
      setSendError(null);
      setMessage('');
      inputRef.current?.focus();
      // A message that did not go through must not vanish: put it back and say why.
      void Promise.resolve()
        .then(() => onSend(trimmed))
        .catch((err: unknown) => {
          setMessage((current) => current || trimmed);
          setSendError(err instanceof Error && err.message ? err.message : 'Message not sent. Try again.');
        });
    }
  };
  
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };
  
  return (
    <div
      className={cn(
        'bg-[var(--fv-color-bg-secondary)]',
        'border-t border-[var(--fv-color-border)]',
        className
      )}
    >
    {sendError && (
      <p
        role="alert"
        data-testid="error-chat-send"
        className="px-4 pt-2 text-xs text-red-400 break-words"
      >
        {sendError}
      </p>
    )}
    <div
      data-testid="chat-input"
      className="flex items-center gap-2 p-3"
    >
      {onReportClick && (
        <TouchButton
          type="button"
          onClick={onReportClick}
          disabled={disabled}
          variant="secondary"
          size="sm"
          aria-label="Report a highlight"
          data-testid="btn-report-event"
        >
          <Flag className="h-4 w-4" />
        </TouchButton>
      )}

      {/* Input Field */}
      <input
        ref={inputRef}
        type="text"
        value={message}
        onChange={(e) => {
          setMessage(e.target.value);
          if (sendError) setSendError(null);
        }}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        disabled={disabled || isLoading}
        maxLength={maxLength}
        aria-label="Message input"
        data-testid="input-chat-message"
        className={cn(
          'flex-1 h-10 px-4 rounded-full',
          'bg-[var(--fv-color-bg-elevated)]',
          'border border-[var(--fv-color-border)]',
          'text-[var(--fv-color-text-primary)]',
          'placeholder:text-[var(--fv-color-text-muted)]',
          'focus:outline-none focus:ring-2 focus:ring-[var(--fv-color-primary-500)]',
          'disabled:opacity-50 disabled:cursor-not-allowed',
          'transition-all duration-[var(--fv-duration-fast)]'
        )}
      />
      
      {/* Send Button */}
      <TouchButton
        onClick={handleSend}
        disabled={!message.trim() || disabled || isLoading}
        loading={isLoading}
        variant="primary"
        size="sm"
        aria-label="Send message"
        data-testid="btn-send-message"
        haptic
      >
        {!isLoading && <Icon name="chevron-right" size="md" />}
      </TouchButton>
    </div>
    </div>
  );
}

