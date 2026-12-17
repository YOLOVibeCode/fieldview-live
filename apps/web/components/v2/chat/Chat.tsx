/**
 * Chat Component
 * 
 * Main chat component orchestrating message list and input
 * Supports multiple display modes
 * 
 * Usage:
 * ```tsx
 * <Chat
 *   mode="floating"
 *   title="Live Chat"
 *   messages={messages}
 *   currentUserId="user-123"
 *   onSend={(message) => sendMessage(message)}
 *   isLoading={false}
 *   disabled={false}
 * />
 * ```
 */

'use client';

import { cn } from '@/lib/utils';
import { ChatMessageList, type ChatMessageData } from './ChatMessageList';
import { ChatInput } from './ChatInput';
import { ReportEventSheet } from './ReportEventSheet';
import { useState } from 'react';

export interface ChatReportingConfig {
  sportId: string;
  homeTeamName: string;
  awayTeamName: string;
  viewerId?: string;
  isProducer?: boolean;
  onReport: (eventTypeId: string, team?: 'home' | 'away', detail?: ReportDetail) => void;
  onConfirmEvent: (eventId: string) => void;
  onResolveEvent?: (eventId: string, action: 'confirm' | 'reject') => void;
}

export interface ReportDetail {
  jerseyNumber?: number;
  detail?: string;
  detailValue?: number;
  note?: string;
  filmTimeSeconds?: number;
}

export interface ChatProps {
  messages: ChatMessageData[];
  onSend: (message: string) => void | Promise<void>;
  currentUserId?: string;
  mode?: 'floating' | 'sidebar' | 'embedded';
  title?: string;
  isLoading?: boolean;
  disabled?: boolean;
  emptyMessage?: string;
  variant?: 'default' | 'compact' | 'twitch';
  className?: string;
  'data-testid'?: string;
  reporting?: ChatReportingConfig;
  /** Hide scoring/period event cards (shown in the Plays tab instead) */
  hideScoringEvents?: boolean;
  /** A message refused because the sign-in ran out, handed back to the message field (see ChatInput). */
  unsentMessage?: string | null;
  onUnsentMessageShown?: () => void;
}

/**
 * Chat Component
 * 
 * Complete chat interface with message list and input
 */
export function Chat({
  messages,
  onSend,
  currentUserId,
  mode = 'embedded',
  title = 'Chat',
  isLoading = false,
  disabled = false,
  emptyMessage,
  variant = 'default',
  className,
  'data-testid': dataTestId,
  reporting,
  hideScoringEvents = false,
  unsentMessage,
  onUnsentMessageShown,
}: ChatProps) {
  const [reportOpen, setReportOpen] = useState(false);
  return (
    <div
      role="region"
      aria-label="Chat"
      data-testid={dataTestId || 'chat'}
      className={cn(
        // Base styles
        'flex flex-col',
        'bg-[var(--fv-color-bg-primary)]',
        
        // Mode-specific styles
        mode === 'floating' && 'floating rounded-xl shadow-lg border border-[var(--fv-color-border)]',
        mode === 'sidebar' && 'sidebar h-full',
        mode === 'embedded' && 'embedded h-full',
        
        className
      )}
    >
      {/* Header (optional) */}
      {title && (
        <div
          className={cn(
            'shrink-0 px-4 py-3',
            'border-b border-[var(--fv-color-border)]',
            'bg-[var(--fv-color-bg-secondary)]'
          )}
        >
          <h3 className="text-lg font-semibold text-[var(--fv-color-text-primary)]">
            {title}
          </h3>
        </div>
      )}
      
      {/* Message List */}
      <ChatMessageList
        messages={messages}
        currentUserId={currentUserId}
        isLoading={isLoading}
        emptyMessage={emptyMessage}
        variant={variant}
        viewerId={reporting?.viewerId}
        isProducer={reporting?.isProducer}
        onConfirmEvent={reporting?.onConfirmEvent}
        onResolveEvent={reporting?.onResolveEvent}
        hideScoringEvents={hideScoringEvents}
      />
      
      {/* Input */}
      <div className="shrink-0">
        <ChatInput
          onSend={onSend}
          disabled={disabled}
          isLoading={isLoading}
          onReportClick={reporting ? () => setReportOpen(true) : undefined}
          unsentMessage={unsentMessage}
          onUnsentMessageShown={onUnsentMessageShown}
        />
      </div>
      {reporting && (
        <ReportEventSheet
          isOpen={reportOpen}
          onClose={() => setReportOpen(false)}
          sportId={reporting.sportId}
          homeTeamName={reporting.homeTeamName}
          awayTeamName={reporting.awayTeamName}
          onReport={reporting.onReport}
          category="hype"
        />
      )}
    </div>
  );
}

