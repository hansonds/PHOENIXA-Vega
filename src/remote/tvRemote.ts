import { AppState } from 'react-native';
import { api } from '../data/jellyfin';
import { prefs } from '../data/prefs';
import { nav } from '../nav/navigator';
import { pressBack } from '../nav/back';
import { onRemoteFieldChange, remoteField } from './remoteField';
import { remoteMove, remoteSelect } from '../components/focus';
import { VoiceSearch } from '../search/voiceSearch';
import { SyncPlay, heardElsewhere, setOtherMessages } from '../syncplay/syncplay';
import { LiveTv } from '../live/liveTv';
import { ServerMessages } from '../data/serverMessages';
import { setPendingSelection } from '../player/launcher';

/**
 * While PHOENIXA is on the screen it stays connected to the server, so a phone signed in as the same person
 * (Android PHOENIXA, or another Jellyfin app) can be its remote (Android 2.7.x TvRemote): play a title on this TV,
 * play / pause / skip, Back, Home, search, open a title. (Vega lets an app press its own arrow keys only on its
 * own remote, so the phone's arrows aren't offered.)
 */
type Listener = (command: string, data: any) => void;
const players = new Set<Listener>();

/** The player listens here for Playstate commands (PlayPause, Pause, Unpause, Stop, Seek…) */
export function onRemotePlaystate(l: Listener): () => void {
  players.add(l);
  return () => {
    players.delete(l);
  };
}

/** A player that uses the arrows itself (seeking, changing channel) while its buttons are hidden: true = done */
type KeyListener = (dir: 'up' | 'down' | 'left' | 'right') => boolean;
const keyListeners = new Set<KeyListener>();
export function onRemoteKey(l: KeyListener): () => void {
  keyListeners.add(l);
  return () => {
    keyListeners.delete(l);
  };
}

let ws: WebSocket | null = null;
let who: string | null = null;
let tries = 0;
let notBefore = 0;
let beat = 30000;
let alive: ReturnType<typeof setInterval> | null = null;
let looking: ReturnType<typeof setInterval> | null = null;
let front = true;

function close() {
  if (alive) clearInterval(alive);
  alive = null;
  const old = ws;
  ws = null;
  who = null;
  try {
    old?.close(1000, 'bye');
  } catch {
    // already closed
  }
}

/** Connected as the person who is signed in now? Looked at every few seconds, as profiles can be switched */
function look() {
  if (!front) return;
  const now = api.isLoggedIn && prefs.activeKey ? `${prefs.activeKey}${prefs.token}` : null;
  if (now !== who) {
    close();
    who = now;
    tries = 0;
  }
  if (!ws && now) open();
}

