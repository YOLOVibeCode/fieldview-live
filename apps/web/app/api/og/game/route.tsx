/**
 * The picture a game link shows when pasted: the two teams in their colors, the time,
 * and the brand. 1200 x 630, the size every link preview uses.
 *
 * GET /api/og/game?slug=tchs/soccer-20261221-varsity
 */

import { ImageResponse } from 'next/og';

import { formatPreviewTime, previewSlug, safeColor } from '../../../../lib/link-preview';
import { fetchPreviewSource } from '../../../../lib/link-preview-fetch';
import { SITE_NAME } from '../../../../lib/seo';

export const revalidate = 60;

const BACKGROUND = '#0B1220';
const TEXT = '#F8FAFC';
const MUTED = '#94A3B8';

function TeamChip({ name, color }: { name: string; color: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 440 }}>
      <div style={{ width: 120, height: 120, borderRadius: 24, background: color, border: '6px solid #334155' }} />
      <div style={{ marginTop: 24, fontSize: 52, fontWeight: 700, color: TEXT, textAlign: 'center' }}>{name}</div>
    </div>
  );
}

export async function GET(request: Request) {
  const slug = previewSlug(new URL(request.url).searchParams.get('slug'));
  const source = slug ? await fetchPreviewSource(slug) : null;
  const title = (source?.title ?? '').trim() || SITE_NAME;
  const home = (source?.scoreboardHomeTeam ?? '').trim();
  const away = (source?.scoreboardAwayTeam ?? '').trim();
  const when = formatPreviewTime(source?.scheduledStartAt);

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: BACKGROUND,
          padding: '56px 64px',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', fontSize: 40, color: MUTED }}>{home && away ? title : ''}</div>
        {home && away ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <TeamChip name={home} color={safeColor(source?.scoreboardHomeColor, '#FFFFFF')} />
            <div style={{ fontSize: 56, color: MUTED, fontWeight: 700 }}>vs</div>
            <TeamChip name={away} color={safeColor(source?.scoreboardAwayColor, '#1E40AF')} />
          </div>
        ) : (
          <div style={{ display: 'flex', fontSize: 72, fontWeight: 700, color: TEXT }}>{title}</div>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 36, color: TEXT }}>
          <div style={{ display: 'flex' }}>{when ?? 'Watch live'}</div>
          <div style={{ display: 'flex', color: '#38BDF8', fontWeight: 700 }}>{SITE_NAME}</div>
        </div>
      </div>
    ),
    { width: 1200, height: 630 }
  );
}
