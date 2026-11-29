import { describe, expect, it } from 'vitest';

import { sharesTitleWord, titleWords } from '../sharedTitleWords';

describe('titleWords', () => {
  it('drops short words, punctuation and club filler', () => {
    expect(titleWords('Sting Soccer Club WTX N1 B2009/10 Quinn vs FC Storm')).toEqual(
      new Set(['sting', 'wtx', 'b2009', 'quinn', 'storm'])
    );
  });
});

describe('sharesTitleWord', () => {
  it('matches last weekend’s Veo titles to the FieldView games', () => {
    expect(
      sharesTitleWord(
        'Sting WTX Quinn 2009 vs Lonestar ATX Red (Meadowmere #1)',
        'Sting Soccer Club WTX N1 B2009/10 Quinn vs Central Lonestar ATX'
      )
    ).toBe(true);
    expect(
      sharesTitleWord(
        'Sting WTX Quinn 2009 vs NTX Celtic ECNL RL (Meadowmere #2)',
        'Sting Soccer Club WTX N1 B2009/10 Quinn vs NTX Celtic 2008/2009'
      )
    ).toBe(true);
    expect(
      sharesTitleWord(
        'Kernow Storm vs Sting WTX Quinn 2009 (Meadowmere #4)',
        'Sting Soccer Club WTX N1 B2009/10 Quinn vs FC Storm'
      )
    ).toBe(true);
  });

  it('does not match another team’s live camera', () => {
    expect(
      sharesTitleWord(
        'Sting WTX Quinn 2009 vs FC Storm',
        'Diablos 2010 vs Alliance SC'
      )
    ).toBe(false);
  });
});
