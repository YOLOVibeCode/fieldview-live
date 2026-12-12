/**
 * Games under one team page: the schedule (upcoming first, past ones tucked away) and a form to
 * add or change a game: opponent, start and end, home or away, stream link, and both sides' colors.
 */

'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';

import { DirectStreamLink } from '@/components/DirectStreamLink';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiClient, type OwnerGameInput, type OwnerGameSummary } from '@/lib/api-client';

export interface TeamGamesPanelProps {
  teamPageId: string;
  teamSlug: string;
  ownerToken: string;
}

/** Without an end time a game counts as on for this long (the server uses the same rule). */
const DEFAULT_GAME_LENGTH_MS = 3 * 60 * 60 * 1000;

function endOf(game: OwnerGameSummary): number | null {
  if (game.scheduledEndAt) return Date.parse(game.scheduledEndAt);
  if (game.scheduledStartAt) return Date.parse(game.scheduledStartAt) + DEFAULT_GAME_LENGTH_MS;
  return null;
}

function isPast(game: OwnerGameSummary, now: number): boolean {
  const end = endOf(game);
  return end !== null && end <= now;
}

function startOf(game: OwnerGameSummary): number {
  return game.scheduledStartAt ? Date.parse(game.scheduledStartAt) : Number.MAX_SAFE_INTEGER;
}

/** An ISO time as the value of a datetime-local input (the viewer's own time zone). */
function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const DEFAULT_COLORS = { homeColor: '#003366', homeAccent: '#ffcc00', awayColor: '#cc0000', awayAccent: '#ffffff' };

