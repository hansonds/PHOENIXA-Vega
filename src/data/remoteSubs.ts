/*
 * Subtitles from the internet, through the server's subtitle plugin (OpenSubtitles).
 * Used by the player and by the movie / episode page. Ported from Android PHOENIXA (data/RemoteSubs.kt).
 */
import { api } from './jellyfin';
import { MediaStreamInfo, sourceSubs } from './models';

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
  async download(itemId: string, mediaSourceId: string | null, sub: RemoteSub): Promise<[MediaStreamInfo | null, string | null]> {
    const subsOf = async () => {
      try {
        const it = await api.item(itemId);
        const src = it.mediaSources.find(m => m.id === mediaSourceId) ?? it.mediaSources[0];
        return src ? sourceSubs(src) : [];
      } catch {
        return null;
      }
    };
    const before = new Set((await subsOf())?.map(s => s.index) ?? []);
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
      const now = await subsOf();
      if (!now) continue;
      const added = now.filter(s => !before.has(s.index)).sort((a, b) => b.index - a.index)[0];
      if (added) return [added, null];
    }
    return [null, 'Downloaded, but the server is still adding it. Try again in a minute.'];
  },
};
