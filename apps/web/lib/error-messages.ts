import { ApiError } from './api-client';

const ERROR_MESSAGES: Record<string, string> = {
  NETWORK_ERROR: 'Unable to connect. Please check your internet connection.',
  UNAUTHORIZED: 'Please sign in to continue.',
  FORBIDDEN: "You don't have permission for this action.",
  NOT_FOUND: 'The requested resource was not found.',
  BAD_REQUEST: 'Something was wrong with the request. Please check your input.',
  CONFLICT: 'This resource already exists.',
  RATE_LIMIT: 'Too many requests. Please wait a moment and try again.',
  INTERNAL_ERROR: 'Something went wrong on our end. Please try again.',
  UNKNOWN_ERROR: 'An unexpected error occurred. Please try again.',
};

const STATUS_MESSAGES: Record<number, string> = {
  0: 'Unable to connect. Please check your internet connection.',
  400: 'Invalid request. Please check your input.',
  401: 'Please sign in to continue.',
  403: "You don't have permission for this action.",
  404: 'Not found.',
  409: 'This already exists.',
  429: 'Too many requests. Please wait a moment.',
  500: 'Something went wrong. Please try again.',
  502: 'Server temporarily unavailable. Please try again.',
  503: 'Service temporarily unavailable. Please try again.',
};

/** Admin panel unlock: keep API password / not-found text instead of generic 401/404 copy. */
export function getUnlockAdminMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return error.message && error.message !== 'An error occurred'
        ? error.message
        : 'Invalid password';
    }
    if (error.status === 404) {
      return error.message && error.message !== 'An error occurred'
        ? error.message
        : 'Stream not found';
    }
  }
  return getUserFriendlyMessage(error);
}

export function getUserFriendlyMessage(error: unknown): string {
  if (error instanceof ApiError) {
    // Prefer explicit API strings (e.g. `{ error: "Stream not found" }`) over generic UNKNOWN copy.
    if (
      error.code === 'UNKNOWN_ERROR' &&
      error.message &&
      error.message !== 'An error occurred' &&
      error.message !== 'Unknown error'
    ) {
      return error.message;
    }
    return ERROR_MESSAGES[error.code] || STATUS_MESSAGES[error.status] || error.message;
  }
  if (error instanceof Error) {
    if (error.message === 'Failed to fetch') {
      return STATUS_MESSAGES[0];
    }
    return error.message;
  }
  return 'An unexpected error occurred.';
}

/**
 * For chat, the scoreboard and joining: the server says exactly why it refused
 * ("Enter your name to take part.", "Chat is turned off for this game."), and that
 * is what the viewer needs to read. Other failures keep the general wording.
 */
export function getParticipationMessage(error: unknown): string {
  if (
    error instanceof ApiError &&
    error.status >= 400 &&
    error.status < 500 &&
    error.status !== 429 &&
    error.message &&
    error.message !== 'An error occurred' &&
    error.message !== 'Unknown error' &&
    error.message !== 'Validation failed'
  ) {
    return error.message;
  }
  return getUserFriendlyMessage(error);
}

/** The HTTP status behind an error from the API, or from a transport that kept it. */
export function errorStatus(error: unknown): number | null {
  if (error instanceof ApiError) return error.status;
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : null;
}
