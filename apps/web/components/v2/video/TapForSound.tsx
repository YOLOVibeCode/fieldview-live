'use client';

/**
 * Tap for sound. Browsers only start a video by itself when it is muted, so
 * every stream starts silent. The players show this button until sound is on.
 */

export function TapForSoundButton({ onTap }: { onTap: () => void }) {
  return (
    <button
      type="button"
      onClick={(event) => {
        // Keep the tap from also reaching the video (play/pause, seek).
        event.stopPropagation();
        onTap();
      }}
      data-testid="btn-tap-for-sound"
      className="absolute left-1/2 top-1/2 z-40 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white px-6 py-3 text-lg font-bold text-gray-900 shadow-xl shadow-black/50"
    >
      🔇 Tap for sound
    </button>
  );
}
