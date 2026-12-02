const NETWORK_FAILURE = /network request failed|failed to fetch|fetch failed|timed? ?out/i;

/**
 * Turns a backend error into a sentence a customer can act on. `action` finishes "Couldn't …".
 * Unknown errors keep the original text in brackets so a screenshot is still enough to debug from.
 */
export function friendlyError(error: { message: string }, action: string): Error {
  if (NETWORK_FAILURE.test(error.message)) {
    return new Error(`Couldn't ${action}. Check your internet connection and try again.`);
  }
  return new Error(`Couldn't ${action}. Please try again. (${error.message})`);
}
