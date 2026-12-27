/*
 * SyncPlay ("Watch together"), ported from Android PHOENIXA (syncplay/SyncPlay.kt).
 *
 * Watch the same thing at the same time as other people on the server. It is Jellyfin's own
 * SyncPlay, so it also works together with the Jellyfin web page and the official apps.
 *
 * Pressing play / pause / seek doesn't act on the video directly: it asks the server, and the
 * server tells everyone in the group (us included) exactly when to do it. A live connection
 * (WebSocket) to the server carries those commands.
 */
import { WatchPosition } from '../data/watchPosition';
import { useSyncExternalStore } from 'react';
import { api } from '../data/jellyfin';
import { Item, isEpisode } from '../data/models';
import { prefs } from '../data/prefs';

/** What the SyncPlay engine needs from the video player */
export interface SyncTarget {
  /** The item in the player right now (null while nothing is loaded) */
  readonly syncItemId: string | null;
  readonly syncPositionMs: number;
  readonly syncPlayWhenReady: boolean;
  readonly syncReady: boolean;
  syncLoad(itemId: string, startMs: number): void;
  syncPlay(): void;
  syncPause(): void;
  syncSeek(ms: number): void;
  syncStop(): void;
}

export interface SyncGroup {
  id: string;
  name: string;
  members: string[];
  state: string;
}

/** Ids in one form (some servers write them with dashes) */
export const sameId = (a: string | null | undefined, b: string | null | undefined) =>
  !!a && !!b && a.replace(/-/g, '').toLowerCase() === b.replace(/-/g, '').toLowerCase();
const norm = (s: string) => s.replace(/-/g, '').toLowerCase();

/** ISO time from the server (it can have 7 decimals, which Date.parse doesn't always take) */
function parseIso(s: string | null | undefined): number | null {
  if (!s) return null;
  const t = Date.parse(s.replace(/(\.\d{3})\d+/, '$1'));
  return isNaN(t) ? null : t;
}

const strings = (a: unknown): string[] => (Array.isArray(a) ? a.filter(x => typeof x === 'string' && x.trim() !== '') : []);

// ---------------------------------------------------------------- observable state

let group: SyncGroup | null = null;
/** Short messages for the on-screen banner ("Divya joined") */
let notice: { n: number; text: string } | null = null;
/** The Watch together menu is open; item = the title it was opened for (null in the player) */
let sheet: { item: Item | null } | null = null;
/** A title the group started while no player was open: the app opens the player for it */
let pendingStart: { itemId: string; startTicks: number } | null = null;

let version = 0;
const listeners = new Set<() => void>();
function emit() {
  version++;
  listeners.forEach(l => l());
}

function say(text: string) {
  notice = { n: Date.now() + Math.random(), text };
  emit();
}

// ---------------------------------------------------------------- connection

let ws: WebSocket | null = null;
let wsOpen = false;
let keepAlive: ReturnType<typeof setInterval> | null = null;
let timeLoop: ReturnType<typeof setTimeout> | null = null;
let reconnects = 0;

/** Server clock minus ours, in ms (so we act at the same moment as everyone else) */
let offsetMs = 0;
let rttMs = 100;
const serverNow = () => Date.now() + offsetMs;

// the group's queue
let playlist: Array<{ itemId: string; playlistItemId: string }> = [];
let playingIndex = -1;
let playlistItemId: string | null = null;
let itemId: string | null = null;

// player link
let target: SyncTarget | null = null;
let awaitingReady = false;
let reportedBuffering = false;
let suppressBufferingUntil = 0;
let lastCommandKey: string | null = null;
let scheduled: ReturnType<typeof setTimeout> | null = null;
/** While playing: the server's (time, position) to check we haven't drifted */
let anchor: { when: number; pos: number } | null = null;
let lastCorrection = 0;
let driftLoop: ReturnType<typeof setInterval> | null = null;

const delay = (ms: number) => new Promise<void>(r => setTimeout(() => r(), ms));
async function waitFor(cond: () => boolean, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) return false;
    await delay(100);
  }
  return true;
}

function clearScheduled() {
  if (scheduled) clearTimeout(scheduled);
  scheduled = null;
}

function deniedText(code: number, what: string) {
  return code === 401 || code === 403
    ? `Your account isn't allowed to ${what} SyncPlay groups. The server owner can allow it under Dashboard → Users → SyncPlay.`
    : `Couldn't ${what} the group (error ${code}).`;
}

async function raw(method: string, path: string, body?: unknown): Promise<[number, string]> {
  try {
    return await api.raw(method, path, body);
  } catch {
    return [-1, ''];
  }
}