export function TeamGamesPanel({ teamPageId, teamSlug, ownerToken }: TeamGamesPanelProps) {
  const [games, setGames] = useState<OwnerGameSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showPast, setShowPast] = useState(false);

  // The form: adding when editingId is null, otherwise changing that game.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [opponent, setOpponent] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [side, setSide] = useState<'home' | 'away' | 'keep'>('home');
  const [streamUrl, setStreamUrl] = useState('');
  const [setColors, setSetColors] = useState(false);
  const [colors, setColorValues] = useState(DEFAULT_COLORS);
  const [saving, setSaving] = useState(false);
  const [cancelingId, setCancelingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { games: rows } = await apiClient.ownerTeamGames(ownerToken, teamPageId);
      setGames(rows);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load games');
    }
  }, [ownerToken, teamPageId]);

  useEffect(() => {
    void load();
  }, [load]);

  function resetForm() {
    setEditingId(null);
    setOpponent('');
    setStartsAt('');
    setEndsAt('');
    setSide('home');
    setStreamUrl('');
    setSetColors(false);
    setColorValues(DEFAULT_COLORS);
  }

  function startEdit(game: OwnerGameSummary) {
    setEditingId(game.id);
    setOpponent('');
    setStartsAt(toLocalInput(game.scheduledStartAt));
    setEndsAt(toLocalInput(game.scheduledEndAt));
    setSide('keep');
    setStreamUrl(game.streamUrl ?? '');
    const hasColors = Boolean(
      game.scoreboardHomeColor || game.scoreboardHomeAccentColor || game.scoreboardAwayColor || game.scoreboardAwayAccentColor
    );
    setSetColors(hasColors);
    setColorValues({
      homeColor: game.scoreboardHomeColor ?? DEFAULT_COLORS.homeColor,
      homeAccent: game.scoreboardHomeAccentColor ?? DEFAULT_COLORS.homeAccent,
      awayColor: game.scoreboardAwayColor ?? DEFAULT_COLORS.awayColor,
      awayAccent: game.scoreboardAwayAccentColor ?? DEFAULT_COLORS.awayAccent,
    });
    setError(null);
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const body: OwnerGameInput = {
        startsAt: new Date(startsAt).toISOString(),
        endsAt: endsAt ? new Date(endsAt).toISOString() : null,
        streamUrl: streamUrl.trim() || null,
      };
      if (opponent.trim()) body.opponent = opponent.trim();
      if (side !== 'keep') body.home = side === 'home';
      if (setColors) Object.assign(body, colors);

      if (editingId) {
        await apiClient.updateOwnerTeamGame(ownerToken, teamPageId, editingId, body);
      } else {
        await apiClient.createOwnerTeamGame(ownerToken, teamPageId, {
          ...body,
          startsAt: new Date(startsAt).toISOString(),
          opponent: opponent.trim(),
          home: side === 'home',
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        });
      }
      resetForm();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : editingId ? 'Could not save game' : 'Could not add game');
    } finally {
      setSaving(false);
    }
  }

  async function confirmCancel(gameId: string) {
    setError(null);
    try {
      await apiClient.cancelOwnerTeamGame(ownerToken, teamPageId, gameId);
      setCancelingId(null);
      if (editingId === gameId) resetForm();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not cancel game');
    }
  }

  const now = Date.now();
  const upcoming = (games ?? []).filter((g) => !isPast(g, now)).sort((a, b) => startOf(a) - startOf(b));
  const past = (games ?? []).filter((g) => isPast(g, now)).sort((a, b) => startOf(b) - startOf(a));

  function renderRow(game: OwnerGameSummary) {
    return (
      <li key={game.id} className="space-y-1" data-testid={`row-game-${game.eventSlug}`}>
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-sm">
            {game.title}
            {game.scheduledStartAt && (
              <span className="ml-2 text-xs text-muted-foreground">{new Date(game.scheduledStartAt).toLocaleString()}</span>
            )}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <DirectStreamLink slug={`${teamSlug}/${game.eventSlug}`} />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid={`btn-edit-game-${game.eventSlug}`}
              onClick={() => startEdit(game)}
            >
              Edit
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid={`btn-cancel-game-${game.eventSlug}`}
              onClick={() => setCancelingId(game.id)}
            >
              Cancel game
            </Button>
          </div>
        </div>
        {cancelingId === game.id && (
          <div className="rounded border p-2 text-xs" data-testid={`confirm-cancel-game-${game.eventSlug}`}>
            <p>Take {game.title} off the schedule? Its page stops being listed.</p>
            <div className="mt-1 flex gap-2">
              <Button
                type="button"
                size="sm"
                data-testid={`btn-confirm-cancel-game-${game.eventSlug}`}
                onClick={() => void confirmCancel(game.id)}
              >
                Yes, cancel it
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                data-testid={`btn-keep-game-${game.eventSlug}`}
                onClick={() => setCancelingId(null)}
              >
                Keep it
              </Button>
            </div>
          </div>
        )}
      </li>
    );
  }

  const colorField = (key: keyof typeof DEFAULT_COLORS, label: string, testId: string) => (
    <div className="space-y-1">
      <Label htmlFor={`${testId}-${teamSlug}`}>{label}</Label>
      <Input
        id={`${testId}-${teamSlug}`}
        data-testid={`${testId}-${teamSlug}`}
        type="color"
        value={colors[key]}
        onChange={(e) => setColorValues((c) => ({ ...c, [key]: e.target.value }))}
      />
    </div>
  );

  return (
    <div className="space-y-3" data-testid={`card-team-games-${teamSlug}`}>
      <h3 className="text-sm font-medium">Games</h3>
      {error && (
        <p role="alert" data-testid={`error-team-games-${teamSlug}`} className="text-xs text-red-600">
          {error}
        </p>
      )}
      {games === null && !error && (
        <p data-testid={`loading-team-games-${teamSlug}`} className="text-xs text-muted-foreground">
          Loading games…
        </p>
      )}
      {games && games.length === 0 && (
        <p data-testid={`empty-team-games-${teamSlug}`} className="text-xs text-muted-foreground">
          No games yet. Add the next opponent and kickoff.
        </p>
      )}
      {upcoming.length > 0 && (
        <ul className="space-y-2" data-testid={`list-team-games-${teamSlug}`}>
          {upcoming.map(renderRow)}
        </ul>
      )}
      {past.length > 0 && (
        <div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid={`btn-toggle-past-games-${teamSlug}`}
            onClick={() => setShowPast((v) => !v)}
          >
            {showPast ? 'Hide past games' : `Past games (${past.length})`}
          </Button>
          {showPast && (
            <ul className="mt-2 space-y-2" data-testid={`list-past-games-${teamSlug}`}>
              {past.map(renderRow)}
            </ul>
          )}
        </div>
      )}

      <form
        className="grid grid-cols-1 gap-3 md:grid-cols-4 items-end"
        onSubmit={(e) => void handleSave(e)}
        data-testid={`form-add-game-${teamSlug}`}
      >
        {editingId && (
          <p className="md:col-span-4 text-xs text-muted-foreground" data-testid={`notice-editing-game-${teamSlug}`}>
            Changing a game. Leave the opponent blank, or home or away on "Keep", to leave them as they are.
          </p>
        )}
        <div className="space-y-1">
          <Label htmlFor={`opponent-${teamSlug}`}>Opponent</Label>
          <Input
            id={`opponent-${teamSlug}`}
            data-testid={`input-opponent-${teamSlug}`}
            value={opponent}
            onChange={(e) => setOpponent(e.target.value)}
            required={!editingId}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`kickoff-${teamSlug}`}>Date and time</Label>
          <Input
            id={`kickoff-${teamSlug}`}
            data-testid={`input-kickoff-${teamSlug}`}
            type="datetime-local"
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
            required
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`ends-${teamSlug}`}>Ends (optional)</Label>
          <Input
            id={`ends-${teamSlug}`}
            data-testid={`input-ends-${teamSlug}`}
            type="datetime-local"
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`side-${teamSlug}`}>Home or away</Label>
          <select
            id={`side-${teamSlug}`}
            data-testid={`dropdown-side-${teamSlug}`}
            className="w-full border rounded px-2 py-2 text-sm bg-background"
            value={side}
            onChange={(e) => setSide(e.target.value as 'home' | 'away' | 'keep')}
          >
            {editingId && <option value="keep">Keep</option>}
            <option value="home">Home</option>
            <option value="away">Away</option>
          </select>
        </div>
        <div className="space-y-1 md:col-span-4">
          <Label htmlFor={`stream-url-${teamSlug}`}>Stream link (optional)</Label>
          <Input
            id={`stream-url-${teamSlug}`}
            data-testid={`input-stream-url-${teamSlug}`}
            type="url"
            placeholder="https://…"
            value={streamUrl}
            onChange={(e) => setStreamUrl(e.target.value)}
          />
        </div>
        <label className="flex items-center gap-2 text-sm md:col-span-4">
          <input
            type="checkbox"
            data-testid={`checkbox-colors-${teamSlug}`}
            checked={setColors}
            onChange={(e) => setSetColors(e.target.checked)}
          />
          Set colors for this game
        </label>
        {setColors && (
          <>
            {colorField('homeColor', 'Home color', 'input-home-color')}
            {colorField('homeAccent', 'Home accent', 'input-home-accent')}
            {colorField('awayColor', 'Away color', 'input-away-color')}
            {colorField('awayAccent', 'Away accent', 'input-away-accent')}
          </>
        )}
        <div className="flex gap-2 md:col-span-4">
          <Button
            type="submit"
            data-testid={`btn-add-game-${teamSlug}`}
            data-loading={saving}
            disabled={saving || (!editingId && !opponent.trim()) || !startsAt}
          >
            {saving ? 'Saving…' : editingId ? 'Save game' : 'Add game'}
          </Button>
          {editingId && (
            <Button type="button" variant="ghost" data-testid={`btn-cancel-edit-${teamSlug}`} onClick={resetForm}>
              Stop editing
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
