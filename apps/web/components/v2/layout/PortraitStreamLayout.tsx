'use client';

/**
 * PortraitStreamLayout - Mobile portrait layout for live streams
 *
 * Vertical stack: Video → CompactScoreBar → Tabbed Games/Chat/Bookmarks/Plays
 * Eliminates dead space below the video player.
 */

import { useState, type ReactNode } from 'react';

import { Badge } from '@/components/v2/primitives';
import { Scoreboard, type TeamData } from '@/components/v2/scoreboard';
import { CompactScoreBar } from '@/components/v2/scoreboard/CompactScoreBar';
import type { OverlayCrowdsourceProps } from '@/components/v2/scoreboard/overlayCrowdsource';
import { cn } from '@/lib/utils';

export type PortraitTab = 'games' | 'chat' | 'bookmarks' | 'plays';

export interface PortraitStreamLayoutProps {
  /** Video player + overlays (StreamPlayer, status overlays, bookmark controls, paywall) */
  videoSection: ReactNode;

  /** Scoreboard data */
  homeTeam: TeamData;
  awayTeam: TeamData;
  period?: string;
  time?: string;
  sportId?: string;
  scoreboardEnabled: boolean;
  scoreboardEditable: boolean;
  onScoreUpdate?: (team: 'home' | 'away', newScore: number) => void;
  crowdsource?: OverlayCrowdsourceProps;

  /** Chat content (rendered as embedded) */
  chatContent: ReactNode;
  chatMessageCount: number;
  chatEnabled: boolean;

  /** Bookmark panel content (rendered inline) */
  bookmarkContent: ReactNode;
  bookmarkCount: number;
  bookmarksAvailable: boolean;

  /** Play-by-play feed content */
  playsContent?: ReactNode;
  playsAvailable?: boolean;
  playsCount?: number;

  /**
   * The team schedule (or a game page's link back to it). Always mounted, even on another tab,
   * so it can still move parents to the one live game; shown as the Games tab when available.
   */
  gamesContent?: ReactNode;
  gamesAvailable?: boolean;

  /** External tab control (optional - for keyboard shortcut integration) */
  activeTab?: PortraitTab;
  onTabChange?: (tab: PortraitTab) => void;
}

