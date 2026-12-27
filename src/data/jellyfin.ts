/* Jellyfin server API, ported 1:1 from Android PHOENIXA (data/JellyfinApi.kt). */
import { Profile, prefs } from './prefs';
import { Item, Library, MediaStreamInfo, Person, PlaySelection, parseItem, parseStream } from './models';
import { deviceProfile, tooHeavy } from '../player/deviceProfile';

/** Set by watchPosition (kept apart so the two files don't need each other) */
export const playedHooks: { byHand: (id: string) => void } = { byHand: () => {} };

export class ApiException extends Error {
  code: number;
  constructor(message: string, code = 0) {
    super(message);
    this.code = code;
  }
}

// The real app version (from package.json), so the server's Devices page shows it
const APP_VERSION: string = require('../../package.json').version ?? '1.0.0';
const DEVICE_NAME = 'Fire TV (Vega)';

const enc = encodeURIComponent;

function authHeader(tok: string | null = prefs.token): string {
  const base = `MediaBrowser Client="PHOENIXA", Device="${DEVICE_NAME}", DeviceId="${prefs.deviceId}", Version="${APP_VERSION}"`;
  return tok ? `${base}, Token="${tok}"` : base;
}

async function request(
  method: string,
  url: string,
  body: unknown,
  tok: string | null,
  timeoutMs: number,
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method,
      headers: {
        Authorization: authHeader(tok),
        'X-Emby-Authorization': authHeader(tok),
        Accept: 'application/json',
        ...(method !== 'GET' ? { 'Content-Type': 'application/json' } : {}),
      },
      body: method === 'GET' ? undefined : body !== undefined ? JSON.stringify(body) : '',
      signal: ctrl.signal,
    });
  } catch (e: any) {
    if (e?.name === 'AbortError') throw new ApiException("The server didn't answer in time. Please try again.");
    throw new ApiException("Couldn't reach your server. Check the address and your internet connection.");
  } finally {
    clearTimeout(timer);
  }
}

// ---------- Servers before Jellyfin 10.9 ----------

const trimEnd = (s: string) => s.replace(/\/+$/, '');
/** Known to be older than 10.9 (remembered, so pictures are right from the first moment) */
const isOld = (base: string) => prefs.oldServer === trimEnd(base);
let newServer: string | null = null;

/** Asks the server once which version it is */
export async function findOutIfOld(): Promise<boolean> {
  const base = trimEnd(api.server);
  if (isOld(base)) return true;
  if (newServer === base) return false;
  const v = String(JSON.parse(await api.request('GET', '/System/Info/Public')).Version ?? '').split('.').map(x => parseInt(x, 10) || 0);
  const old = v.length >= 2 && (v[0] < 10 || (v[0] === 10 && v[1] < 9));
  if (old) prefs.oldServer = base;
  else newServer = base;
  return old;
}

