import { EventEmitter } from 'node:events';

import { describe, expect, it, vi } from 'vitest';

import { installProcessSafetyNet } from '../process-safety-net';

function installed() {
  const source = new EventEmitter();
  const error = vi.fn();
  installProcessSafetyNet(source, { error });
  return { source, error };
}

describe('installProcessSafetyNet', () => {
  it('logs an unhandled rejection with the error under the key pino serializes', () => {
    const { source, error } = installed();
    const reason = new Error('lookup failed');

    source.emit('unhandledRejection', reason, Promise.resolve());

    expect(error).toHaveBeenCalledTimes(1);
    const [fields, message] = error.mock.calls[0] as [Record<string, unknown>, string];
    expect(fields).toEqual({ err: reason });
    expect(message).toMatch(/unhandled promise rejection/i);
  });

  it.each([
    ['a string', 'plain text'],
    ['undefined', undefined],
    ['an object', { code: 'E_NOPE' }],
  ])('logs a rejection whose reason is %s', (_label, reason) => {
    const { source, error } = installed();

    source.emit('unhandledRejection', reason, Promise.resolve());

    expect(error).toHaveBeenCalledWith({ err: reason }, expect.stringMatching(/unhandled promise rejection/i));
  });

  it('does not throw when the logger itself throws', () => {
    const source = new EventEmitter();
    installProcessSafetyNet(source, {
      error: () => {
        throw new Error('log transport is down');
      },
    });

    expect(() => source.emit('unhandledRejection', new Error('x'), Promise.resolve())).not.toThrow();
  });

  it('registers one listener per source, however many times it is called', () => {
    const source = new EventEmitter();
    const error = vi.fn();

    installProcessSafetyNet(source, { error });
    installProcessSafetyNet(source, { error });

    expect(source.listenerCount('unhandledRejection')).toBe(1);
    source.emit('unhandledRejection', new Error('once'), Promise.resolve());
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('listens only for unhandled rejections and leaves uncaught exceptions to Node', () => {
    const { source } = installed();

    expect(source.eventNames()).toEqual(['unhandledRejection']);
  });
});
