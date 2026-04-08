const EMOJI_RANGES = [
  [0x1f300, 0x1faff],
  [0x2600, 0x27bf],
];

const FALLBACK_EMOJI_CODEPOINTS = [
  0x1f600, 0x1f603, 0x1f604, 0x1f601,
  0x1f606, 0x1f605, 0x1f602, 0x1f923,
  0x1f60a, 0x1f60d, 0x1f618, 0x1f60e,
  0x1f914, 0x1f64c, 0x1f44f, 0x1f44d,
];

const FALLBACK_EMOJIS = FALLBACK_EMOJI_CODEPOINTS.map((codePoint) => String.fromCodePoint(codePoint));

function supportsExtendedPictographic() {
  try {
    return /\p{Extended_Pictographic}/u.test(String.fromCodePoint(0x1f600));
  } catch {
    return false;
  }
}

function buildEmojiCatalog() {
  if (!supportsExtendedPictographic()) return FALLBACK_EMOJIS;

  const set = new Set();

  for (const [start, end] of EMOJI_RANGES) {
    for (let codePoint = start; codePoint <= end; codePoint += 1) {
      const emoji = String.fromCodePoint(codePoint);
      if (/\p{Extended_Pictographic}/u.test(emoji)) {
        set.add(emoji);
      }
    }
  }

  const emojis = Array.from(set);
  return emojis.length > 0 ? emojis : FALLBACK_EMOJIS;
}

export const CHAT_EMOJIS = buildEmojiCatalog();
export const CHAT_EMOJI_COUNT = CHAT_EMOJIS.length;
