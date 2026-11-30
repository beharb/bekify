/**
 * Cleans song titles from tags / file names down to just the song name:
 *   "KARMA (RRENJET)"            -> "KARMA"
 *   "Ndalma EP 1/5"              -> "Ndalma"
 *   "01. Alban Skenderaj - Je Ti" -> "Je Ti"
 *   "Song | Official Video HD"   -> "Song"
 */

/** Lowercase, accent-free, punctuation-free form used for comparisons. */
export function fold(str = '') {
  return str
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function cleanSongTitle(raw = '', { artist = '', album = '' } = {}) {
  let t = ` ${raw} `;

  t = t
    .replace(/_/g, ' ')
    .replace(/\s*[([{][^)\]}]*[)\]}]/g, ' ') // anything in brackets: (RRENJET), [EP 1/5], (Official Audio)
    .replace(/\s[|｜•].*$/, ' ') // "Song | Official Video"
    .replace(/\s(?:ep|e\.p\.|vol\.?|volume|pt\.?|part|track|cd|disc)\s*\d+(\s*(?:\/|of)\s*\d+)?\b/gi, ' ') // EP 1/5, Track 3
    .replace(/\s-\s*(?:ep|single)\s*$/i, ' ') // "Song - EP"
    .replace(/\s\d+\s*\/\s*\d+\s*$/, ' ') // trailing "1/5"
    .replace(/\b(official\s+(music\s+)?(video|audio|lyric\s+video|visualizer)|lyrics?\s+video|lyrics|audio|video\s*clip|hd|4k|uhd|hq)\b/gi, ' ')
    .replace(/^\s*\d{1,3}\s*([.)\-–—]\s*|\s+)(?=\D)/, ' '); // leading track number "01 - ", "01. "

  // "Artist - Song" -> "Song" (when the part before the dash is the artist).
  const dash = /^\s*(.+?)\s+[-–—:]\s+(.+?)\s*$/.exec(t);
  if (dash && artist && (fold(dash[1]).includes(fold(artist)) || fold(artist).includes(fold(dash[1])))) t = dash[2];

  // Album name glued to the title without brackets, e.g. "KARMA RRENJET" (accent-insensitive).
  if (album && fold(album) && fold(t) !== fold(album)) {
    const words = t.trim().split(/\s+/);
    const albumWords = fold(album).split(' ').length;
    for (const pos of ['end', 'start']) {
      const part = pos === 'end' ? words.slice(-albumWords) : words.slice(0, albumWords);
      if (words.length > albumWords && fold(part.join(' ')) === fold(album)) {
        words.splice(pos === 'end' ? words.length - albumWords : 0, albumWords);
        break;
      }
    }
    t = words.join(' ');
  }

  t = t
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-–—:|.,]+|[\s\-–—:|.,]+$/g, '')
    .trim();
  return t || raw.trim();
}

/** "Alban Skenderaj & Cricket", "Alban Skenderaj - Topic" -> keeps the main artist. */
export function cleanArtistName(raw = '') {
  return raw
    .replace(/\s*-\s*topic$/i, '')
    .replace(/vevo$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
