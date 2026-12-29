import AsyncStorage from '@amazon-devices/react-native-async-storage__async-storage';
import { api } from '../data/jellyfin';
import { prefs } from '../data/prefs';
import { tr } from '../i18n';

/**
 * Live TV (same as Android PHOENIXA 2.7.x LiveTv.kt): the person's own M3U playlists, playlists the server owner shares
 * through Torvia, and the server's own Live TV. Playlists belong to this TV, not to a profile. PHOENIXA itself brings
 * no playlist and no channels.
 */
export interface Playlist { id: string; name: string; url: string }

export interface Channel {
  name: string;
  url: string;
  logo: string | null;
  group: string;
  /** What some servers insist on */
  userAgent?: string | null;
  referer?: string | null;
  /** A channel of the server's own Live TV: the server is asked for its stream when it's opened */
  itemId?: string | null;
  /** …and what's on there now */
  now?: string | null;
}

export type SourceKind = 'Own' | 'Shared' | 'Server';
export interface LiveSource { key: string; name: string; kind: SourceKind; url: string }
export interface ChannelGroup { name: string; channels: Channel[] }

const K = 'phoenixa.live.';
interface FromServer { profile: string | null; shared: LiveSource[]; tv: boolean }

class HttpStatus extends Error {
  constructor(public code: number) {
    super(`HTTP ${code}`);
  }
}

/** At most this many (a list of a whole provider can be endless, a TV's memory isn't) */
const MOST = 20000;

type Listener = () => void;

class LiveTvImpl {
  playlists: Playlist[] = [];
  activeId: string | null = null;
  private chosen: string | null = null;
  private fromServer: FromServer = { profile: null, shared: [], tv: false };
  private serverSaved: Record<string, FromServer> = {};

  /** The shown source's channels by group, in the playlist's own order; null = not read yet */
  groups: ChannelGroup[] | null = null;
  loading = false;
  error: string | null = null;
  /** Whose [groups] these are */
  private shownId: string | null = null;

  /** The channels the player goes through, and the one it's on (the list shows that one when it's back) */
  playing: Channel[] = [];
  playingIndex = -1;

  private listeners = new Set<Listener>();
  private ready: Promise<void> | null = null;

  subscribe(l: Listener): () => void {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  }
  private changed() {
    this.listeners.forEach(l => l());
  }

  /** Reads what was kept on this TV (once, at start) */
  load(): Promise<void> {
    if (!this.ready) {
      this.ready = (async () => {
        try {
          const [list, active, source, srv] = await Promise.all([
            AsyncStorage.getItem(K + 'list'), AsyncStorage.getItem(K + 'active'), AsyncStorage.getItem(K + 'source'), AsyncStorage.getItem(K + 'server'),
          ]);
          const l = JSON.parse(list ?? '[]');
          this.playlists = Array.isArray(l) ? l.filter((p: any) => p && p.id && p.url).map((p: any) => ({ id: String(p.id), name: String(p.name ?? ''), url: String(p.url) })) : [];
          this.activeId = active || null;
          this.chosen = source || null;
          this.serverSaved = JSON.parse(srv ?? '{}') ?? {};
        } catch {
          // nothing kept yet
        }
        this.person(prefs.activeKey ?? null);
        this.changed();
      })();
    }
    return this.ready;
  }

  get active(): Playlist | null {
    return this.playlists.find(p => p.id === this.activeId) ?? null;
  }
  get shared(): LiveSource[] {
    return this.fromServer.shared;
  }
  get sources(): LiveSource[] {
    const a = this.active;
    return [
      ...this.fromServer.shared,
      ...(a ? [{ key: a.id, name: a.name, kind: 'Own' as const, url: a.url }] : []),
      ...(this.fromServer.tv ? [{ key: 'jf|' + this.fromServer.profile, name: tr("Server's Live TV"), kind: 'Server' as const, url: '' }] : []),
    ];
  }
  get source(): LiveSource | null {
    const l = this.sources;
    return l.find(s => s.key === this.chosen) ?? l[0] ?? null;
  }

  show(s: LiveSource) {
    this.chosen = s.key;
    AsyncStorage.setItem(K + 'source', s.key).catch(() => {});
    this.open();
    this.changed();
  }

  /** Another person signed in: at once what the server had for them last time */
  person(profile: string | null) {
    if (this.fromServer.profile === profile && profile !== null) return;
    const saved = (profile && this.serverSaved[profile]) || null;
    this.fromServer = { profile, shared: saved?.shared ?? [], tv: !!saved?.tv };
    if (this.shownId !== this.source?.key) {
      this.groups = null;
      this.error = null;
      this.shownId = null;
    }
    this.changed();
  }