/** The address an old server has for the same thing (null: it's the same) */
function oldPath(path: string): string | null {
  const q = path.indexOf('?');
  const route = q < 0 ? path : path.slice(0, q);
  const params = (q < 0 ? '' : path.slice(q + 1)).split('&').filter(x => x);
  const u = params.find(x => x.startsWith('userId='))?.slice(7);
  if (!u) return null;
  const id = route.slice(route.lastIndexOf('/') + 1);
  let r: string;
  if (route === '/UserViews') r = `/Users/${u}/Views`;
  else if (route === '/UserItems/Resume') r = `/Users/${u}/Items/Resume`;
  else if (route.startsWith('/UserItems/')) r = `/Users/${u}/Items/` + route.slice('/UserItems/'.length);
  else if (route.startsWith('/UserFavoriteItems/')) r = `/Users/${u}/FavoriteItems/${id}`;
  else if (route.startsWith('/UserPlayedItems/')) r = `/Users/${u}/PlayedItems/${id}`;
  else if (route === '/Items' || route === '/Items/Latest' || (route.startsWith('/Items/') && ((route.match(/\//g) ?? []).length === 2 || id === 'LocalTrailers' || id === 'SpecialFeatures'))) r = `/Users/${u}${route}`;
  else return null;
  const rest = params.filter(x => !x.startsWith('userId='));
  return rest.length ? r + '?' + rest.join('&') : r;
}

/** Where a user's own picture is */
export function userImageUrl(base: string, id: string, tag: string | null): string {
  const b = trimEnd(base);
  return isOld(b) ? `${b}/Users/${id}/Images/Primary?maxWidth=300&quality=90${tag ? `&tag=${tag}` : ''}` : `${b}/UserImage?userId=${id}${tag ? `&tag=${tag}` : ''}`;
}

export const api = {
  get server(): string {
    return prefs.server.replace(/\/+$/, '');
  },
  get userId(): string {
    return prefs.userId ?? '';
  },
  get token(): string {
    return prefs.token ?? '';
  },
  get isLoggedIn(): boolean {
    return !!prefs.token && !!prefs.userId;
  },

  authHeader,

  /**
   * PHOENIXA uses the addresses Jellyfin has had since 10.9 (the ones before that disappear in newer
   * versions). For an older server they're turned back into what it knows (Android 2.5.5).
   */
  async call(method: string, path: string, body?: unknown, baseOverride?: string, tokenOverride: string | null = prefs.token): Promise<string> {
    const old = baseOverride === undefined ? oldPath(path) : null;
    if (old && isOld(api.server)) {
      try {
        return await api.request(method, old, body, undefined, tokenOverride);
      } catch (e) {
        if (!(e instanceof ApiException) || (e.code !== 404 && e.code !== 405)) throw e;
        // Perhaps the server was updated since: the new address is tried below
        prefs.oldServer = null;
      }
    }
    try {
      return await api.request(method, path, body, baseOverride, tokenOverride);
    } catch (e) {
      if (!old || !(e instanceof ApiException) || ![400, 404, 405].includes(e.code)) throw e;
      if (!(await findOutIfOld().catch(() => false))) throw e;
      return api.request(method, old, body, undefined, tokenOverride);
    }
  },

  async request(method: string, path: string, body?: unknown, baseOverride?: string, tokenOverride: string | null = prefs.token): Promise<string> {
    const url = (baseOverride ?? api.server) + path;
    const resp = await request(method, url, body, tokenOverride, 30000);
    const text = await resp.text();
    if (!resp.ok) {
      let msg: string;
      switch (resp.status) {
        // (With a saved sign-in, 401 means the sign-in itself has run out)
        case 401: msg = tokenOverride ? 'This sign-in is no longer valid. Sign out and sign in again.' : 'Wrong username or password'; break;
        case 404: msg = 'Not found'; break;
        case 502: case 503: case 504:
          msg = `The server is temporarily unavailable (${resp.status}). Please try again later.`; break;
        default: msg = `Server error ${resp.status}`;
      }
      throw new ApiException(msg, resp.status);
    }
    return text;
  },

  /** Raw call for plugin APIs: returns the HTTP status and body instead of throwing on errors */
  async raw(method: string, path: string, body?: unknown, timeoutMs = 75000): Promise<[number, string]> {
    const resp = await request(method, api.server + path, body, prefs.token, timeoutMs);
    return [resp.status, await resp.text()];
  },

  async getObj(path: string): Promise<any> {
    return JSON.parse(await api.call('GET', path));
  },

  async getItems(path: string): Promise<Item[]> {
    const txt = (await api.call('GET', path)).trim();
    const j = JSON.parse(txt);
    const arr: any[] = Array.isArray(j) ? j : j.Items ?? [];
    // A title sent twice would show twice (and confuse the row's keys)
    const seen = new Set<string>();
    return arr.filter(Boolean).map(parseItem).filter(i => !seen.has(i.id) && !!seen.add(i.id));
  },

  // ---------- Auth ----------

  normalizeServer(input: string): string {
    let s = input.trim().replace(/\/+$/, '');
    if (!s.startsWith('http://') && !s.startsWith('https://')) s = `https://${s}`;
    return s;
  },

  async ping(base: string): Promise<string> {
    const o = JSON.parse(await api.call('GET', '/System/Info/Public', undefined, base, null));
    return o.ServerName ?? 'Jellyfin';
  },

  async login(base: string, user: string, pass: string): Promise<void> {
    const o = JSON.parse(await api.call('POST', '/Users/AuthenticateByName', { Username: user, Pw: pass }, base, null));
    saveAuth(base, o);
  },

  /** Returns [secret, code] */
  async quickConnectInitiate(base: string): Promise<[string, string]> {
    const o = JSON.parse(await api.call('POST', '/QuickConnect/Initiate', undefined, base, null));
    return [o.Secret ?? '', o.Code ?? ''];
  },

  async quickConnectCheck(base: string, secret: string): Promise<boolean> {
    const o = JSON.parse(await api.call('GET', `/QuickConnect/Connect?Secret=${enc(secret)}`, undefined, base, null));
    return !!o.Authenticated;
  },

  async quickConnectFinish(base: string, secret: string): Promise<void> {
    const o = JSON.parse(await api.call('POST', '/Users/AuthenticateWithQuickConnect', { Secret: secret }, base, null));
    saveAuth(base, o);
  },

  /** Ends this device's session on the server, so the saved sign-in token stops working. */
  async logout(tok: string | null): Promise<void> {
    if (!tok) return;
    try {
      await api.call('POST', '/Sessions/Logout', undefined, undefined, tok);
    } catch {
      // ignore
    }
  },

  // ---------- Images ----------

  image(itemId: string | null, type: string, tag: string | null, maxWidth: number): string | null {
    if (!itemId) return null;
    const t = tag ? `&tag=${tag}` : '';
    return `${api.server}/Items/${itemId}/Images/${type}?maxWidth=${maxWidth}&quality=90${t}`;
  },

  poster(item: Item, w = 400): string | null {
    if (item.primaryTag && item.type !== 'Episode') return api.image(item.id, 'Primary', item.primaryTag, w);
    if (item.type === 'Episode' && item.seriesPrimaryTag) return api.image(item.seriesId, 'Primary', item.seriesPrimaryTag, w);
    if (item.primaryTag) return api.image(item.id, 'Primary', item.primaryTag, w);
    return null;
  },

  backdrop(item: Item, w = 1920): string | null {
    return item.backdropTag ? api.image(item.backdropItemId ?? item.id, 'Backdrop', item.backdropTag, w) : null;
  },

  /** Landscape still: episode screenshot, else thumb, else backdrop */
  landscape(item: Item, w = 640): string | null {
    if (item.type === 'Episode' && item.primaryTag) return api.image(item.id, 'Primary', item.primaryTag, w);
    if (item.thumbTag) return api.image(item.thumbItemId ?? item.id, 'Thumb', item.thumbTag, w);
    if (item.backdropTag) return api.backdrop(item, w);
    return api.poster(item, w);
  },

  logo(item: Item, w = 800): string | null {
    return item.logoTag ? api.image(item.logoItemId ?? item.id, 'Logo', item.logoTag, w) : null;
  },

  /** Try the photo even when the server didn't send a tag — many people still have one. */
  personImage(p: Person, w = 240): string | null {
    return api.image(p.id, 'Primary', p.imageTag, w);
  },

  async person(id: string): Promise<Item> {
    return parseItem(await api.getObj(`/Items/${id}?userId=${api.userId}`));
  },

  /**
   * Person details with biography. Tries the item endpoint, then the /Persons endpoint, and once more
   * after a short wait (the server may fetch the biography on demand the first time).
   */
  async personWithBio(id: string, name: string): Promise<Item | null> {
    const byName = async (): Promise<Item | null> => {
      try {
        return parseItem(await api.getObj(`/Persons/${enc(name)}?userId=${api.userId}`));
      } catch {
        return null;
      }
    };
    const byId = async (): Promise<Item | null> => {
      try {
        return await api.person(id);
      } catch {
        return null;
      }
    };
    let best = await byId();
    if (!best?.overview.trim()) {
      const b = await byName();
      if (b && (!best || b.overview.trim())) best = b;
    }
    if (!best?.overview.trim()) {
      await new Promise<void>(r => setTimeout(() => r(), 1500));
      const again = (await byId()) ?? (await byName());
      if (again && (!best || again.overview.trim())) best = again;
    }
    return best;
  },

  /** Movies and shows a person appears in */
  filmography: (personId: string) =>
    api.getItems(
      `/Items?userId=${api.userId}&PersonIds=${personId}&Recursive=true&IncludeItemTypes=Movie,Series` +
        `&SortBy=ProductionYear,PremiereDate,SortName&SortOrder=Descending&Fields=${FIELDS}${IMG}`,
    ),

  userImage(): string {
    // With the picture's tag when known, so a new picture shows up instead of the old cached one
    return userImageUrl(api.server, api.userId, prefs.userImageTag ?? 'none');
  },

  /** A saved person's profile picture (null when they have none) */
  profileImage(p: Profile): string | null {
    return p.imageTag ? userImageUrl(p.server, p.userId, p.imageTag) : null;
  },

  // ---------- Browse ----------

  /** The region the person's phone found (Kerala or the rest of India), kept in their account by Android PHOENIXA */
  async sharedRegion(): Promise<string | null> {
    const o = await api.getObj(`/DisplayPreferences/phoenixa?userId=${api.userId}&client=PHOENIXA`);
    const r = o?.CustomPrefs?.region;
    return typeof r === 'string' && r ? r : null;
  },

  async libraries(): Promise<Library[]> {
    const o = await api.getObj(`/UserViews?userId=${api.userId}`);
    const arr: any[] = o.Items ?? [];
    return arr.filter(Boolean).map(x => ({
      id: x.Id ?? '',
      name: x.Name ?? '',
      collectionType: x.CollectionType ?? null,
      primaryTag: x.ImageTags?.Primary ?? null,
    }));
  },

  async featured(limit = 10): Promise<Item[]> {
    const a = await api.getItems(
      `/Items?userId=${api.userId}&IncludeItemTypes=Movie,Series&Recursive=true&SortBy=Random&Limit=${limit}` +
        `&ImageTypes=Backdrop&HasOverview=true&Fields=${FIELDS}${IMG}&IsPlayed=false`,
    );
    if (a.length) return a;
    return api.getItems(
      `/Items?userId=${api.userId}&IncludeItemTypes=Movie,Series&Recursive=true&SortBy=Random&Limit=${limit}` +
        `&ImageTypes=Backdrop&Fields=${FIELDS}${IMG}`,
    );
  },

  /** Fresh copies of these titles (watched tick, progress, favourite), for updating lists in place */
  async itemsByIds(ids: string[]): Promise<Item[]> {
    const all = Array.from(new Set(ids));
    const out: Item[] = [];
    for (let i = 0; i < all.length; i += 60) {
      const part = all.slice(i, i + 60);
      out.push(...(await api.getItems(`/Items?userId=${api.userId}&Ids=${part.join(',')}&Fields=${FIELDS}${IMG}`)));
    }
    return out;
  },
  resume: () => api.getItems(`/UserItems/Resume?userId=${api.userId}&Limit=20&MediaTypes=Video&Fields=${FIELDS}${IMG}`),

  nextUp: () => api.getItems(`/Shows/NextUp?UserId=${api.userId}&Limit=20&Fields=${FIELDS}${IMG}&EnableResumable=false`),

  async nextUpForSeries(seriesId: string): Promise<Item | null> {
    const l = await api.getItems(`/Shows/NextUp?UserId=${api.userId}&SeriesId=${seriesId}&Limit=1&Fields=${FIELDS}${IMG}&EnableResumable=true`);
    return l[0] ?? null;
  },

  latest: (parentId: string) => api.getItems(`/Items/Latest?userId=${api.userId}&ParentId=${parentId}&Limit=24&Fields=${FIELDS}${IMG}`),

  favorites: (types = 'Movie,Series', limit = 40) =>
    api.getItems(`/Items?userId=${api.userId}&Filters=IsFavorite&IncludeItemTypes=${types}&Recursive=true&SortBy=SortName&Limit=${limit}&Fields=${FIELDS}${IMG}`),

  async item(id: string): Promise<Item> {
    return parseItem(await api.getObj(`/Items/${id}?userId=${api.userId}&Fields=${FIELDS},People,Taglines,Studios,MediaSources`));
  },

  /** Trailers, behind the scenes, deleted scenes… stored with the movie or show (not theme songs) */
  async extras(id: string): Promise<Item[]> {
    const get = async (kind: string): Promise<Item[]> => {
      try {
        return await api.getItems(`/Items/${id}/${kind}?userId=${api.userId}&Fields=${FIELDS}`);
      } catch {
        return [];
      }
    };
    const trailers = (await get('LocalTrailers')).map(t => (t.extraType ? t : { ...t, extraType: 'Trailer' }));
    const features = (await get('SpecialFeatures')).filter(f => f.extraType !== 'ThemeSong' && f.extraType !== 'ThemeVideo');
    const seen = new Set<string>();
    return [...trailers, ...features].filter(x => (seen.has(x.id) ? false : (seen.add(x.id), true)));
  },

  seasons: (seriesId: string) => api.getItems(`/Shows/${seriesId}/Seasons?UserId=${api.userId}&Fields=${FIELDS}${IMG}`),

  episodes: (seriesId: string, seasonId?: string | null) =>
    api.getItems(`/Shows/${seriesId}/Episodes?UserId=${api.userId}&Fields=${FIELDS}${IMG}` + (seasonId ? `&SeasonId=${seasonId}` : '')),

  /** Items inside a collection (BoxSet) or folder */
  children: (parentId: string) =>
    api.getItems(`/Items?userId=${api.userId}&ParentId=${parentId}&SortBy=ProductionYear,PremiereDate,SortName&SortOrder=Ascending&Fields=${FIELDS}${IMG}`),

  similar: (id: string) => api.getItems(`/Items/${id}/Similar?UserId=${api.userId}&Limit=16&Fields=${FIELDS}${IMG}`),

  async libraryItems(lib: Library, sortBy: string, sortOrder: string, start: number, limit: number): Promise<[Item[], number]> {
    const types =
      lib.collectionType === 'movies' ? '&IncludeItemTypes=Movie'
        : lib.collectionType === 'tvshows' ? '&IncludeItemTypes=Series'
          : lib.collectionType === 'boxsets' ? '&IncludeItemTypes=BoxSet' : '';
    const o = await api.getObj(
      `/Items?userId=${api.userId}&ParentId=${lib.id}&Recursive=true${types}&SortBy=${sortBy}&SortOrder=${sortOrder}` +
        `&StartIndex=${start}&Limit=${limit}&Fields=${FIELDS}${IMG}`,
    );
    const list: Item[] = (o.Items ?? []).filter(Boolean).map(parseItem);
    return [list, o.TotalRecordCount ?? list.length];
  },

  search: (term: string) =>
    api.getItems(`/Items?userId=${api.userId}&SearchTerm=${enc(term)}&Recursive=true&IncludeItemTypes=Movie,Series,Episode&Limit=60&Fields=${FIELDS}${IMG}`),

  async setFavorite(id: string, fav: boolean): Promise<void> {
    await api.call(fav ? 'POST' : 'DELETE', `/UserFavoriteItems/${id}?userId=${api.userId}`);
  },

  /** [byHand]: the user marked it, so a position remembered on this TV no longer counts */
  async setPlayed(id: string, played: boolean, byHand = true): Promise<void> {
    if (byHand) playedHooks.byHand(id);
    await api.call(played ? 'POST' : 'DELETE', `/UserPlayedItems/${id}?userId=${api.userId}`);
  },
};

export interface ExternalSub {
  url: string;
  language: string | null;
  title: string;
  index: number;
}

export interface PlaybackSource {
  url: string;
  mediaSourceId: string;
  playSessionId: string | null;
  isTranscoding: boolean;
  /** Text subtitles (inside the file or next to it), fetched from the server as WebVTT */
  subs: ExternalSub[];
  /** Jellyfin indexes of audio tracks inside the file, in file order */
  embeddedAudio: number[];
  /** All streams of the chosen version, with language/codec info */
  streams: MediaStreamInfo[];
  defaultAudioIndex: number | null;
  defaultSubtitleIndex: number | null;
  container: string;
}

const TEXT_SUB = new Set(['srt', 'subrip', 'ass', 'ssa', 'vtt', 'webvtt', 'mov_text', 'text', 'smi', 'sami', 'ttml']);

export const playback = {
  async info(itemId: string, startTicks: number, sel: PlaySelection | null): Promise<PlaybackSource> {
    const maxBitrate = prefs.maxBitrateMbps > 0 ? prefs.maxBitrateMbps * 1000000 : 200000000;
    // No transcoding: always the original file (same as "Direct play only" on Android)
    const body: Record<string, unknown> = {
      UserId: api.userId,
      StartTimeTicks: startTicks,
      MaxStreamingBitrate: maxBitrate,
      EnableDirectPlay: true,
      EnableDirectStream: true,
      EnableTranscoding: false,
      AutoOpenLiveStream: true,
      DeviceProfile: deviceProfile(),
    };
    if (sel?.mediaSourceId) body.MediaSourceId = sel.mediaSourceId;
    if (sel?.audioIndex !== null && sel?.audioIndex !== undefined) body.AudioStreamIndex = sel.audioIndex;
    if (sel?.subtitleIndex !== null && sel?.subtitleIndex !== undefined && sel.subtitleIndex >= 0) body.SubtitleStreamIndex = sel.subtitleIndex;

    const o = JSON.parse(await api.call('POST', `/Items/${itemId}/PlaybackInfo?UserId=${api.userId}`, body));
    const playSessionId: string | null = o.PlaySessionId ?? null;
    const sources: any[] = o.MediaSources ?? [];
    const heavy = (x: any) => {
      const v = (x?.MediaStreams ?? []).find((s: any) => s?.Type === 'Video');
      return !!v && tooHeavy(String(v.Codec ?? ''), v.Width ?? 0, v.Height ?? 0);
    };
    const ms = sources.find(x => x?.Id === sel?.mediaSourceId)
      // Nothing chosen: skip a 4K AV1 version this TV can't keep up with, if there's another (Android 2.5.2)
      ?? sources.find(x => !heavy(x)) ?? sources[0];
    if (!ms) throw new ApiException('No playable media');
    const msId: string = ms.Id;
    const container: string = ms.Container ?? '';
    const tok = api.token;

    // Direct play: the server's own stream address (Torvia/TorBox items answer it with a redirect to TorBox)
    const url =
      `${api.server}/Videos/${itemId}/stream?static=true&MediaSourceId=${msId}&ApiKey=${tok}&api_key=${tok}` +
      (playSessionId ? `&PlaySessionId=${playSessionId}` : '') +
      (container ? `&Container=${container}` : '');

    const raw: any[] = ms.MediaStreams ?? [];
    const streams = raw.filter(Boolean).map(parseStream);
    const subs: ExternalSub[] = [];
    for (const s of raw) {
      if (!s || s.Type !== 'Subtitle') continue;
      const codec = String(s.Codec ?? '').toLowerCase();
      if (!s.IsTextSubtitleStream && !TEXT_SUB.has(codec)) continue; // picture subtitles (PGS, DVD) can't be converted
      const idx = s.Index ?? 0;
      subs.push({
        url: `${api.server}/Videos/${itemId}/${msId}/Subtitles/${idx}/0/Stream.vtt?ApiKey=${tok}&api_key=${tok}`,
        language: s.Language ?? null,
        title: s.DisplayTitle ?? `Subtitle ${idx}`,
        index: idx,
      });
    }
    const embeddedAudio = raw.filter(s => s && !s.IsExternal && s.Type === 'Audio').map(s => s.Index ?? 0);
    return {
      url,
      mediaSourceId: msId,
      playSessionId,
      isTranscoding: false,
      subs,
      embeddedAudio,
      streams,
      defaultAudioIndex: typeof ms.DefaultAudioStreamIndex === 'number' ? ms.DefaultAudioStreamIndex : null,
      defaultSubtitleIndex: typeof ms.DefaultSubtitleStreamIndex === 'number' ? ms.DefaultSubtitleStreamIndex : null,
      container,
    };
  },

  /** [ticks] null: still playing, but without a position (a title of unknown length, see the player) */
  body(itemId: string, src: PlaybackSource, ticks: number | null, paused: boolean, audioIndex: number | null, subIndex: number | null) {
    return {
      ItemId: itemId,
      MediaSourceId: src.mediaSourceId,
      PlaySessionId: src.playSessionId,
      PositionTicks: ticks === null ? null : Math.max(0, Math.round(ticks)),
      IsPaused: paused,
      CanSeek: true,
      PlayMethod: 'DirectPlay',
      AudioStreamIndex: audioIndex,
      SubtitleStreamIndex: subIndex ?? -1,
    };
  },

  async start(b: object) {
    try { await api.call('POST', '/Sessions/Playing', b); } catch { /* ignore */ }
  },
  async progress(b: object) {
    try { await api.call('POST', '/Sessions/Playing/Progress', b); } catch { /* ignore */ }
  },
  async stopped(b: object) {
    try { await api.call('POST', '/Sessions/Playing/Stopped', b); } catch { /* ignore */ }
  },
};

const FIELDS = 'Overview,Genres,PrimaryImageAspectRatio,ProductionYear,CommunityRating,OfficialRating,ChildCount,MediaStreams';
const IMG = '&EnableImageTypes=Primary,Backdrop,Logo,Thumb&ImageTypeLimit=1';

function saveAuth(base: string, o: any) {
  prefs.server = base;
  prefs.token = o.AccessToken ?? null;
  prefs.userId = o.User?.Id ?? null;
  prefs.userName = o.User?.Name ?? null;
  const tag = o.User?.PrimaryImageTag;
  prefs.userImageTag = tag && tag !== 'null' ? String(tag) : null;
  prefs.saveCurrentAsProfile();
}
