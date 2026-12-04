import { describe, expect, it } from 'vitest';

import {
  InvalidListPriceError,
  MIN_CHARGE_CENTS,
  PLATFORM_FEE_BPS,
  MAX_PLATFORM_FEE_BPS,
  platformFeePercentLabel,
  zPlatformFeeBps,
  split,
  validateListPrice,
  viewerPrice,
} from '@/utils/pricing';

describe('viewerPrice', () => {
  it('absorb mode returns list price unchanged', () => {
    expect(viewerPrice({ listCents: 700, feeMode: 'absorb' })).toBe(700);
    expect(viewerPrice({ listCents: 100, feeMode: 'absorb' })).toBe(100);
  });

  it('pass_through mode charges $8.39 for $7 list (plan example)', () => {
    expect(viewerPrice({ listCents: 700, feeMode: 'pass_through' })).toBe(839);
  });

  it('pass_through always rounds up to the next cent', () => {
    expect(viewerPrice({ listCents: 100, feeMode: 'pass_through' })).toBeGreaterThanOrEqual(100);
  });
});

describe('split', () => {
  it('splits $8.39 charge per pass-through example', () => {
    const result = split({ chargedCents: 839 });
    expect(result.platformFeeCents).toBe(84);
    expect(result.processingCents).toBe(54);
    expect(result.coachNetCents).toBe(701);
  });

  it('splits $10.00 absorb charge', () => {
    const result = split({ chargedCents: 1000 });
    expect(result.platformFeeCents).toBe(100);
    expect(result.processingCents).toBe(59);
    expect(result.coachNetCents).toBe(841);
  });
});

describe('validateListPrice', () => {
  it('accepts 0 (free)', () => {
    expect(() => validateListPrice(0)).not.toThrow();
  });

  it('accepts minimum paid price 100', () => {
    expect(() => validateListPrice(100)).not.toThrow();
  });

  it('rejects 99¢', () => {
    expect(() => validateListPrice(99)).toThrow(InvalidListPriceError);
  });

  it('rejects amounts between 1 and 99', () => {
    expect(() => validateListPrice(50)).toThrow(InvalidListPriceError);
  });
});

describe('constants', () => {
  it('default platform fee is 10%, and a fee can be set up to the relay ceiling of 30%', () => {
    expect(PLATFORM_FEE_BPS).toBe(1000);
    expect(MAX_PLATFORM_FEE_BPS).toBe(3000);
  });

  it('minimum charge is $1', () => {
    expect(MIN_CHARGE_CENTS).toBe(100);
  });
});

describe('configurable platform fee', () => {
  it('splits with the given fee rate', () => {
    expect(split({ chargedCents: 100, feeBps: 500 })).toEqual({
      platformFeeCents: 5,
      processingCents: 33,
      coachNetCents: 62,
    });
  });

  it('labels a rate as a percent', () => {
    expect(platformFeePercentLabel()).toBe('10%');
    expect(platformFeePercentLabel(500)).toBe('5%');
    expect(platformFeePercentLabel(750)).toBe('7.5%');
    expect(platformFeePercentLabel(0)).toBe('0%');
  });

  it('accepts whole basis points from 0 to the ceiling', () => {
    expect(zPlatformFeeBps().parse(500)).toBe(500);
    expect(zPlatformFeeBps().parse(0)).toBe(0);
    expect(zPlatformFeeBps().safeParse(3001).success).toBe(false);
    expect(zPlatformFeeBps().safeParse(-1).success).toBe(false);
    expect(zPlatformFeeBps().safeParse(2.5).success).toBe(false);
  });

  it('rejects a rate outside the allowed range', () => {
    expect(() => split({ chargedCents: 100, feeBps: 3001 })).toThrow();
  });
});