  private sharedFrom(a: any, profile: string | null): LiveSource[] {
    if (!Array.isArray(a)) return [];
    return a
      .filter((o: any) => o && String(o.id ?? '').trim())
      .map((o: any) => ({ key: `sh|${profile}|${o.id}`, name: String(o.name ?? '').trim() || tr('Live TV'), kind: 'Shared' as const, url: String(o.id) }));
  }

  /** Asks the server again: a playlist switched on, off or changed in Torvia shows by itself */
  async askServer() {
    await this.load();
    const profile = prefs.activeKey;
    if (!profile || !api.isLoggedIn) return;
    this.person(profile);
    const ask = async (path: string): Promise<[number, string] | null> => {
      try {
        return await api.raw('GET', path, undefined, 20000);
      } catch {
        return null;
      }
    };
    const [a, b] = await Promise.all([
      ask('/TorviaLive/Playlists'),
      ask(`/LiveTv/Channels?userId=${api.userId}&limit=1&enableUserData=false`),
    ]);
    if (prefs.activeKey !== profile) return;
    let list: any[] | null = null;
    if (a?.[0] === 200) {
      try {
        list = JSON.parse(a[1])?.playlists ?? [];
      } catch {
        list = null;
      }
    } else if (a && [401, 403, 404].includes(a[0])) list = [];
    let tv: boolean | null = null;
    if (b?.[0] === 200) {
      try {
        tv = (JSON.parse(b[1])?.TotalRecordCount ?? 0) > 0;
      } catch {
        tv = null;
      }
    } else if (b && [401, 403, 404].includes(b[0])) tv = false;
    const next: FromServer = { profile, shared: list ? this.sharedFrom(list, profile) : this.fromServer.shared, tv: tv ?? this.fromServer.tv };
    if (JSON.stringify(next) === JSON.stringify(this.fromServer)) return;
    // Playlists taken away or changed: their saved channels go too
    this.fromServer.shared.filter(o => !next.shared.some(n => n.key === o.key)).forEach(o => AsyncStorage.removeItem(this.key(o.key)).catch(() => {}));
    this.fromServer = next;
    this.serverSaved[profile] = next;
    AsyncStorage.setItem(K + 'server', JSON.stringify(this.serverSaved)).catch(() => {});
    if (this.shownId !== null && this.shownId !== this.source?.key) {
      this.groups = null;
      this.shownId = null;
      this.open();
    }
    this.changed();
  }

  /** Signed out or removed here: nothing the server gave them stays on this device */
  forget(profile: string) {
    const saved = this.serverSaved[profile];
    (saved?.shared ?? []).forEach(s => AsyncStorage.removeItem(this.key(s.key)).catch(() => {}));
    AsyncStorage.removeItem(this.key('jf|' + profile)).catch(() => {});
    delete this.serverSaved[profile];
    AsyncStorage.setItem(K + 'server', JSON.stringify(this.serverSaved)).catch(() => {});
  }

  private keep(l: Playlist[]) {
    this.playlists = l;
    AsyncStorage.setItem(K + 'list', JSON.stringify(l)).catch(() => {});
  }

  activate(id: string | null) {
    this.activeId = id;
    if (id) AsyncStorage.setItem(K + 'active', id).catch(() => {});
    else AsyncStorage.removeItem(K + 'active').catch(() => {});
    if (id) {
      this.chosen = id;
      AsyncStorage.setItem(K + 'source', id).catch(() => {});
    }
    if (this.shownId !== this.source?.key) {
      this.groups = null;
      this.error = null;
      this.shownId = null;
    }
    if (this.source) this.open();
    this.changed();
  }

  remove(id: string) {
    this.keep(this.playlists.filter(p => p.id !== id));
    AsyncStorage.removeItem(K + 'ch.' + id).catch(() => {});
    if (this.activeId === id) this.activate(null);
    this.changed();
  }

