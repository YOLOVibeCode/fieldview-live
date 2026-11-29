/**
 * Games under one team page: list plus Add game (opponent, kickoff, home/away).
 */

'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';

import { DirectStreamLink } from '@/components/DirectStreamLink';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiClient, type OwnerGameSummary } from '@/lib/api-client';

export interface TeamGamesPanelProps {
  teamPageId: string;
  teamSlug: string;
  ownerToken: string;
}

export function TeamGamesPanel({ teamPageId, teamSlug, ownerToken }: TeamGamesPanelProps) {
  const [games, setGames] = useState<OwnerGameSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opponent, setOpponent] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [home, setHome] = useState(true);
  const [saving, setSaving] = useState(false);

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

  async function handleAdd(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiClient.createOwnerTeamGame(ownerToken, teamPageId, {
        opponent: opponent.trim(),
        startsAt: new Date(startsAt).toISOString(),
        home,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      setOpponent('');
      setStartsAt('');
      setHome(true);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add game');
    } finally {
      setSaving(false);
    }
  }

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
      {games && games.length > 0 && (
        <ul className="space-y-2" data-testid={`list-team-games-${teamSlug}`}>
          {games.map((game) => (
            <li
              key={game.id}
              className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between"
              data-testid={`row-game-${game.eventSlug}`}
            >
              <span className="text-sm">{game.title}</span>
              <DirectStreamLink slug={`${teamSlug}/${game.eventSlug}`} />
            </li>
          ))}
        </ul>
      )}

      <form
        className="grid grid-cols-1 gap-3 md:grid-cols-4 items-end"
        onSubmit={(e) => void handleAdd(e)}
        data-testid={`form-add-game-${teamSlug}`}
      >
        <div className="space-y-1">
          <Label htmlFor={`opponent-${teamSlug}`}>Opponent</Label>
          <Input
            id={`opponent-${teamSlug}`}
            data-testid={`input-opponent-${teamSlug}`}
            value={opponent}
            onChange={(e) => setOpponent(e.target.value)}
            required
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
          <Label htmlFor={`side-${teamSlug}`}>Home or away</Label>
          <select
            id={`side-${teamSlug}`}
            data-testid={`dropdown-side-${teamSlug}`}
            className="w-full border rounded px-2 py-2 text-sm bg-background"
            value={home ? 'home' : 'away'}
            onChange={(e) => setHome(e.target.value === 'home')}
          >
            <option value="home">Home</option>
            <option value="away">Away</option>
          </select>
        </div>
        <Button
          type="submit"
          data-testid={`btn-add-game-${teamSlug}`}
          data-loading={saving}
          disabled={saving || !opponent.trim() || !startsAt}
        >
          {saving ? 'Adding…' : 'Add game'}
        </Button>
      </form>
    </div>
  );
}
