import AsyncStorage from '@amazon-devices/react-native-async-storage__async-storage';
import { ApiException, api, playback, playedHooks } from './jellyfin';
import { Item } from './models';
import { prefs } from './prefs';

/**
 * Where each title was left, kept on this TV first and then made sure of on the server (Android 2.5.1).
 *
 * The server alone isn't enough: the last message can get lost (app closed, no internet), Jellyfin
 * forgets the first 5 % of a film, and it calls a title "watched" at once when it doesn't know how long
 * it is (new TorBox titles). So the position is written here every few seconds while playing, and after
 * playback the server is asked what it saved and corrected if needed. What couldn't be sent waits and
 * goes out when PHOENIXA next has a connection.
 */
interface Mark {
  id: string;
  seriesId: string | null;
  positionMs: number;
  durationMs: number;
  ended: boolean;
  at: number;
  sent: boolean;
}

const KEY = 'phoenixa.positions';
let marks: Record<string, Mark> = {};
let loaded = false;
let busy: Promise<boolean> | null = null;
let retry: ReturnType<typeof setTimeout> | null = null;
let version = 0;
const listeners = new Set<() => void>();

const profile = () => prefs.activeKey ?? '';
const key = (id: string) => profile() + '|' + id.replace(/-/g, '').toLowerCase();
/** In the credits: the server's own rule decides whether that counts as watched */
const nearEnd = (m: Mark) => m.durationMs > 0 && m.positionMs >= m.durationMs * 0.9;
const mine = () => {
  const p = profile() + '|';
  return Object.keys(marks).filter(k => k.startsWith(p)).map(k => marks[k]);
};
const persist = () => AsyncStorage.setItem(KEY, JSON.stringify(marks)).catch(() => {});

function ticksToMs(t: number) {
  return Math.max(0, Math.round(t / 10000));
}

export const WatchPosition = {
  /** Read once at start (before the first Play can ask) */
  async load() {
    if (loaded) return;
    try {
      const raw = await AsyncStorage.getItem(KEY);
      if (raw) marks = { ...JSON.parse(raw), ...marks };
    } catch {
      // nothing kept
    }
    loaded = true;
  },

  /** Goes up when the server has a new position, so open pages can show it */
  get version() {
    return version;
  },
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },

  save(item: Item, positionMs: number, durationMs: number, ended = false) {
    const dur = durationMs > 0 ? durationMs : item.runTimeTicks / 10000;
    marks[key(item.id)] = {
      id: item.id, seriesId: item.seriesId ?? null, positionMs: Math.max(0, Math.round(positionMs)),
      durationMs: Math.round(dur), ended, at: Date.now(), sent: false,
    };
    persist();
  },

  /** The place to go on from, when this TV knows better than the page that was pressed: ms, or null */
  resumeMs(id: string): number | null {
    const m = marks[key(id)];
    if (!m) return null;
    // Once the server has it, the page may still show the older position for a moment
    if (m.sent && (nearEnd(m) || Date.now() - m.at > 60000)) return null;
    return m.ended ? 0 : m.positionMs;
  },

  /** The episode of this show that was left half-way and couldn't be sent to the server yet */
  unsentEpisode(seriesId: string): string | null {
    const l = mine().filter(m => m.seriesId === seriesId && !m.sent).sort((a, b) => b.at - a.at)[0];
    return l && !l.ended ? l.id : null;
  },

  /** Marked as watched / not watched by hand: that counts now, not the old position */
  forget(id: string) {
    let changed = false;
    mine().filter(m => m.id === id || m.seriesId === id).forEach(m => {
      delete marks[key(m.id)];
      changed = true;
    });
    if (changed) persist();
  },

  /** Sends what's waiting; what fails is tried again a little later */
  sync() {
    WatchPosition.syncNow().then(ok => {
      if (!ok) WatchPosition.later();
    });
  },

  /** After playback: tells the server it stopped, then makes sure the position is really there */
  stopped(item: Item, body: object | null) {
    (async () => {
      if (body) await playback.stopped(body);
      if (!(await WatchPosition.syncNow())) WatchPosition.later();
    })();
  },

  /** True when nothing is left waiting */
  syncNow(): Promise<boolean> {
    if (busy) return busy.then(() => WatchPosition.syncNow());
    busy = (async () => {
      if (!api.isLoggedIn) return true;
      let all = true;
      let changed = false;
      const p = profile();
      for (const m of mine().filter(x => !x.sent).sort((a, b) => a.at - b.at)) {
        const k = key(m.id);
        let ok = true;
        let gone = false;
        try {
          await settle(m);
        } catch (e) {
          ok = false;
          gone = e instanceof ApiException && (e.code === 400 || e.code === 404);
        }
        if (profile() !== p) return true;
        if (ok || gone) {
          changed = true;
          // Unless it moved on meanwhile (it's playing again)
          if (marks[k]?.at === m.at) marks[k] = { ...m, sent: true };
        } else all = false;
      }
      // Old, finished business
      const old = Date.now() - 24 * 3600000;
      Object.keys(marks).forEach(k => {
        if (marks[k].sent && marks[k].at < old) delete marks[k];
      });
      persist();
      if (changed) {
        version++;
        listeners.forEach(f => f());
      }
      return all;
    })().finally(() => {
      busy = null;
    });
    return busy;
  },

  /** Tries again by itself in a minute (and every time PHOENIXA opens), until it's sent */
  later() {
    if (retry) clearTimeout(retry);
    let n = 0;
    const again = () => {
      retry = setTimeout(async () => {
        retry = null;
        if (!(await WatchPosition.syncNow()) && ++n < 30) again();
      }, 60000);
    };
    again();
  },
};