/** Creating or joining didn't work: close the connection again when we're in no group (returns the message) */
function idle(msg: string): string {
  if (!group) left(null);
  return msg;
}

function left(msg: string | null) {
  group = null;
  playlist = [];
  playingIndex = -1;
  playlistItemId = null;
  itemId = null;
  anchor = null;
  awaitingReady = false;
  reportedBuffering = false;
  clearScheduled();
  if (driftLoop) clearInterval(driftLoop);
  driftLoop = null;
  if (timeLoop) clearTimeout(timeLoop);
  timeLoop = null;
  if (keepAlive) clearInterval(keepAlive);
  keepAlive = null;
  const old = ws;
  ws = null;
  wsOpen = false;
  try {
    old?.close(1000, 'bye');
  } catch {
    // already closed
  }
  if (msg) say(msg);
  else emit();
}

async function connect(): Promise<boolean> {
  if (ws && wsOpen) return true;
  openSocket();
  return waitFor(() => wsOpen, 8000);
}

function openSocket() {
  const token = prefs.token;
  if (!token) return;
  const url =
    api.server.replace(/^https:\/\//, 'wss://').replace(/^http:\/\//, 'ws://') +
    `/socket?ApiKey=${token}&api_key=${token}&deviceId=${encodeURIComponent(prefs.deviceId)}`;
  let sock: WebSocket;
  try {
    // React Native's WebSocket takes headers as a third argument
    const WS: any = WebSocket;
    sock = new WS(url, undefined, { headers: { Authorization: api.authHeader() } });
  } catch {
    return;
  }
  ws = sock;
  sock.onopen = () => {
    if (ws !== sock) return;
    wsOpen = true;
    reconnects = 0;
    startClockSync();
  };
  sock.onmessage = (e: any) => {
    if (ws !== sock) return;
    try {
      onSocketMessage(String(e.data));
    } catch {
      // ignore a bad message
    }
  };
  sock.onerror = () => {
    if (ws === sock) dropped();
  };
  sock.onclose = () => {
    if (ws === sock) dropped();
  };
}

/** Connection lost: reconnect while we're in a group (the server keeps us in it) */
function dropped() {
  wsOpen = false;
  ws = null;
  if (keepAlive) clearInterval(keepAlive);
  keepAlive = null;
  if (!group) return;
  if (reconnects >= 5) {
    left('SyncPlay connection lost');
    return;
  }
  reconnects++;
  say('Reconnecting to SyncPlay…');
  setTimeout(() => {
    if (group && ws === null) openSocket();
  }, 2000 * reconnects);
}

function send(type: string, data?: unknown) {
  try {
    ws?.send(JSON.stringify(data === undefined ? { MessageType: type } : { MessageType: type, Data: data }));
  } catch {
    // not connected
  }
}

/** The server uses only one of a TV's connections: a watch party's messages can come through the remote's one */
export function heardElsewhere(text: string) {
  try {
    onSocketMessage(text);
  } catch {
    // ignore a bad message
  }
}

function onSocketMessage(text: string) {
  const msg = JSON.parse(text);
  switch (msg?.MessageType) {
    case 'ForceKeepAlive': {
      const every = (Math.max(10, Number(msg.Data) || 60) * 1000) / 2;
      if (keepAlive) clearInterval(keepAlive);
      send('KeepAlive');
      keepAlive = setInterval(() => send('KeepAlive'), every);
      break;
    }
    case 'SyncPlayGroupUpdate':
      if (msg.Data) onGroupUpdate(msg.Data);
      break;
    case 'SyncPlayCommand':
      if (msg.Data) onCommand(msg.Data);
      break;
    default:
      // A phone remote's buttons can come through this connection too
      otherMessages?.(msg);
  }
}

let otherMessages: ((msg: any) => void) | null = null;
/** The TV remote takes the messages that aren't for a watch party */
export function setOtherMessages(f: (msg: any) => void) {
  otherMessages = f;
}

/** Works out how far our clock is from the server's (a few quick round trips; the fastest wins) */
/** Where the server tells its time (moved in newer Jellyfin) */
let timePath = '/GetUtcTime';
let clockGen = 0;
function startClockSync() {
  if (timeLoop) clearTimeout(timeLoop);
  // A reconnect starts a new loop: the old one (maybe halfway through its round trips) stops itself
  const gen = ++clockGen;
  const round = async () => {
    if (gen !== clockGen) return;
    let best: { rtt: number; off: number } | null = null;
    for (let i = 0; i < 4; i++) {
      const t0 = Date.now();
      const [code, body] = await raw('GET', timePath);
      // (Jellyfin 13 has it at a new address, with new names)
      if (code === 404) timePath = timePath === '/GetUtcTime' ? '/System/Time' : '/GetUtcTime';
      const t3 = Date.now();
      if (code === 200) {
        try {
          const o = JSON.parse(body);
          const t1 = parseIso(o.RequestReceptionTime ?? o.ReceiveTime);
          const t2 = parseIso(o.ResponseTransmissionTime ?? o.RespondTime);
          if (t1 !== null && t2 !== null) {
            const rtt = t3 - t0 - (t2 - t1);
            const off = (t1 - t0 + (t2 - t3)) / 2;
            if (!best || rtt < best.rtt) best = { rtt, off };
          }
        } catch {
          // skip this round trip
        }
      }
      await delay(150);
    }
    if (gen !== clockGen) return;
    if (best) {
      offsetMs = best.off;
      rttMs = Math.max(1, best.rtt);
      if (group) raw('POST', '/SyncPlay/Ping', { Ping: rttMs });
    }
    if (ws && gen === clockGen) timeLoop = setTimeout(round, best ? 60000 : 10000);
  };
  round();
}

// ---------------------------------------------------------------- from the server

function onGroupUpdate(u: any) {
  switch (u.Type) {
    case 'GroupJoined': {
      const d = u.Data ?? {};
      group = {
        id: d.GroupId ?? u.GroupId ?? '',
        name: d.GroupName ?? 'SyncPlay',
        members: strings(d.Participants),
        state: d.State ?? 'Idle',
      };
      say(`You joined ${group.name}`);
      break;
    }
    case 'UserJoined': {
      const who = String(u.Data ?? '');
      if (group) group = { ...group, members: Array.from(new Set([...group.members, who].filter(Boolean))) };
      if (who.trim()) say(`${who} joined`);
      else emit();
      break;
    }
    case 'UserLeft': {
      const who = String(u.Data ?? '');
      if (group) group = { ...group, members: group.members.filter(m => m !== who) };
      if (who.trim()) say(`${who} left`);
      else emit();
      break;
    }
    case 'GroupLeft':
      left(null);
      break;
    case 'NotInGroup':
    case 'GroupDoesNotExist':
      left('The SyncPlay group has ended');
      break;
    case 'CreateGroupDenied':
    case 'JoinGroupDenied':
      say("Your account isn't allowed to use SyncPlay");
      break;
    case 'LibraryAccessDenied':
      say("Someone in the group can't see this title");
      break;
    case 'StateUpdate': {
      const st = u.Data?.State;
      if (!st) return;
      if (group) group = { ...group, state: st };
      if (st === 'Waiting') say('Waiting for everyone…');
      else emit();
      break;
    }
    case 'PlayQueue':
      if (u.Data) onPlayQueue(u.Data);
      break;
  }
}

function onPlayQueue(d: any) {
  const a: any[] = Array.isArray(d.Playlist) ? d.Playlist : [];
  playlist = a.filter(Boolean).map(o => ({ itemId: norm(String(o.ItemId ?? '')), playlistItemId: String(o.PlaylistItemId ?? '') }));
  playingIndex = typeof d.PlayingItemIndex === 'number' ? d.PlayingItemIndex : -1;
  const now = playlist[playingIndex];
  if (!now) {
    playlistItemId = null;
    itemId = null;
    target?.syncStop();
    emit();
    return;
  }
  const changed = now.playlistItemId !== playlistItemId || d.Reason === 'NewPlaylist';
  playlistItemId = now.playlistItemId;
  itemId = now.itemId;
  if (!changed) {
    emit();
    return;
  }
  const startMs = Math.floor((Number(d.StartPositionTicks) || 0) / 10000);
  anchor = null;
  lastCommandKey = null;
  awaitingReady = true;
  reportedBuffering = false;
  if (target) target.syncLoad(now.itemId, startMs);
  else pendingStart = { itemId: now.itemId, startTicks: startMs * 10000 };
  emit();
}

function onCommand(c: any) {
  const pid = String(c.PlaylistItemId ?? '');
  if (playlistItemId && pid && pid !== playlistItemId) return;
  const key = `${c.Command}${c.When}${c.PositionTicks}`;
  if (key === lastCommandKey) return;
  lastCommandKey = key;
  const t = target;
  if (!t || !itemId || !sameId(t.syncItemId, itemId)) return;
  const whenServer = parseIso(c.When) ?? serverNow();
  const whenLocal = whenServer - offsetMs;
  const posMs = Math.floor((Number(c.PositionTicks) || 0) / 10000);
  clearScheduled();
  const now = Date.now();

  switch (c.Command) {
    case 'Unpause':
      anchor = { when: whenServer, pos: posMs };
      if (whenLocal > now) {
        if (Math.abs(t.syncPositionMs - posMs) > 400) quietSeek(t, posMs);
        scheduled = setTimeout(() => t.syncPlay(), whenLocal - now);
      } else {
        const expected = posMs + (now - whenLocal);
        if (Math.abs(t.syncPositionMs - expected) > 400) quietSeek(t, expected);
        t.syncPlay();
      }
      startDriftCheck();
      break;
    case 'Pause': {
      anchor = null;
      const run = () => {
        t.syncPause();
        if (Math.abs(t.syncPositionMs - posMs) > 400) quietSeek(t, posMs);
      };
      if (whenLocal > now) scheduled = setTimeout(run, whenLocal - now);
      else run();
      break;
    }
    case 'Seek':
      anchor = null;
      t.syncPause();
      t.syncSeek(posMs);
      awaitingReady = true;
      // Already there (no loading needed): say we're ready straight away
      setTimeout(() => {
        if (awaitingReady && target?.syncReady) sendReady();
      }, 600);
      break;
    case 'Stop':
      anchor = null;
      t.syncStop();
      break;
  }
}

/** A small correction seek that shouldn't make the whole group wait */
function quietSeek(t: SyncTarget, ms: number) {
  suppressBufferingUntil = Date.now() + 3000;
  t.syncSeek(Math.max(0, ms));
}

/** Every few seconds while playing: if we've drifted more than a second from the group, jump back in line */
function startDriftCheck() {
  if (driftLoop) clearInterval(driftLoop);
  driftLoop = setInterval(() => {
    if (!group) return;
    const t = target;
    const a = anchor;
    if (!t || !a || !t.syncPlayWhenReady || !t.syncReady) return;
    const expected = a.pos + (serverNow() - a.when);
    const now = Date.now();
    if (Math.abs(t.syncPositionMs - expected) > 1200 && now - lastCorrection > 6000) {
      lastCorrection = now;
      quietSeek(t, expected);
    }
  }, 2500);
}

function sendReady() {
  const t = target;
  if (!t) return;
  reportedBuffering = false;
  awaitingReady = false;
  report('/SyncPlay/Ready', t);
}

function report(path: string, t: SyncTarget) {
  raw('POST', path, {
    When: new Date(serverNow()).toISOString(),
    PositionTicks: Math.max(0, Math.round(t.syncPositionMs)) * 10000,
    IsPlaying: t.syncPlayWhenReady,
    PlaylistItemId: playlistItemId,
  });
}

/** Play: this one, and for episodes the ones after it, so the group carries on to the next episode together */
async function queueFor(item: Item, fromStart: boolean): Promise<[string[], number]> {
  let start: Item | null;
  if (item.type === 'Series') {
    start = await api.nextUpForSeries(item.id);
    if (!start) {
      const eps = await api.episodes(item.id);
      start = eps.find(e => !e.played) ?? eps[0] ?? null;
    }
  } else if (item.type === 'Season') {
    const eps = await api.episodes(item.seriesId ?? '', item.id);
    start = eps.find(e => !e.played) ?? eps[0] ?? null;
  } else {
    start = item;
  }
  if (!start) return [[], 0];
  // (The place kept on this TV comes first: the server may not have it yet)
  const kept = WatchPosition.resumeMs(start.id);
  const ticks = fromStart ? 0 : kept !== null ? kept * 10000 : start.played ? 0 : start.playbackPositionTicks;
  if (!isEpisode(start) || !start.seriesId) return [[start.id], ticks];
  const all = await api.episodes(start.seriesId);
  // Specials (season 0) aren't "next" after a normal episode
  const eps = start.parentIndexNumber === 0 ? all : all.filter(e => e.parentIndexNumber !== 0);
  const i = eps.findIndex(e => e.id === start!.id);
  return [i < 0 ? [start.id] : eps.slice(i, i + 30).map(e => e.id), ticks];
}

// ---------------------------------------------------------------- public

export const SyncPlay = {
  get group() {
    return group;
  },
  get inGroup() {
    return group !== null;
  },
  get notice() {
    return notice;
  },
  get sheet() {
    return sheet;
  },
  /** What the group is watching right now (null when nothing) */
  get currentItemId() {
    return itemId;
  },
  get playerOpen() {
    return target !== null;
  },
  get hasNext() {
    return playingIndex >= 0 && playingIndex < playlist.length - 1;
  },

  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },

  openSheet(item: Item | null) {
    sheet = { item };
    emit();
  },
  closeSheet() {
    sheet = null;
    emit();
  },
  say,

  /** The title the group started while no player was open (taken once) */
  takePendingStart() {
    const p = pendingStart;
    pendingStart = null;
    return p;
  },
  get hasPendingStart() {
    return pendingStart !== null;
  },

  async listGroups(): Promise<SyncGroup[]> {
    const [code, body] = await raw('GET', '/SyncPlay/List');
    if (code !== 200) return [];
    try {
      const a = JSON.parse(body);
      return (Array.isArray(a) ? a : []).filter(Boolean).map((o: any) => ({
        id: o.GroupId ?? '', name: o.GroupName ?? 'Watch party', members: strings(o.Participants), state: o.State ?? '',
      }));
    } catch {
      return [];
    }
  },

  /** Create a group and (optionally) start a title in it. Returns an error message, or null when it worked. */
  async create(startWith: Item | null): Promise<string | null> {
    if (!(await connect())) return "Couldn't connect to the server for SyncPlay.";
    const [code] = await raw('POST', '/SyncPlay/New', { GroupName: `${prefs.userName ?? 'PHOENIXA'}'s watch party` });
    if (code < 200 || code > 299) return idle(deniedText(code, 'create'));
    if (!(await waitFor(() => group !== null, 6000))) return idle("The server didn't answer. Try again.");
    if (startWith) await SyncPlay.playForEveryone(startWith);
    return null;
  },

  async join(id: string): Promise<string | null> {
    if (!(await connect())) return "Couldn't connect to the server for SyncPlay.";
    const [code] = await raw('POST', '/SyncPlay/Join', { GroupId: id });
    if (code < 200 || code > 299) return idle(deniedText(code, 'join'));
    if (!(await waitFor(() => group !== null, 6000))) return idle("The server didn't answer. Try again.");
    return null;
  },

  leave() {
    raw('POST', '/SyncPlay/Leave');
    left('You left SyncPlay');
  },

  /** Play a title for everyone in the group (series/season: the next episode, followed by the rest) */
  async playForEveryone(item: Item, fromStart = false) {
    let ids: string[];
    let ticks: number;
    try {
      [ids, ticks] = await queueFor(item, fromStart);
    } catch {
      say("Couldn't start that title");
      return;
    }
    if (!ids.length) {
      say('Nothing to play');
      return;
    }
    const [code] = await raw('POST', '/SyncPlay/SetNewQueue', { PlayingQueue: ids, PlayingItemPosition: 0, StartPositionTicks: ticks });
    if (code < 200 || code > 299) say("Couldn't start it for the group");
  },

  // ---- from our player ----
  attach(t: SyncTarget) {
    target = t;
    emit();
  },
  detach(t: SyncTarget) {
    if (target === t) {
      target = null;
      clearScheduled();
      emit();
    }
  },

  /** The player is loading / ready: tell the group, so nobody runs ahead */
  onPlayerState(t: SyncTarget, buffering: boolean) {
    if (!group || target !== t || !playlistItemId || !sameId(t.syncItemId, itemId)) return;
    if (buffering) {
      if (Date.now() < suppressBufferingUntil || reportedBuffering) return;
      reportedBuffering = true;
      report('/SyncPlay/Buffering', t);
    } else if (t.syncReady && (reportedBuffering || awaitingReady)) {
      sendReady();
    }
  },

  requestPause() {
    raw('POST', '/SyncPlay/Pause');
  },
  requestUnpause() {
    raw('POST', '/SyncPlay/Unpause');
  },
  requestSeek(ms: number) {
    raw('POST', '/SyncPlay/Seek', { PositionTicks: Math.max(0, Math.round(ms)) * 10000 });
  },
  requestNext() {
    if (playlistItemId) raw('POST', '/SyncPlay/NextItem', { PlaylistItemId: playlistItemId });
  },
  /** Our copy reached the end: move the group on to the next episode, if there is one */
  onEnded(): boolean {
    if (!SyncPlay.hasNext) return false;
    SyncPlay.requestNext();
    return true;
  },

  /**
   * Back to the group's video after closing the player: where it should open (the server then tells
   * us exactly where to be). Null when the group isn't watching anything.
   */
  rejoinPosition(): { itemId: string; startTicks: number } | null {
    if (!itemId || target) return null;
    const posMs = anchor ? anchor.pos + (serverNow() - anchor.when) : 0;
    awaitingReady = true;
    reportedBuffering = false;
    lastCommandKey = null;
    return { itemId, startTicks: Math.max(0, posMs) * 10000 };
  },
};

/** Re-renders the caller whenever the group, its messages or the menu change */
export function useSyncPlay(): number {
  return useSyncExternalStore(SyncPlay.subscribe, () => version);
}