function open() {
  if (tries > 0 && Date.now() < notBefore) return;
  const token = prefs.token;
  if (!token) return;
  const url = api.server.replace(/\/+$/, '').replace(/^https:\/\//, 'wss://').replace(/^http:\/\//, 'ws://') +
    `/socket?ApiKey=${token}&api_key=${token}&deviceId=${encodeURIComponent(prefs.deviceId)}`;
  let sock: WebSocket;
  try {
    const WS: any = WebSocket;
    sock = new WS(url, undefined, { headers: { Authorization: api.authHeader() } });
  } catch {
    return;
  }
  ws = sock;
  sock.onopen = () => {
    if (ws !== sock) return;
    tries = 0;
    introduce();
  };
  sock.onmessage = (e: any) => {
    if (ws !== sock) return;
    try {
      heard(String(e.data));
    } catch {
      // ignore a bad message
    }
  };
  const lost = () => {
    if (ws !== sock) return;
    ws = null;
    if (alive) clearInterval(alive);
    alive = null;
    tries++;
    notBefore = Date.now() + Math.min(60000, 3000 * tries * tries);
  };
  sock.onerror = lost;
  sock.onclose = lost;
}

/** Tells the server which buttons this TV understands */
function introduce() {
  const body = {
    PlayableMediaTypes: ['Video'],
    // (The arrows and OK too: Android PHOENIXA on the phone shows this TV as its remote only when it has them)
    SupportedCommands: ['MoveUp', 'MoveDown', 'MoveLeft', 'MoveRight', 'Select', 'Back', 'GoHome', 'GoToSearch', 'SendString', 'DisplayContent'],
    SupportsMediaControl: true,
    // (The one free text of a device that others see: which text box is chosen here, never what's in it)
    AppStoreUrl: (() => {
      const f = remoteField();
      return f ? `phoenixa-typing|${f.editing ? 1 : 0}|${f.password ? 1 : 0}|${f.label}` : '';
    })(),
  };
  api.raw('POST', '/Sessions/Capabilities/Full', body).catch(() => {});
}

function keepAlive() {
  if (alive) clearInterval(alive);
  alive = setInterval(() => {
    try {
      ws?.send(JSON.stringify({ MessageType: 'KeepAlive' }));
    } catch {
      // the connection is going: it's opened again
    }
  }, beat);
}

function heard(text: string) {
  const m = JSON.parse(text);
  switch (m.MessageType) {
    case 'ForceKeepAlive':
      beat = (Math.max(10, Number(m.Data) || 60) * 1000) / 2;
      keepAlive();
      return;
    case 'SyncPlayGroupUpdate':
    case 'SyncPlayCommand':
      heardElsewhere(text);
      return;
  }
  command(m);
}

/** A button of the phone (or "Play on" of another Jellyfin app) */
function command(m: any) {
  const d = m.Data;
  if (!d || !front || !api.isLoggedIn) return;
  const top = nav.current.kind;
  if (top === 'Login' || top === 'Profiles') return;
  switch (m.MessageType) {
    case 'GeneralCommand':
      general(String(d.Name ?? ''), d.Arguments ?? {});
      return;
    case 'Playstate': {
      if (top !== 'Player' && top !== 'LivePlayer') return;
      const c = String(d.Command ?? '');
      if (c === 'Stop') {
        players.size ? players.forEach(l => l('Stop', d)) : nav.back();
        return;
      }
      players.forEach(l => l(c, d));
      return;
    }
    case 'Play': {
      const ids: string[] = d.ItemIds ?? [];
      const id = ids[d.StartIndex ?? 0];
      if (!id || (d.PlayCommand ?? 'PlayNow') !== 'PlayNow') return;
      const start = d.StartPositionTicks == null ? 0 : Number(d.StartPositionTicks) || 0;
      // This TV is in a watch party: it starts for the whole group
      if (SyncPlay.inGroup) {
        api.item(id).then(it => SyncPlay.playForEveryone(it)).catch(() => {});
        return;
      }
      // Play on TV from the phone: with the version, sound and subtitles chosen there
      const index = (k: string) => (d[k] == null ? null : Number(d[k]));
      const sel = { mediaSourceId: d.MediaSourceId ? String(d.MediaSourceId) : null, audioIndex: index('AudioStreamIndex'), subtitleIndex: index('SubtitleStreamIndex') };
      setPendingSelection(sel.mediaSourceId != null || sel.audioIndex != null || sel.subtitleIndex != null ? sel : null);
      // One thing plays at a time
      if (top === 'Player' || top === 'LivePlayer') nav.back();
      nav.push({ kind: 'Player', itemId: id, startTicks: start });
      return;
    }
  }
}

function leavePlayer() {
  if (nav.current.kind === 'Player' || nav.current.kind === 'LivePlayer') nav.back();
}

function general(name: string, args: any) {
  const move = ({ MoveUp: 'up', MoveDown: 'down', MoveLeft: 'left', MoveRight: 'right' } as const)[name as 'MoveUp'];
  if (move) {
    for (const l of keyListeners) if (l(move)) return;
    remoteMove(move);
    return;
  }
  switch (name) {
    case 'Select':
      remoteSelect();
      break;
    case 'Back':
      pressBack();
      break;
    case 'GoHome':
      leavePlayer();
      nav.tab({ kind: 'Home' });
      break;
    case 'GoToSearch':
      VoiceSearch.open(null, false);
      break;
    case 'SendString': {
      // Typed on the phone: into the text box that's chosen here
      if (args.PhoenixaText !== undefined || args.PhoenixaDone !== undefined) {
        const f = remoteField();
        if (f) {
          if (args.PhoenixaText !== undefined) f.set(String(args.PhoenixaText).slice(0, 4000));
          if (String(args.PhoenixaDone) === 'true') setTimeout(() => f.done(), 0);
        }
        break;
      }
      // A playlist sent from the phone (Settings → IPTV M3U)
      if (String(args.PhoenixaPlaylist ?? '').trim()) {
        LiveTv.fromPhone(String(args.PhoenixaPlaylist), String(args.PhoenixaPlaylistName ?? '')).then(say => ServerMessages.say(say));
        break;
      }
      const q = String(args.String ?? '').trim().slice(0, 120);
      if (q) VoiceSearch.open(q, false);
      break;
    }
    case 'DisplayContent': {
      const id = String(args.ItemId ?? '');
      if (!id) break;
      leavePlayer();
      nav.push({ kind: 'Detail', itemId: id });
      break;
    }
  }
}

/** Starts with the app: connected while PHOENIXA is in front, closed when it goes to the background */
export function startTvRemote(): () => void {
  onRemoteFieldChange(() => {
    if (ws && ws.readyState === 1) introduce();
  });
  setOtherMessages(command);
  looking = setInterval(look, 5000);
  setTimeout(look, 1500);
  const sub = AppState.addEventListener('change', s => {
    front = s === 'active';
    if (front) look();
    else close();
  });
  return () => {
    if (looking) clearInterval(looking);
    looking = null;
    sub.remove();
    close();
  };
}