export function PortraitStreamLayout({
  videoSection,
  homeTeam,
  awayTeam,
  period,
  time,
  sportId,
  scoreboardEnabled,
  scoreboardEditable,
  onScoreUpdate,
  crowdsource,
  chatContent,
  chatMessageCount,
  chatEnabled,
  bookmarkContent,
  bookmarkCount,
  bookmarksAvailable,
  playsContent,
  playsAvailable = false,
  playsCount = 0,
  gamesContent,
  gamesAvailable = false,
  activeTab: controlledTab,
  onTabChange,
}: PortraitStreamLayoutProps) {
  const [internalTab, setInternalTab] = useState<PortraitTab>('chat');
  const [scoreboardExpanded, setScoreboardExpanded] = useState(false);

  const requestedTab = controlledTab ?? internalTab;
  const setActiveTab = onTabChange ?? setInternalTab;
  // With nothing on the schedule, a Games tab request falls back to the other tabs.
  const activeTab: PortraitTab = requestedTab === 'games' && !gamesAvailable ? 'chat' : requestedTab;
  const showingGames = activeTab === 'games';

  const showTabs = gamesAvailable || chatEnabled || bookmarksAvailable || playsAvailable;

  return (
    <div className="flex flex-col h-[100dvh] bg-gradient-to-b from-black via-gray-900 to-black">
      {/* Video section — fixed height from aspect ratio */}
      <div className="relative w-full aspect-video shrink-0 bg-black">
        {videoSection}
      </div>

      {/* Compact score bar — always visible when scoreboard enabled */}
      {scoreboardEnabled && (
        <CompactScoreBar
          homeTeam={homeTeam}
          awayTeam={awayTeam}
          period={period}
          time={time}
          sportId={sportId}
          isExpanded={scoreboardExpanded}
          onToggleExpand={() => setScoreboardExpanded(prev => !prev)}
          crowdsource={crowdsource}
        />
      )}

      {/* Expanded scoreboard — animates open/closed */}
      {scoreboardEnabled && (
        <div
          className={cn(
            'overflow-hidden transition-all duration-300 ease-out shrink-0',
            'bg-[var(--fv-color-bg-secondary)]/90 backdrop-blur-md',
            scoreboardExpanded
              ? 'max-h-[min(180px,30vh)] opacity-100 border-b border-[var(--fv-color-border)]'
              : 'max-h-0 opacity-0',
          )}
        >
          <div className="p-3">
            <Scoreboard
              homeTeam={homeTeam}
              awayTeam={awayTeam}
              period={period}
              time={time}
              mode="minimal"
              editable={scoreboardEditable}
              onScoreUpdate={onScoreUpdate}
              data-testid="scoreboard-portrait-expanded"
            />
          </div>
        </div>
      )}

      {/* Tab bar: Games / Chat / Bookmarks / Plays */}
      {showTabs && (
        <div
          className={cn(
            'flex shrink-0 h-11',
            'border-b border-[var(--fv-color-border)]',
            'bg-[var(--fv-color-bg-secondary)]',
          )}
        >
          {gamesAvailable && (
            <button
              type="button"
              onClick={() => setActiveTab('games')}
              className={cn(
                'flex-1 flex items-center justify-center gap-2',
                'text-sm font-medium transition-colors',
                showingGames
                  ? 'text-[var(--fv-color-primary-400,#60A5FA)] border-b-2 border-[var(--fv-color-primary-400,#60A5FA)]'
                  : 'text-[var(--fv-color-text-muted)]',
              )}
              data-testid="portrait-tab-games"
            >
              Games
            </button>
          )}
          {chatEnabled && (
            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              className={cn(
                'flex-1 flex items-center justify-center gap-2',
                'text-sm font-medium transition-colors',
                activeTab === 'chat'
                  ? 'text-[var(--fv-color-primary-400,#60A5FA)] border-b-2 border-[var(--fv-color-primary-400,#60A5FA)]'
                  : 'text-[var(--fv-color-text-muted)]',
              )}
              data-testid="portrait-tab-chat"
            >
              Chat
              {chatMessageCount > 0 && activeTab !== 'chat' && (
                <Badge count={chatMessageCount} max={9} color="primary" />
              )}
            </button>
          )}
          {bookmarksAvailable && (
            <button
              type="button"
              onClick={() => setActiveTab('bookmarks')}
              className={cn(
                'flex-1 flex items-center justify-center gap-2',
                'text-sm font-medium transition-colors',
                activeTab === 'bookmarks'
                  ? 'text-amber-400 border-b-2 border-amber-400'
                  : 'text-[var(--fv-color-text-muted)]',
              )}
              data-testid="portrait-tab-bookmarks"
            >
              Bookmarks
              {bookmarkCount > 0 && activeTab !== 'bookmarks' && (
                <Badge count={bookmarkCount} max={9} color="warning" />
              )}
            </button>
          )}
          {playsAvailable && (
            <button
              type="button"
              onClick={() => setActiveTab('plays')}
              className={cn(
                'flex-1 flex items-center justify-center gap-2',
                'text-sm font-medium transition-colors',
                activeTab === 'plays'
                  ? 'text-green-400 border-b-2 border-green-400'
                  : 'text-[var(--fv-color-text-muted)]',
              )}
              data-testid="portrait-tab-plays"
            >
              Plays
              {playsCount > 0 && activeTab !== 'plays' && (
                <Badge count={playsCount} max={99} color="success" />
              )}
            </button>
          )}
        </div>
      )}

      {/* Games: always mounted, shown only on its tab */}
      {gamesContent !== undefined && (
        <div
          className={cn('flex-1 min-h-0 overflow-y-auto', showingGames ? 'block' : 'hidden')}
          data-testid="portrait-games-panel"
        >
          {gamesContent}
        </div>
      )}

      {/* Tab content — fills remaining space */}
      <div className={cn('flex-1 min-h-0 flex-col', showingGames ? 'hidden' : 'flex')}>
        {showingGames ? null : activeTab === 'chat' && chatEnabled ? (
          chatContent
        ) : activeTab === 'bookmarks' && bookmarksAvailable ? (
          bookmarkContent
        ) : activeTab === 'plays' && playsAvailable ? (
          playsContent
        ) : (
          // Fallback when nothing is enabled
          <div className="flex-1 flex items-center justify-center text-[var(--fv-color-text-muted)] text-sm">
            Stream is live
          </div>
        )}
      </div>

      {/* Safe area bottom spacer */}
      <div className="shrink-0 pb-[env(safe-area-inset-bottom,0px)]" />
    </div>
  );
}
