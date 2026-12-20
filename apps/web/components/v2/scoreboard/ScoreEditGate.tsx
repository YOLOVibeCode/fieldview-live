'use client';

/**
 * Lets the page hold a score edit until something else has happened first
 * (a signed-out fan is asked for a name before the number opens for editing).
 *
 * The page provides a function; every score control asks it when tapped.
 * It returns false to keep the control shut. With no provider, edits open as usual.
 */

import { createContext, useContext } from 'react';

export const ScoreEditGate = createContext<(() => boolean) | null>(null);

const open = () => true;

export function useScoreEditGate(): () => boolean {
  return useContext(ScoreEditGate) ?? open;
}