/** Compares the server's position with ours and corrects it */
async function settle(m: Mark) {
  const s = await watchState(m.id);
  // Watched further on another device since then: that one counts
  if (Date.now() - m.at > 120000 && s.lastPlayedAt > m.at + 120000) return;
  if (m.ended) {
    if (!s.played || s.positionTicks > 0) await api.setPlayed(m.id, true, false);
    return;
  }
  if (nearEnd(m) && s.played) return;
  // Only just opened: nothing worth going back to
  if (m.positionMs < 15000) return;
  if (s.played || Math.abs(ticksToMs(s.positionTicks) - m.positionMs) > 2000) await setPosition(m.id, m.positionMs * 10000, m.at);
}

/** What the server saved about a title for this user */
async function watchState(id: string) {
  const u = (await api.getObj(`/Users/${api.userId}/Items/${id}`))?.UserData ?? {};
  const d = typeof u.LastPlayedDate === 'string' ? Date.parse(u.LastPlayedDate.slice(0, 19) + 'Z') : NaN;
  return { positionTicks: Number(u.PlaybackPositionTicks ?? 0), played: !!u.Played, lastPlayedAt: isNaN(d) ? 0 : d };
}

/** Writes the resume position itself (Jellyfin's own rules can throw a reported position away) */
export async function setPosition(id: string, ticks: number, watchedAt: number) {
  const body = {
    PlaybackPositionTicks: Math.round(ticks), Played: false,
    LastPlayedDate: new Date(watchedAt).toISOString().slice(0, 19) + 'Z',
  };
  try {
    await api.call('POST', `/UserItems/${id}/UserData?userId=${api.userId}`, body);
  } catch (e) {
    // Older servers have it at another address
    if (!(e instanceof ApiException) || (e.code !== 404 && e.code !== 405)) throw e;
    await api.call('POST', `/Users/${api.userId}/Items/${id}/UserData`, body);
  }
}

// Marked watched / not watched by hand anywhere: the position kept here no longer counts
playedHooks.byHand = id => WatchPosition.forget(id);
