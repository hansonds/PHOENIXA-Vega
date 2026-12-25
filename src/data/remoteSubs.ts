/*
 * Subtitles from the internet, through the server's subtitle plugin (OpenSubtitles).
 * Used by the player and by the movie / episode page. Ported from Android PHOENIXA (data/RemoteSubs.kt).
 */
import { api } from './jellyfin';
import { MediaStreamInfo } from './models';

export interface RemoteSub {
  id: string;
  name: string;
  detail: string;
}

/** Languages offered (ISO 639-2 codes, as Jellyfin wants them) */
export const SUB_LANGUAGES: Array<[string, string]> = [
  ['mal', 'Malayalam'], ['eng', 'English'], ['tam', 'Tamil'], ['hin', 'Hindi'], ['tel', 'Telugu'],
  ['kan', 'Kannada'], ['ara', 'Arabic'], ['ger', 'German'], ['fre', 'French'], ['spa', 'Spanish'],
];

const NOT_ALLOWED =
  "Your account isn't allowed to download subtitles. The server owner can turn on \"Allow subtitle management\" for you (Dashboard → Users).";

const delay = (ms: number) => new Promise<void>(r => setTimeout(() => r(), ms));

const same = (s: MediaStreamInfo) => [s.type, s.isExternal, s.language, s.title, s.displayTitle, s.codec].join('|');

export const RemoteSubs = {
  /** Results (best first), or an error message */
  async search(itemId: string, lang3: string): Promise<[RemoteSub[], string | null]> {
    let code: number;
    let body: string;
    try {
      [code, body] = await api.raw('GET', `/Items/${itemId}/RemoteSearch/Subtitles/${lang3}?isPerfectMatch=false`);
    } catch (e: any) {
      return [[], e?.message ?? "Couldn't reach the server"];
    }
    if (code === 401 || code === 403) return [[], NOT_ALLOWED];
    if (code < 200 || code > 299) return [[], `The server couldn't search (error ${code})`];
    let a: any[];
    try {
      const j = JSON.parse(body);
      a = Array.isArray(j) ? j : [];
    } catch {
      return [[], null];
    }
    const list = a
      .filter(o => o && typeof o.Id === 'string' && o.Id)
      .map(o => {
        const hash = !!o.IsHashMatch;
        const downloads = typeof o.DownloadCount === 'number' ? o.DownloadCount : 0;
        const detail = [
          o.ProviderName || null,
          o.Format ? String(o.Format).toUpperCase() : null,
          downloads > 0 ? `⬇ ${downloads}` : null,
          hash ? 'Exact match for this file' : null,
          o.HearingImpaired ? 'SDH' : null,
        ].filter(Boolean).join(' · ');
        return { r: { id: o.Id as string, name: (o.Name as string) || 'Subtitle', detail }, score: (hash ? 1000000 : 0) + downloads };
      })
      .sort((x, y) => y.score - x.score)
      .map(x => x.r);
    return [list, null];
  },

  /**
   * Has the server download it and waits until it's part of the video.
   * Returns [the new subtitle stream, null] or [null, error message].
   */
  /** All tracks before and after the last download (every track can get a new number) */
  streamsBefore: [] as MediaStreamInfo[],
  streamsNow: [] as MediaStreamInfo[],

  /** The number track [index] of [old] has in [now] (Jellyfin gives new numbers when a subtitle file is added) */
  renumber(index: number | null, old: MediaStreamInfo[], now: MediaStreamInfo[]): number | null {
    if (index === null || index < 0) return index;
    const s = old.find(x => x.index === index);
    if (!s) return index;
    // Tracks inside the file keep their order; files next to it are found by what they are
    const like = (x: MediaStreamInfo) => x.type === s.type && x.isExternal === s.isExternal && (!s.isExternal || same(x) === same(s));
    const was = old.filter(like).indexOf(s);
    return now.filter(like)[was]?.index ?? index;
  },

  async download(itemId: string, mediaSourceId: string | null, sub: RemoteSub): Promise<[MediaStreamInfo | null, string | null]> {
    const streamsOf = async () => {
      try {
        const it = await api.item(itemId);
        const src = it.mediaSources.find(m => m.id === mediaSourceId) ?? it.mediaSources[0];
        return src ? src.streams : [];
      } catch {
        return null;
      }
    };
    const old = (await streamsOf()) ?? [];
    const count = (l: MediaStreamInfo[]) => {
      const m = new Map<string, number>();
      l.filter(s => s.type === 'Subtitle' && s.isExternal).forEach(s => m.set(same(s), (m.get(same(s)) ?? 0) + 1));
      return m;
    };
    const before = count(old);
    let code: number;
    try {
      [code] = await api.raw('POST', `/Items/${itemId}/RemoteSearch/Subtitles/${encodeURIComponent(sub.id)}`);
    } catch (e: any) {
      return [null, e?.message ?? "Couldn't reach the server"];
    }
    if (code === 401 || code === 403) return [null, NOT_ALLOWED];
    if (code < 200 || code > 299) return [null, `The server couldn't download it (error ${code})`];
    // The server adds it to the video in the background: wait for it to show up (up to ~20 s)
    for (let i = 0; i < 20; i++) {
      await delay(1000);
      const all = await streamsOf();
      if (!all) continue;
      // (Not by number: a new file gets the first number and moves all the others up; Android 2.5.9)
      const now = all.filter(s => s.type === 'Subtitle' && s.isExternal);
      const groups = new Map<string, MediaStreamInfo[]>();
      now.forEach(s => groups.set(same(s), [...(groups.get(same(s)) ?? []), s]));
      const grew = [...groups.entries()].find(([k, l]) => l.length > (before.get(k) ?? 0));
      if (grew) {
        RemoteSubs.streamsBefore = old;
        RemoteSubs.streamsNow = all;
        return [grew[1][grew[1].length - 1], null];
      }
    }
    return [null, 'Downloaded, but the server is still adding it. Try again in a minute.'];
  },
};
