/* Reading WebVTT subtitles (for the subtitles PHOENIXA draws itself) */

export interface Cue { start: number; end: number; text: string }

function time(t: string): number {
  const p = t.trim().split(':');
  let s = 0;
  for (const x of p) s = s * 60 + parseFloat(x.replace(',', '.'));
  return isFinite(s) ? s : 0;
}

/** Tags out, entities in; italic and colour are dropped (both lines keep their own colour) */
const clean = (t: string) =>
  t.replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&lrm;|&rlm;/g, '')
    .replace(/\{\\[^}]*\}/g, '')
    .trim();

export function parseVtt(text: string): Cue[] {
  const out: Cue[] = [];
  const blocks = text.replace(/\r/g, '').split(/\n\s*\n/);
  for (const b of blocks) {
    const lines = b.split('\n');
    const at = lines.findIndex(l => l.includes('-->'));
    if (at < 0) continue;
    const [a, rest] = lines[at].split('-->');
    const start = time(a);
    const end = time(rest.trim().split(/\s+/)[0]);
    const body = clean(lines.slice(at + 1).join('\n'));
    if (body && end > start) out.push({ start, end, text: body });
  }
  return out.sort((x, y) => x.start - y.start);
}

const cache = new Map<string, Promise<Cue[] | null>>();
/** The subtitle's lines (null = couldn't be read: the player's own subtitles are used then) */
export function loadCues(url: string): Promise<Cue[] | null> {
  let p = cache.get(url);
  if (!p) {
    p = fetch(url, { headers: { 'User-Agent': 'PHOENIXA/1.0 (Fire TV; Vega OS)' } })
      .then(r => (r.ok ? r.text() : null))
      .then(t => {
        const c = t ? parseVtt(t) : [];
        return c.length ? c : null;
      })
      .catch(() => null);
    cache.set(url, p);
    // (A failure may be passing: try again next time)
    p.then(c => {
      if (!c) cache.delete(url);
    });
    if (cache.size > 12) cache.delete(cache.keys().next().value as string);
  }
  return p;
}

/** The lines showing at [t] seconds */
export function cuesAt(cues: Cue[] | null, t: number): string | null {
  if (!cues) return null;
  // (Binary search for the last cue starting before t, then look back a little for overlaps)
  let lo = 0;
  let hi = cues.length - 1;
  let k = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (cues[m].start <= t) {
      k = m;
      lo = m + 1;
    } else hi = m - 1;
  }
  const now: string[] = [];
  for (let i = k; i >= 0 && i > k - 8; i--) if (cues[i].end > t) now.unshift(cues[i].text);
  return now.length ? now.join('\n') : null;
}