  /** What was typed or pasted, as a link that can be opened; null = that isn't a link */
  tidy(text: string): string | null {
    let t = text.trim().replace(/^["<>]+|["<>]+$/g, '').trim();
    if (!t || /\s/.test(t)) return null;
    if (!t.includes('://')) t = 'https://' + t;
    if (!/^https?:\/\//i.test(t)) return null;
    // The page of a file on GitHub: the file itself
    const m = /^https?:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/]+)\/(?:blob|raw)\/(.+)$/i.exec(t);
    if (m) t = `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3].split('?')[0].replace(/^refs\/heads\//, '')}`;
    const host = /^https?:\/\/(?:[^@/]*@)?([^/:?#]+)/i.exec(t.split('|')[0])?.[1] ?? '';
    return host.includes('.') || host.toLowerCase() === 'localhost' || host.includes(':') ? t : null;
  }

  private nameFrom(url: string): string {
    let last = url.split('?')[0].replace(/\/+$/, '');
    last = last.slice(last.lastIndexOf('/') + 1) || url.split('://')[1] || '';
    try {
      last = decodeURIComponent(last);
    } catch {
      // as it is
    }
    return last.replace(/\.m3u8?$/i, '').slice(0, 40) || 'M3U';
  }

  /**
   * Adds a playlist (or changes [old]) once its channels could really be read, and makes it the active one.
   * Returns what went wrong, or null.
   */
  async add(link: string, name: string, old?: Playlist | null): Promise<string | null> {
    await this.load();
    let url = this.tidy(link);
    if (!url) return tr("That isn't a link");
    let list: Channel[];
    try {
      list = await this.read(url);
    } catch (e) {
      // Typed without http(s): perhaps the server only knows the plain one
      const plain = !link.includes('://') ? url.replace('https://', 'http://') : null;
      let second: Channel[] | null = null;
      if (plain) {
        try {
          second = await this.read(plain);
        } catch {
          second = null;
        }
      }
      if (!second) return this.why(e);
      url = plain!;
      list = second;
    }
    if (!list.length) return tr('No channels found in this link');
    // The same link again: that one is used, not a second copy
    const same = old ?? this.playlists.find(p => p.url === url) ?? null;
    const p: Playlist = {
      id: same?.id ?? `p${Date.now()}`,
      name: name.trim().slice(0, 60) || (!old && same?.name) || this.nameFrom(url),
      url,
    };
    await this.store(p.id, list);
    this.keep(same ? this.playlists.map(x => (x.id === p.id ? p : x)) : [...this.playlists, p]);
    this.shownId = p.id;
    this.error = null;
    this.groups = byGroup(list);
    this.activate(p.id);
    return null;
  }

  private why(e: any): string {
    if (e instanceof HttpStatus) return e.code === 404 ? tr('There is no file at that link') : tr('The server answered {0}', e.code);
    if (/resolve|host|ENOTFOUND|getaddrinfo/i.test(String(e?.message ?? ''))) return tr("Can't find that address");
    return tr("Couldn't open that link");
  }

  /** Live TV is opened: what was saved shows at once, and it's looked at for changes now and then */
  open(now = false) {
    const p = this.source;
    if (!p) return;
    (async () => {
      if (this.shownId !== p.key || !this.groups) {
        if (this.shownId !== p.key) {
          this.groups = null;
          this.error = null;
        }
        const saved = await this.restore(p.key);
        if (this.source?.key !== p.key) return;
        if (saved) {
          this.groups = byGroup(saved.list);
          this.shownId = p.key;
          this.changed();
        }
        // (The server's own Live TV: what's on now is always asked)
        const age = p.kind === 'Server' ? Infinity : saved ? Date.now() - saved.at : Infinity;
        if (now || !this.groups || age > 30 * 60000 || age < 0) await this.refresh(p);
      } else if (now) await this.refresh(p);
    })();
  }

  private busy: Promise<void> | null = null;
  private async refresh(p: LiveSource) {
    while (this.busy) await this.busy;
    if (this.source?.key !== p.key) return;
    let done: () => void = () => {};
    this.busy = new Promise<void>(r => (done = r));
    this.loading = true;
    this.changed();
    try {
      let list: Channel[];
      if (p.kind === 'Own') list = await this.read(p.url);
      else if (p.kind === 'Shared') {
        const [code, body] = await api.raw('GET', '/TorviaLive/Playlists/' + encodeURIComponent(p.url) + '/m3u', undefined, 60000);
        if (code !== 200) throw new HttpStatus(code);
        list = parseM3u(body);
      } else list = await liveChannels();
      if (!list.length) {
        if (!this.groups) this.error = tr('No channels found in this link');
      } else {
        await this.store(p.key, list);
        if (this.source?.key === p.key) {
          this.groups = byGroup(list);
          this.shownId = p.key;
          this.error = null;
        }
      }
    } catch (e) {
      // (No internet: the saved ones stay)
      if (!this.groups && this.source?.key === p.key) this.error = this.why(e);
    } finally {
      this.loading = false;
      this.busy = null;
      done();
      this.changed();
    }
  }

  // ---- Kept on this TV, so it opens at once ----
  private key(id: string) {
    let h = 0;
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
    return K + 'ch.' + (id.includes('|') ? 's' + (h >>> 0).toString(16) : id);
  }
  private async store(id: string, l: Channel[]) {
    try {
      const short = l.map(c => [c.name, c.url, c.group, c.logo ?? null, c.userAgent ?? null, c.referer ?? null, c.itemId ?? null]);
      await AsyncStorage.setItem(this.key(id), JSON.stringify({ at: Date.now(), l: short }));
    } catch {
      // too big to keep: read again next time
    }
  }
  private async restore(id: string): Promise<{ at: number; list: Channel[] } | null> {
    try {
      const raw = await AsyncStorage.getItem(this.key(id));
      if (!raw) return null;
      const o = JSON.parse(raw);
      const list: Channel[] = (o.l ?? []).map((a: any[]) => ({
        name: a[0], url: a[1], group: a[2], logo: a[3], userAgent: a[4], referer: a[5], itemId: a[6],
      }));
      return list.length ? { at: o.at ?? 0, list } : null;
    } catch {
      return null;
    }
  }

  // ---- Reading the M3U ----
  private async read(url: string): Promise<Channel[]> {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 40000);
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'PHOENIXA', 'Cache-Control': 'no-cache' }, signal: ctl.signal });
      if (!r.ok) throw new HttpStatus(r.status);
      return parseM3u(await r.text());
    } finally {
      clearTimeout(t);
    }
  }

  // ---- From the phone to the TV ----
  /** A playlist sent from the phone: saved, and used right away. Returns what to say. */
  async fromPhone(link: string, name: string): Promise<string> {
    const e = await this.add(link, name);
    return e ?? tr("{0} was added from your phone. It's under Live TV", this.active?.name ?? name);
  }
}

