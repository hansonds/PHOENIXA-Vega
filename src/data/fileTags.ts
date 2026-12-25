/*
 * What a file's own name says about it: "Killer (2026) [tmdbid-1688459] - 1080p 8bit H.264 WEB-DL Hin+Mal+Kan"
 * (Android PHOENIXA 2.5.9, data/FileTags.kt). For titles whose file the server hasn't looked into yet
 * (TorBox / Torvia), this is all that's known.
 */
export interface FileTags { quality: string[]; languages: string[] }

export const NO_TAGS: FileTags = { quality: [], languages: [] };

const LANGS: Record<string, string> = {
  mal: 'Malayalam', malayalam: 'Malayalam', tam: 'Tamil', tamil: 'Tamil', tel: 'Telugu', telugu: 'Telugu', hin: 'Hindi', hindi: 'Hindi',
  kan: 'Kannada', kannada: 'Kannada', eng: 'English', english: 'English', ben: 'Bengali', bengali: 'Bengali', mar: 'Marathi', marathi: 'Marathi',
  guj: 'Gujarati', gujarati: 'Gujarati', pun: 'Punjabi', punjabi: 'Punjabi', urd: 'Urdu', urdu: 'Urdu', ger: 'German', deu: 'German', german: 'German',
  fre: 'French', fra: 'French', french: 'French', spa: 'Spanish', spanish: 'Spanish', ita: 'Italian', italian: 'Italian',
  jpn: 'Japanese', jap: 'Japanese', japanese: 'Japanese', kor: 'Korean', korean: 'Korean', chi: 'Chinese', chinese: 'Chinese',
  ara: 'Arabic', arabic: 'Arabic', rus: 'Russian', russian: 'Russian',
};

// (No look-behind: a word must stand on its own, so the character before it is checked by hand)
const rx = (p: string) => new RegExp(`(^|[^a-z0-9])(?:${p})(?![a-z0-9])`, 'gi');
const YEAR = rx('(?:19|20)\\d\\d');
const IDS = /[[{](?:tmdb|imdb|tvdb)(?:id)?[-=][^\]}]*[\]}]/gi;
const START = rx('2160p|1080[pi]|720p|576p|480p|360p|4k|uhd|web[ ._-]?dl|web[ ._-]?rip|blu[ ._-]?ray|b[rd][ ._-]?rip|hd[ ._-]?rip|hdtv|dvd[ ._-]?rip|x26[45]|h[ ._]?26[45]|hevc|av1');
const EPISODE = rx('s\\d{1,2}[ ._-]?e\\d{1,3}');

const list = (l: Array<[string, string]>): Array<[RegExp, string]> => l.map(([p, n]) => [rx(p), n]);
const PICTURES = list([['2160p|4k|uhd', '4K'], ['1080[pi]', '1080p'], ['720p', '720p'], ['576p', '576p'], ['480p', '480p'], ['360p', '360p']]);
const DYNAMIC = list([['dv|dovi|dolby[ ._-]?vision', 'Dolby Vision'], ['hdr10(?:\\+|plus)', 'HDR10+'], ['hdr10(?!\\+)', 'HDR10'], ['hdr(?!10)', 'HDR'], ['hlg', 'HLG']]);
const SOURCES = list([
  ['remux', 'Remux'], ['blu[ ._-]?ray|b[rd][ ._-]?rip', 'BluRay'], ['web[ ._-]?dl', 'WEB-DL'], ['web[ ._-]?rip', 'WEBRip'], ['hd[ ._-]?rip', 'HDRip'],
  ['hdtv(?:rip)?', 'HDTV'], ['dvd[ ._-]?rip', 'DVDRip'], ['hdcam|cam(?:rip)?|hdts|telesync|predvd(?:rip)?|hdtc', 'CAM'],
]);
const CODECS = list([['hevc|[hx][ ._]?265', 'HEVC'], ['avc|[hx][ ._]?264', 'H.264'], ['av1', 'AV1']]);
const DEPTH = rx('10[ ._-]?bit');
const SOUNDS = list([['atmos', 'Atmos'], ['true[ ._-]?hd', 'TrueHD'], ['dts(?:[ ._-]?hd)?(?:[ ._-]?ma)?', 'DTS']]);
const CHANNELS: Array<[RegExp, string]> = [[/(^|\D)7[ .]1(?!\d)/, '7.1'], [/(^|\D)5[ .]1(?!\d)/, '5.1']];

const has = (r: RegExp, s: string) => {
  r.lastIndex = 0;
  return r.test(s);
};
/** Where each match of [r] starts and ends (without the character before it) */
function matches(r: RegExp, s: string): Array<{ start: number; end: number }> {
  const out: Array<{ start: number; end: number }> = [];
  r.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = r.exec(s))) {
    const start = m.index + (m[1]?.length ?? 0);
    out.push({ start, end: m.index + m[0].length - 1 });
    if (m[0].length === 0) r.lastIndex++;
  }
  return out;
}

export function fileTags(name: string | null | undefined): FileTags {
  if (!name) return NO_TAGS;
  let n = name.slice(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1).replace(IDS, ' ');
  n = n.replace(/\.(strm|mkv|mp4|avi|ts|m2ts|webm|mov)$/i, '');
  // Only what comes after the title: a film can be called "English Vinglish" or "Tamil Padam"
  const q = matches(START, n)[0];
  const years = matches(YEAR, n).filter(y => !q || y.start < q.start);
  const ep = matches(EPISODE, n)[0];
  const ends = [years.length ? years[years.length - 1].end : null, ep ? ep.end : null].filter((x): x is number => x !== null);
  const after = ends.length ? Math.max(...ends) : null;
  if (after !== null) n = n.slice(after + 1);
  else if (q) n = n.slice(q.start);
  else return NO_TAGS;
  const first = (l: Array<[RegExp, string]>) => l.find(([r]) => has(r, n))?.[1];
  const quality: string[] = [];
  const push = (x: string | undefined) => {
    if (x) quality.push(x);
  };
  push(first(PICTURES));
  DYNAMIC.filter(([r]) => has(r, n)).slice(0, 2).forEach(([, x]) => quality.push(x));
  push(first(SOURCES));
  push(first(CODECS));
  if (has(DEPTH, n)) quality.push('10-bit');
  push(first(SOUNDS));
  push(CHANNELS.find(([r]) => r.test(n))?.[1]);
  // "Eng Subs" names a subtitle, not the sound
  const words = n.split(/[^A-Za-z0-9]+/).filter(w => w).map(w => w.toLowerCase());
  const spoken: string[] = [];
  words.forEach((w, i) => {
    const l = LANGS[w];
    const next = words[i + 1];
    if (l && !(next && (next.startsWith('sub') || next.startsWith('esub'))) && !spoken.includes(l)) spoken.push(l);
  });
  return { quality, languages: spoken };
}
