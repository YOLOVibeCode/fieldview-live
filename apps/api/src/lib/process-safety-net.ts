/**
 * Process safety net.
 *
 * Node ends the process when a promise rejects and nothing is listening for it. Several route
 * handlers run detached (`void (async () => { try { ... } catch (e) { next(e) } })()`), so a
 * throw inside one of those catch blocks has no caller to land on. Without a net that stops the
 * API for every viewer at once instead of failing the one request.
 *
 * With the net the rejection is logged, with its message and stack, and the process keeps
 * serving. The one request that threw gets no answer and times out on the client. Sentry's own
 * handler behaves the same way once SENTRY_DSN is set; this gives the same behavior without one.
 *
 * Uncaught exceptions keep Node's default (log and exit): after one, the process state is unknown.
 */

/** The part of `process` this needs, so a test can hand it a plain EventEmitter. */
export interface RejectionSource {
  on(event: 'unhandledRejection', listener: (reason: unknown, promise: Promise<unknown>) => void): unknown;
}

/** The part of the logger this needs. */
export interface ErrorSink {
  error(fields: Record<string, unknown>, message: string): void;
}

const installed = new WeakSet<object>();

export function installProcessSafetyNet(source: RejectionSource, log: ErrorSink): void {
  if (installed.has(source)) return;
  installed.add(source);

  source.on('unhandledRejection', (reason) => {
    try {
      // `err` is the key pino serializes with message and stack; under `error` an Error prints as `{}`.
      log.error({ err: reason }, 'Unhandled promise rejection: the process keeps serving; one request got no answer');
    } catch {
      // Logging must never be what ends the process.
    }
  });
}