function byGroup(l: Channel[]): ChannelGroup[] {
  const m = new Map<string, Channel[]>();
  l.forEach(c => {
    const g = m.get(c.group);
    if (g) g.push(c);
    else m.set(c.group, [c]);
  });
  return [...m.entries()].map(([name, channels]) => ({ name, channels }));
}

function attr(line: string, key: string): string | null {
  const i = line.toLowerCase().indexOf(key.toLowerCase() + '="');
  if (i < 0) return null;
  const from = i + key.length + 2;
  const to = line.indexOf('"', from);
  if (to < 0) return null;
  return line.slice(from, to).trim() || null;
}

// (A header may only have plain characters: anything else would stop the player)
const clean = (h: string | null | undefined) => (h ? h.replace(/[^ -~]/g, '').trim() || null : null);

export function parseM3u(text: string): Channel[] {
  const out: Channel[] = [];
  let name: string | null = null;
  let logo: string | null = null;
  let group = '';
  let ua: string | null = null;
  let ref: string | null = null;
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  for (const raw of lines) {
    if (out.length >= MOST) break;
    const line = raw.trim();
    if (!line) continue;
    if (/^#EXTINF/i.test(line)) {
      // The name comes after the first comma that isn't inside quotes (links to pictures can have commas too)
      let comma = -1;
      let quoted = false;
      for (let i = 0; i < line.length; i++) {
        if (line[i] === '"') quoted = !quoted;
        else if (line[i] === ',' && !quoted) {
          comma = i;
          break;
        }
      }
      const head = comma >= 0 ? line.slice(0, comma) : line;
      name = (comma >= 0 ? line.slice(comma + 1).trim() : '') || attr(head, 'tvg-name') || '?';
      const l = attr(head, 'tvg-logo');
      logo = l && /^http/i.test(l) ? l : null;
      group = attr(head, 'group-title') ?? '';
      ua = attr(head, 'http-user-agent');
      ref = attr(head, 'http-referrer') ?? attr(head, 'http-referer');
    } else if (/^#EXTGRP:/i.test(line)) group = line.slice(8).trim();
    else if (/^#EXTVLCOPT:/i.test(line)) {
      const body = line.slice(11);
      const k = body.split('=')[0].trim().toLowerCase();
      const v = body.includes('=') ? body.slice(body.indexOf('=') + 1).trim() : '';
      if (v) {
        if (k === 'http-user-agent') ua = v;
        if (k === 'http-referrer' || k === 'http-referer') ref = v;
      }
    } else if (line.startsWith('#')) continue;
    else if (name !== null) {
      // "link|User-Agent=…&Referer=…", as Kodi writes it
      const bar = line.indexOf('|');
      if (bar >= 0) {
        line.slice(bar + 1).split('&').forEach(p => {
          let v = p.includes('=') ? p.slice(p.indexOf('=') + 1).trim() : '';
          try {
            v = decodeURIComponent(v);
          } catch {
            // as it is
          }
          const k = p.split('=')[0].trim().toLowerCase();
          if (v) {
            if (k === 'user-agent') ua = v;
            if (k === 'referer' || k === 'referrer') ref = v;
          }
        });
      }
      const url = (bar >= 0 ? line.slice(0, bar) : line).trim();
      if (url.includes('://')) out.push({ name, url, logo, group: group.trim() || tr('Other'), userAgent: clean(ua), referer: clean(ref) });
      name = null;
      logo = null;
      ua = null;
      ref = null;
    }
  }
  return out;
}

// ---------- The server's own Live TV ----------

/** Its channels with what's on now: favourites first, then all of them, radio by itself */
export async function liveChannels(): Promise<Channel[]> {
  const o = await api.getObj(`/LiveTv/Channels?userId=${api.userId}&addCurrentProgram=true&enableImages=true&enableUserData=true&limit=5000`);
  const a: any[] = o?.Items ?? [];
  const all = a.filter(Boolean).map(c => {
    const id = String(c.Id);
    const tag = c.ImageTags?.Primary ?? null;
    const number = c.ChannelNumber ?? c.Number ?? null;
    const radio = String(c.ChannelType ?? '').toLowerCase() === 'radio';
    const ch: Channel = {
      name: (number ? `${number}  ` : '') + String(c.Name ?? ''),
      url: `jellyfin://${id}`,
      logo: tag ? api.image(id, 'Primary', tag, 300) : null,
      group: radio ? tr('Radio') : tr('All channels'),
      itemId: id,
      now: c.CurrentProgram?.Name ?? null,
    };
    return { ch, fav: c.UserData?.IsFavorite === true };
  });
  const radio = tr('Radio');
  return [
    ...all.filter(x => x.fav).map(x => ({ ...x.ch, group: tr('Favorites') })),
    ...all.map(x => x.ch).sort((p, q) => Number(p.group === radio) - Number(q.group === radio)),
  ];
}

export interface LiveStream { url: string; hls: boolean; liveStreamId: string | null; playSessionId: string | null; mediaSourceId: string }

/** Opens a channel: the server tunes in and hands it on as a stream (as it is, when this TV can play it) */
export async function openChannel(id: string, profile: any): Promise<LiveStream> {
  const body = {
    UserId: api.userId, AutoOpenLiveStream: true, EnableDirectPlay: false, EnableDirectStream: true, EnableTranscoding: true,
    AllowVideoStreamCopy: true, AllowAudioStreamCopy: true, DeviceProfile: profile, MaxStreamingBitrate: 120000000,
  };
  const o = JSON.parse(await api.call('POST', `/Items/${id}/PlaybackInfo?UserId=${api.userId}`, body));
  const ms = o?.MediaSources?.[0];
  if (!ms) throw new Error(tr('No playable media'));
  const live: string | null = ms.LiveStreamId ?? null;
  const sent: string | null = ms.TranscodingUrl ?? null;
  const token = prefs.token ?? '';
  const url = sent
    ? api.server + sent + (/api_?key/i.test(sent) ? '' : (sent.includes('?') ? '&' : '?') + `ApiKey=${token}`)
    : `${api.server}/Videos/${id}/stream?static=true&MediaSourceId=${ms.Id}&ApiKey=${token}&api_key=${token}` + (live ? '&LiveStreamId=' + encodeURIComponent(live) : '');
  return { url, hls: !!sent && sent.includes('.m3u8'), liveStreamId: live, playSessionId: o.PlaySessionId ?? null, mediaSourceId: String(ms.Id) };
}

/** Tells the server a channel is being watched ('' = now, '/Progress', '/Stopped': it lets go of the channel) */
export async function reportLive(what: '' | '/Progress' | '/Stopped', id: string, s: LiveStream, paused = false) {
  try {
    await api.call('POST', `/Sessions/Playing${what}`, {
      ItemId: id, MediaSourceId: s.mediaSourceId, PlaySessionId: s.playSessionId, LiveStreamId: s.liveStreamId, CanSeek: false, IsPaused: paused, PlayMethod: 'DirectStream',
    });
    // ("/Stopped" closes the channel's stream too. Closing it once more would take it away from others who watch it)
  } catch {
    // the server will let go by itself
  }
}

export const LiveTv = new LiveTvImpl();

export const channelCount = (n: number) => (n === 1 ? tr('1 channel') : tr('{0} channels', n));
