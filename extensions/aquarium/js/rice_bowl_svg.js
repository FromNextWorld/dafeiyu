/**
 * Shared colored-pencil porcelain white rice bowl SVG renderer for Vote Room & Stage.
 * Supports states: 'untouched' | 'chewing' | 'chicken_leg' | 'wasabi'.
 */
export function buildBowlSvgMarkup(state = 'untouched', uid = 'b1') {
  const isWasabi = state === 'wasabi';
  const isChicken = state === 'chicken_leg';
  const isUntouched = !isWasabi && !isChicken;

  const steamMarkup = isUntouched || state === 'chewing'
    ? `
      <g opacity="0.92">
        <path d="M46 31 C40 22, 50 15, 45 6" fill="none" stroke="#ffffff" stroke-width="5.2" stroke-linecap="round" />
        <path d="M46 31 C40 22, 50 15, 45 6" fill="none" stroke="#7aaae6" stroke-width="2.0" stroke-linecap="round" opacity="0.72" />
        <path d="M70 25 C64 16, 76 10, 70 2" fill="none" stroke="#ffffff" stroke-width="5.6" stroke-linecap="round" />
        <path d="M70 25 C64 16, 76 10, 70 2" fill="none" stroke="#6c9ee0" stroke-width="2.1" stroke-linecap="round" opacity="0.78" />
        <path d="M94 31 C88 22, 98 15, 93 7" fill="none" stroke="#ffffff" stroke-width="5.0" stroke-linecap="round" />
        <path d="M94 31 C88 22, 98 15, 93 7" fill="none" stroke="#7aaae6" stroke-width="1.9" stroke-linecap="round" opacity="0.70" />
      </g>`
    : '';

  const riceMoundMarkup = isUntouched || state === 'chewing'
    ? `
      <path d="M26 62 C25 38, 41 21, 70 20 C99 21, 115 38, 114 62 C100 69, 40 69, 26 62 Z"
            fill="url(#riceGrad_${uid})" stroke="#536d97" stroke-width="2.1" stroke-linejoin="round" />
      <path d="M36 45 C42 40, 49 41, 54 45" fill="none" stroke="#c0d1e9" stroke-width="1.6" stroke-linecap="round" />
      <path d="M56 34 C63 29, 74 29, 81 34" fill="none" stroke="#c0d1e9" stroke-width="1.6" stroke-linecap="round" />
      <path d="M84 44 C91 40, 98 41, 104 46" fill="none" stroke="#c0d1e9" stroke-width="1.6" stroke-linecap="round" />
      <ellipse cx="50" cy="53" rx="3.6" ry="1.9" transform="rotate(-14 50 53)" fill="#ffffff" stroke="#b5c8e4" stroke-width="1.2" />
      <ellipse cx="67" cy="45" rx="3.8" ry="1.9" transform="rotate(9 67 45)" fill="#ffffff" stroke="#b5c8e4" stroke-width="1.2" />
      <ellipse cx="85" cy="53" rx="3.6" ry="1.9" transform="rotate(16 85 53)" fill="#ffffff" stroke="#b5c8e4" stroke-width="1.2" />`
    : `
      <path d="M28 62 C30 50, 43 44, 70 44 C97 44, 110 50, 112 62 C98 68, 42 68, 28 62 Z"
            fill="url(#riceGrad_${uid})" stroke="#536d97" stroke-width="1.9" stroke-linejoin="round" />`;

  const revealedMarkup = isChicken
    ? `
      <g>
        <!-- Golden crispy fried chicken drumstick emerging from rice -->
        <path d="M40 42 C38 28, 56 18, 76 23 C88 26, 94 36, 86 45 C78 54, 52 55, 42 48 Z"
              fill="#f3a43b" stroke="#8a4408" stroke-width="2.2" stroke-linejoin="round" />
        <path d="M48 34 C56 28, 70 28, 79 33" fill="none" stroke="#ffd88c" stroke-width="3.0" stroke-linecap="round" opacity="0.9" />
        <path d="M84 37 L103 26 C108 23, 113 27, 110 32 C113 36, 108 42, 102 38 L85 45 Z"
              fill="#fff3df" stroke="#8a4408" stroke-width="2.0" stroke-linejoin="round" />
        <!-- Happy warm sparkle stars -->
        <path d="M26 22 L28 16 L30 22 L36 24 L30 26 L28 32 L26 26 L20 24 Z" fill="#ffd84a" stroke="#b37400" stroke-width="1.1" />
        <path d="M108 14 L110 10 L112 14 L116 16 L112 18 L110 22 L108 18 L104 16 Z" fill="#ffd84a" stroke="#b37400" stroke-width="1.1" />
      </g>`
    : isWasabi
      ? `
      <g>
        <!-- Spicy green wasabi fumes -->
        <path d="M48 24 C43 16, 52 10, 48 4" fill="none" stroke="#47b834" stroke-width="3.0" stroke-linecap="round" />
        <path d="M70 19 C65 11, 75 6, 70 1" fill="none" stroke="#2f9a1d" stroke-width="3.4" stroke-linecap="round" />
        <path d="M92 24 C87 16, 96 10, 92 4" fill="none" stroke="#47b834" stroke-width="3.0" stroke-linecap="round" />
        <!-- Big layered green wasabi dollop -->
        <path d="M40 53 C38 42, 48 34, 57 34 C58 26, 66 20, 72 22 C79 24, 83 31, 84 35 C94 36, 102 43, 100 53 C92 60, 48 60, 40 53 Z"
              fill="#62cc43" stroke="#1e6312" stroke-width="2.3" stroke-linejoin="round" />
        <path d="M52 46 C58 39, 76 38, 86 45" fill="none" stroke="#b8f59a" stroke-width="2.4" stroke-linecap="round" />
        <path d="M64 28 C68 25, 73 27, 75 32" fill="none" stroke="#b8f59a" stroke-width="2.0" stroke-linecap="round" />
      </g>`
      : '';

  return `
    <svg viewBox="0 0 140 112" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="热气腾腾的白米饭碗">
      <defs>
        <linearGradient id="riceGrad_${uid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#ffffff" />
          <stop offset="68%" stop-color="#faf8f2" />
          <stop offset="100%" stop-color="#e3ebf6" />
        </linearGradient>
        <linearGradient id="bowlGrad_${uid}" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#ffffff" />
          <stop offset="52%" stop-color="#f2f7fd" />
          <stop offset="100%" stop-color="#d4e3f6" />
        </linearGradient>
        <linearGradient id="rimGrad_${uid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#dce7f7" />
          <stop offset="100%" stop-color="#c3d4ec" />
        </linearGradient>
      </defs>
      ${steamMarkup}
      <ellipse cx="70" cy="100" rx="31" ry="5.5" fill="rgba(42, 66, 108, 0.20)" />
      <ellipse cx="70" cy="60" rx="46" ry="12.5" fill="url(#rimGrad_${uid})" stroke="#4c648f" stroke-width="2.1" />
      ${riceMoundMarkup}
      ${revealedMarkup}
      <path d="M50 93 L53 101 C58 103.5, 82 103.5, 87 101 L90 93 Z"
            fill="#dde8f8" stroke="#485f8a" stroke-width="2.1" stroke-linejoin="round" />
      <path d="M24 60 C25 83, 41 96, 70 96 C99 96, 115 83, 116 60 C103 68, 37 68, 24 60 Z"
            fill="url(#bowlGrad_${uid})" stroke="#485f8a" stroke-width="2.3" stroke-linejoin="round" />
      <path d="M27.5 67.5 C43 74.5, 97 74.5, 112.5 67.5" fill="none" stroke="#6b9be0" stroke-width="2.2" stroke-linecap="round" opacity="0.88" />
      <g transform="translate(70, 84.5)">
        <path d="M-9 1 C-9 -4.5, -2 -6.2, 4 -4.6 C8 -3.5, 10.2 -1, 10.6 1.5 C12.4 -0.4, 14.5 -2.2, 15.6 -1.4 C15.2 0.8, 13.8 2.2, 12.2 2.6 C13.7 3.4, 15.0 4.5, 14.4 5.5 C12.7 5.6, 11.2 4.3, 10.1 3.2 C8.0 5.4, 2.2 6.0, -3.4 5.2 C-7.4 4.6, -9 3.0, -9 1 Z"
              fill="#6ca7ef" stroke="#446296" stroke-width="1.35" stroke-linejoin="round" />
        <path d="M-7 2.8 C-3.5 4.3, 2.5 4.4, 6.2 2.8" fill="none" stroke="#ffffff" stroke-width="1.2" stroke-linecap="round" opacity="0.92" />
        <circle cx="-4.2" cy="-0.3" r="1.15" fill="#2f456e" />
      </g>
    </svg>
  `;
}
