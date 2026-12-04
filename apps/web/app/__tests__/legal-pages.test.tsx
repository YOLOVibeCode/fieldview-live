import { readFileSync } from 'fs';
import { join } from 'path';

import { SMS_PRIVACY_VERBATIM_THIRD_PARTY } from '@fieldview/data-model';
import { describe, expect, it } from 'vitest';


describe('legal pages content', () => {
  it('privacy page contains verbatim third-party SMS sentence', () => {
    const privacy = readFileSync(join(__dirname, '../privacy/page.tsx'), 'utf8');
    expect(privacy).toContain(SMS_PRIVACY_VERBATIM_THIRD_PARTY);
    expect(privacy).toContain('Text messages');
  });

  it('terms page contains sms anchor section', () => {
    const terms = readFileSync(join(__dirname, '../terms/page.tsx'), 'utf8');
    expect(terms).toContain('id="sms"');
    expect(terms).toContain('Message frequency varies');
    expect(terms).toContain('Carriers are not liable for delayed or undelivered messages');
  });

  it('terms page covers accounts, streams, purchases and takedown without inventing counsel-only clauses', () => {
    const terms = readFileSync(join(__dirname, '../terms/page.tsx'), 'utf8');
    expect(terms).toContain('id="accounts"');
    expect(terms).toContain('id="coach-streams"');
    expect(terms).toContain('id="viewer-conduct"');
    expect(terms).toContain('id="purchases"');
    expect(terms).toContain('id="outside-services"');
    expect(terms).toContain('id="takedown"');
    expect(terms).toContain('id="suspension"');
    expect(terms).toContain('Stripe');
    expect(terms).toContain('Noctusoft Store');
    expect(terms).not.toMatch(/governed by the laws/i);
    expect(terms).not.toMatch(/arbitration/i);
    expect(terms).not.toMatch(/limitation of liability/i);
    expect(terms).not.toMatch(/\bSquare\b/);
  });

  it('privacy page names what is collected, processors, deletion, children, and the Veo password', () => {
    const privacy = readFileSync(join(__dirname, '../privacy/page.tsx'), 'utf8');
    expect(privacy).toContain('id="what-we-collect"');
    expect(privacy).toContain('id="why"');
    expect(privacy).toContain('id="who-processes"');
    expect(privacy).toContain('id="deletion"');
    expect(privacy).toContain('id="children"');
    expect(privacy).toContain('Veo');
    expect(privacy).toContain('encrypted');
    expect(privacy).toContain('device');
    expect(privacy).not.toMatch(/\bSquare\b/);
  });

  it('recipient agreement page describes the Stripe marketplace at version v2 with no Square wording', () => {
    const agreement = readFileSync(join(__dirname, '../legal/recipient-agreement/page.tsx'), 'utf8');
    expect(agreement).toContain('Effective version: v2');
    expect(agreement).toContain('Noctusoft Store');
    expect(agreement).toContain('Stripe Connected Account Agreement');
    expect(agreement).toContain('{example.feeLabel} of each purchase price');
    expect(agreement).not.toMatch(/Square/);
  });
});
