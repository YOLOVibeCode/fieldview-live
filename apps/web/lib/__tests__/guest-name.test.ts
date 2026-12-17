import { beforeEach, describe, expect, it } from 'vitest';

import { forgetGuestName, guestEmail, isGuestEmail, savedGuestName, saveGuestName } from '../guest-name';

describe('guest-name', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      writable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      },
    });
  });

  it('has no name until one is saved', () => {
    expect(savedGuestName('tchs/varsity')).toBeNull();
  });

  it('offers the name used on one game on the next game too', () => {
    saveGuestName('tchs/varsity', '  Pat  ');
    expect(savedGuestName('tchs/varsity')).toBe('Pat');
    expect(savedGuestName('tchs/jv')).toBe('Pat');
    expect(savedGuestName('other-team')).toBe('Pat');
  });

  it('prefers the name chosen on this page', () => {
    saveGuestName('tchs/varsity', 'Pat');
    saveGuestName('tchs/jv', 'Coach Dad');
    expect(savedGuestName('tchs/varsity')).toBe('Pat');
    expect(savedGuestName('tchs/jv')).toBe('Coach Dad');
  });

  it('reads the key older versions wrote', () => {
    localStorage.setItem('fieldview_guest_name_tchs', 'Old Name');
    expect(savedGuestName('tchs')).toBe('Old Name');
  });

  it('forgets a name the server refused', () => {
    saveGuestName('tchs', 'Admin');
    forgetGuestName('tchs');
    expect(savedGuestName('tchs')).toBeNull();
  });

  it('ignores an empty name', () => {
    saveGuestName('tchs', '   ');
    expect(savedGuestName('tchs')).toBeNull();
  });

  it('knows the made-up address of a name-only guest from a real one', () => {
    expect(guestEmail('6f1c2d3e')).toBe('anon-6f1c2d3e@guest.fieldview.live');
    expect(isGuestEmail(guestEmail('6f1c2d3e'))).toBe(true);
    expect(isGuestEmail('ANON-6F1C@Guest.FieldView.Live')).toBe(true);
    expect(isGuestEmail('pat@example.com')).toBe(false);
    expect(isGuestEmail('guest.fieldview.live@example.com')).toBe(false);
    expect(isGuestEmail('')).toBe(false);
    expect(isGuestEmail(null)).toBe(false);
    expect(isGuestEmail(undefined)).toBe(false);
  });
});
