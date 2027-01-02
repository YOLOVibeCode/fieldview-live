/** A drawn game standing in for video, so the demos never show real players. */
export function DrawnPitch() {
  return (
    <svg
      viewBox="0 0 320 180"
      className="absolute inset-0 h-full w-full"
      role="img"
      aria-label="A drawn soccer game is playing"
      data-testid="img-drawn-pitch"
    >
      <rect width="320" height="180" fill="#2f7d4a" />
      <g fill="#2a7143">
        <path d="M0 0h40v180H0zM80 0h40v180H80zM160 0h40v180h-40zM240 0h40v180h-40z" />
      </g>
      <g fill="none" stroke="#ffffff" strokeOpacity="0.75" strokeWidth="2">
        <path d="M160 0v180M0 45h42v90H0M320 45h-42v90h42" />
        <circle cx="160" cy="90" r="28" />
      </g>
      <g fill="#f8fafc">
        <circle cx="92" cy="58" r="6" />
        <circle cx="122" cy="126" r="6" />
        <circle cx="190" cy="84" r="6" />
      </g>
      <g fill="#1e3a8a">
        <circle cx="214" cy="50" r="6" />
        <circle cx="144" cy="76" r="6" />
        <circle cx="238" cy="122" r="6" />
      </g>
      <circle
        cx="134"
        cy="98"
        r="4"
        fill="#fde047"
        stroke="#1f2937"
        strokeWidth="1"
        className="motion-safe:animate-ball-pass"
      />
    </svg>
  );
}
