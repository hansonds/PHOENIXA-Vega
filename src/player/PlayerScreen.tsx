import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, AppState, ScrollView, StyleSheet, View, findNodeHandle } from 'react-native';
import { Text } from '../components/Text';
import { HWEvent, Pressable, useTVEventHandler } from '@amazon-devices/react-native-kepler';
import { KeplerCaptionsView, KeplerVideoSurfaceView, TextTrack, VideoPlayer, W3CMediaTurboModule } from '@amazon-devices/react-native-w3cmedia';
import { ApiException, ExternalSub, PlaybackSource, api, playback } from '../data/jellyfin';
import { Lang } from '../data/lang';
import { RemoteSubs } from '../data/remoteSubs';
import { WatchPosition, setPosition as writePosition } from '../data/watchPosition';
import { Item, MediaStreamInfo, PlaySelection, episodeLabel, isEpisode } from '../data/models';
import { prefs } from '../data/prefs';
import { useBack } from '../nav/back';
import { nav } from '../nav/navigator';
import { FocusSurface } from '../components/FocusSurface';
import { noteFocus, requestFocus, useRemoteTarget } from '../components/focus';
import { Icon, IconName } from '../components/Icon';
import { NetImage } from '../components/NetImage';
import { TitleOrLogo } from '../components/TitleOrLogo';
import { NovaButton, NovaLoader, clockText, formatTime } from '../components/Widgets';
import { SidePanel } from '../components/OptionSheet';
import { PauseScreensaver } from './PauseScreensaver';
import { dp, sp } from '../theme/scale';
import { Fixed, NovaType, accentH, alpha, usePalette, grad } from '../theme/theme';
import { onRemoteKey, onRemotePlaystate } from '../remote/tvRemote';
import { heavyAv1, isDts, isUnplayableAudio, tooBig, tooBigText } from './deviceProfile';
import { Adjusting, Cue, SUB_COLOURS, SubAdjustBox, SubLook, SubtitleLayer, cuesAt, loadCues, stepSubtitle } from './SubtitleLayer';
import { pendingSelection } from './launcher';
import { SubtitleSearch } from '../components/SubtitleSearch';
import { SyncPlay, SyncTarget, sameId, useSyncPlay } from '../syncplay/syncplay';

/**
 * Settings → "Test the player": short H.264 / AAC MP4 samples. If one can't be reached
 * (the address no longer exists), the next one is tried.
 */
export const PLAYER_TEST_ID = '__player_test__';
const TEST_URLS = [
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
  'https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_1MB.mp4',
  'https://download.blender.org/peach/bigbuckbunny_movies/BigBuckBunny_320x180.mp4',
  'https://edge-vod-media.cdn01.net/encoded/0000169/0169306/video_1880k/A57CBB0FF.mp4',
];

function testItem(): Item {
  return {
    id: PLAYER_TEST_ID, name: 'Player test (H.264 / AAC)', type: 'Movie', overview: 'A short sample video that every Vega device can play.',
    year: null, communityRating: null, criticRating: null, officialRating: null, runTimeTicks: 0, genres: [], primaryTag: null,
    backdropTag: null, backdropItemId: null, logoTag: null, logoItemId: null, thumbTag: null, thumbItemId: null, seriesId: null,
    seriesName: null, seriesPrimaryTag: null, seasonId: null, indexNumber: null, parentIndexNumber: null, childCount: null,
    playbackPositionTicks: 0, playedPercentage: null, played: false, isFavorite: false, unplayedCount: null, collectionType: null,
    people: [], taglines: [], studios: [], streams: [], premiereDate: null, endDate: null, locations: [], mediaSources: [], path: null,
    extraType: null, remoteTrailers: [],
  };
}

function testSource(n: number): PlaybackSource {
  return {
    url: TEST_URLS[Math.min(n, TEST_URLS.length - 1)], mediaSourceId: 'test', playSessionId: null, isTranscoding: false, subs: [], embeddedAudio: [], streams: [],
    defaultAudioIndex: null, defaultSubtitleIndex: null, container: 'mp4',
  };
}

/** The final address of a stream after the server's redirects (the original address if it can't tell). */
async function resolveUrl(url: string): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(url, { headers: { Range: 'bytes=0-0' }, signal: ctrl.signal });
    const final = r.url;
    return final && /^https?:\/\//.test(final) ? final : url;
  } catch {
    return url;
  } finally {
    clearTimeout(timer);
  }
}

/** Asks the server for the first bytes of the file the same way the player does, and says what happened. */
async function probe(url: string): Promise<string> {
  const ctrl = new AbortController();
  const t0 = Date.now();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(url, { headers: { Range: 'bytes=0-65535' }, signal: ctrl.signal });
    const ms = Date.now() - t0;
    let host = '';
    try {
      host = (r.url || url).split('/')[2] ?? '';
    } catch {
      host = '';
    }
    const len = r.headers.get('content-length') ?? '?';
    const type = r.headers.get('content-type') ?? '?';
    return `HTTP ${r.status} in ${(ms / 1000).toFixed(1)} s from ${host} (${type}, ${len} bytes)`;
  } catch (e: any) {
    return e?.name === 'AbortError' ? 'no answer within 20 s (very slow or blocked connection)' : `failed (${e?.message ?? 'network error'})`;
  } finally {
    clearTimeout(timer);
  }
}

/** What Vega's video player can't do, in words */
export const HTTP_ONLY = "This TV's video player only starts videos from an https:// address, and this one is http://.\nSign in with your server's https:// address to play it.";

interface Current {
  itemId: string;
  startTicks: number;
  sel: PlaySelection | null;
  /** Audio streams already tried and failed (DTS without passthrough) */
  failedAudio: number[];
  /** Automatic retries after a network error */
  retries: number;
  /** Watch together: load and wait, the group starts together */
  paused: boolean;
  /** Set up again while paused (another sound, a retry): stays paused (Android 2.5.3) */
  hold?: boolean;
  n: number;
}

/**
 * The video player. Plays the original file straight from the server (no transcoding),
 * with the same controls as Android PHOENIXA.
 */
export function PlayerScreen({ itemId, startTicks, sync = false, active }: { itemId: string; startTicks: number; sync?: boolean; active: boolean }) {
  const [cur, setCur] = useState<Current>(() => ({
    itemId, startTicks, sel: sync ? null : pendingSelection, failedAudio: [], retries: 0, paused: sync, n: 0,
  }));
  // Each player session moves on only once (next, restart, new group video or leaving): the player's
  // error event and a failed play() can both report the same failure, and an ending video can meet a
  // group stop, which would otherwise restart twice or press Back twice (closing the page behind too)
  const handled = useRef(-1);
  const once = (n: number) => {
    if (handled.current === n) return false;
    handled.current = n;
    return true;
  };
  return (
    <View style={{ flex: 1, backgroundColor: '#000000' }}>
      <PlayerSession
        key={cur.n}
        cur={cur}
        active={active}
        onNext={next => once(cur.n) && setCur(c => ({ itemId: next.id, startTicks: 0, sel: null, failedAudio: [], retries: 0, paused: false, n: c.n + 1 }))}
        // Set up again (another sound, a retry): a paused video stays paused (Android 2.5.3)
        onRestart={(ticks, sel, failedAudio, retries, paused = false) =>
          once(cur.n) && setCur(c => ({ itemId: c.itemId, startTicks: ticks, sel, failedAudio, retries, paused: false, hold: paused && !sync, n: c.n + 1 }))}
        onSyncLoad={(id, ticks) => once(cur.n) && setCur(c => ({ itemId: id, startTicks: ticks, sel: null, failedAudio: [], retries: 0, paused: true, n: c.n + 1 }))}
        onExit={() => {
          if (!once(cur.n)) return;
          // Only when the player is still the page on screen (Back may already have closed it)
          if (nav.current.kind === 'Player') nav.back();
        }}
      />
    </View>
  );
}

type Panel = 'none' | 'subs' | 'audio' | 'speed' | 'quick' | 'subsearch' | 'second' | 'look' | 'secondsearch';

/** A second subtitle just downloaded: picked when the player has set the video up again */
let secondHint: { itemId: string; index: number } | null = null;
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const FIT_LABELS = ['Fit to screen', 'Zoom to fill', 'Stretch'];
const FIT_MODES: Array<'fit' | 'fill' | 'strech'> = ['fit', 'fill', 'strech'];

function PlayerSession({
  cur, active, onNext, onRestart, onSyncLoad, onExit,
}: {
  cur: Current;
  active: boolean;
  onNext: (next: Item) => void;
  onRestart: (ticks: number, sel: PlaySelection, failedAudio: number[], retries: number, paused?: boolean) => void;
  onSyncLoad: (itemId: string, startTicks: number) => void;
  onExit: () => void;
}) {
  const P = usePalette();
  useSyncPlay();
  // The Watch together menu is open over the player: it keeps the remote's highlight
  const syncSheet = SyncPlay.sheet !== null;
  const video = useRef<VideoPlayer | null>(null);
  const surfaceHandle = useRef<string | null>(null);
  const captionHandle = useRef<string | null>(null);
  const srcRef = useRef<PlaybackSource | null>(null);
  const subTracks = useRef(new Map<number, TextTrack>());
  const listeners = useRef<Array<[string, (e: any) => void]>>([]);
  const started = useRef(false);
  const disposed = useRef(false);

  const [item, setItem] = useState<Item | null>(null);
  const itemRef = useRef<Item | null>(null);
  itemRef.current = item;
  /** The last real place in the video (while a stream is set up again the player says 0) */
  // (starts at the resume point: until the player has jumped there, that's where the title is)
  const lastPos = useRef<number | null>(cur.startTicks > 0 ? cur.startTicks / 10000 : null);
  /** Played to the end (the next page may open before the player is closed) */
  const endedRef = useRef(false);
  /** The TV's rate was changed for this video (put back on close) */
  const rateSet = useRef(false);
  const [src, setSrc] = useState<PlaybackSource | null>(null);
  const [ready, setReady] = useState(false); // metadata loaded
  const [inited, setInited] = useState(false); // player ready and its address set: show the video surface
  const [error, setError] = useState<string | null>(null);
  const [buffering, setBuffering] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0); // ms
  const [duration, setDuration] = useState(0); // ms
  const [overlay, setOverlay] = useState(true);
  const [panel, setPanel] = useState<Panel>('none');
  const [showInfo, setShowInfo] = useState(false);
  const [speed, setSpeed] = useState(1);
  // Every video starts Fit to screen
  const [fit, setFitState] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [nextEpisode, setNextEpisode] = useState<Item | null>(null);
  const [audioIndex, setAudioIndex] = useState<number | null>(null);
  const [subIndex, setSubIndex] = useState<number>(-1);
  // ---- Subtitles drawn by PHOENIXA (two at once; size, place and colour; Android 2.6.0) ----
  /** The first subtitle's lines (null: the player's own subtitles show it) */
  const [firstCues, setFirstCues] = useState<Cue[] | null>(null);
  const [secondIndex, setSecondIndex] = useState<number | null>(null);
  const [secondCues, setSecondCues] = useState<Cue[] | null>(null);
  const [subLines, setSubLines] = useState<[string | null, string | null]>([null, null]);
  /** Which subtitle the arrows move and resize now (0 = none) */
  const [adjusting, setAdjusting] = useState<Adjusting>(0);
  // The spinner only for a real wait: changing the sound stops the picture for a blink (Android 2.6.0)
  const [waiting, setWaiting] = useState(false);
  const [, setLookTick] = useState(0);
  const adjustingRef = useRef<Adjusting>(0);
  const adjustOk = useRef(false);
  adjustingRef.current = adjusting;
  const subHeights = useRef({ one: 0, two: 0, all: 0 });
  /** The very track picked as second (a language can be there more than once) */
  const secondPick = useRef<number | null>(null);
  const [seekFlash, setSeekFlash] = useState(0);
  const [scrub, setScrub] = useState<number | null>(null); // ms, while holding ◀ ▶ on the seek bar
  const lastInput = useRef(Date.now());
  // TV screensaver after a minute paused (any remote button restarts the minute)
  const [saver, setSaver] = useState(false);
  const saverRef = useRef(false);
  saverRef.current = saver;
  const [inputTick, setInputTick] = useState(0);

  const rootRef = useRef<any>(null);
  const playRef = useRef<any>(null);
  const goBackRef = useRef<any>(null);
  const seekRef = useRef<any>(null);
  const seekFocused = useRef(false);
  /** Where the film really comes from (after the server's redirect) */
  const playingUrl = useRef('');

  /** Clearing the "watched" tick when a finished title is played again (start is reported after it) */
  const unplayed = useRef<Promise<void>>(Promise.resolve());
  const audioRef = useRef<number | null>(null);
  const subRef = useRef<number>(-1);
  audioRef.current = audioIndex;
  subRef.current = subIndex;

  // ---------- reporting ----------
  const report = useCallback((kind: 'start' | 'progress' | 'stopped', paused = false) => {
    const s = srcRef.current;
    const v = video.current;
    if (!s || cur.itemId === PLAYER_TEST_ID) return;
    const ticks = (v ? v.currentTime : 0) * 10000000;
    // The server doesn't know how long this title is (new TorBox titles): given a position it would mark
    // it "watched" straight away. So only say it's playing, and write the position itself (Android 2.5.1).
    const it = itemRef.current;
    const unknown = !!it && it.runTimeTicks <= 0;
    const b = playback.body(cur.itemId, s, unknown ? null : ticks, paused, audioRef.current, subRef.current);
    if (kind === 'start') unplayed.current.then(() => playback.start(b));
    else if (kind === 'progress') {
      playback.progress(b);
      if (unknown && ticks > 150000000) writePosition(cur.itemId, ticks, Date.now()).catch(() => {});
    } else playback.stopped(b);
  }, [cur.itemId]);

  /** Where the video really is: ms, or null when it's not known */
  const placeNow = (): number | null => {
    const v = video.current;
    // Not started yet (or still jumping to the resume point): the player's 0 means nothing
    if (!startedPlayback.current) return lastPos.current;
    const p = v ? v.currentTime * 1000 : 0;
    if (p > 0) return p;
    return lastPos.current;
  };
  const durationMs = () => {
    const d = video.current?.duration;
    return d && isFinite(d) && d > 0 ? d * 1000 : 0;
  };
  /** Remember the place on this TV */
  const keepPosition = () => {
    const it = itemRef.current;
    if (!it || !started.current || cur.itemId === PLAYER_TEST_ID || endedRef.current) return;
    const pos = placeNow();
    if (pos !== null) WatchPosition.save(it, pos, durationMs());
  };

  // ---------- loading ----------
  useEffect(() => {
    const ls = listeners.current;
    disposed.current = false;
    (async () => {
      try {
        // Ask the server for the item and the stream at the same time (faster start)
        const test = cur.itemId === PLAYER_TEST_ID;
        // Start the video player while the server answers (it takes a moment to get ready)
        const v = new VideoPlayer();
        video.current = v;
        const initP = v.initialize();
        const itemP = test ? Promise.resolve(testItem()) : api.item(cur.itemId);
        const s = test ? testSource(cur.retries) : await playback.info(cur.itemId, cur.startTicks, cur.sel);
        if (disposed.current) return;
        srcRef.current = s;
        setSrc(s);
        // Follow the server's redirect ourselves (TorBox/Torvia items answer with a redirect to
        // TorBox's CDN), so the player gets the real file address straight away. Runs alongside the rest.
        const realP = test ? Promise.resolve(s.url) : resolveUrl(s.url);

        let it = await itemP;
        if (disposed.current) return;
        // Watching a finished title again: take the "watched" tick off first, so the new
        // progress is saved and it shows under Continue watching (newer Jellyfin servers
        // no longer do this by themselves when playback starts)
        if (!test && it.played) {
          unplayed.current = api.setPlayed(it.id, false, false).catch(() => {});
          it = { ...it, played: false };
        }
        setItem(it);

        // Audio: your choice / remembered language, but never a track this TV can't play
        const audio = s.streams.filter(x => x.type === 'Audio' && !x.isExternal);
        const playable = audio.filter(x => !isUnplayableAudio(x.codec) && !cur.failedAudio.includes(x.index));
        let want = cur.sel?.audioIndex ?? Lang.pickAudio(s.streams, s.defaultAudioIndex, it.seriesId);
        const wanted = audio.find(x => x.index === want);
        if (!wanted || !playable.includes(wanted)) {
          const sameLang = wanted ? playable.find(x => Lang.same(x.language, wanted.language)) : undefined;
          const fallback = sameLang ?? playable.find(x => !isDts(x.codec)) ?? playable[0];
          if (!fallback && audio.length > 0) {
            const what = audio.some(x => isUnplayableAudio(x.codec)) ? 'Dolby TrueHD' : 'DTS';
            throw new ApiException(
              `This file only has ${what} audio, which Fire TV with Vega OS can't play.\n` +
                'Add a version of this title with AC3, E-AC3 or AAC audio to play it here.',
            );
          }
          want = fallback ? fallback.index : null;
        }
        setAudioIndex(want);
        const sub = cur.sel?.subtitleIndex ?? Lang.pickSubtitle(s.streams, s.defaultSubtitleIndex, it.seriesId);
        setSubIndex(s.subs.some(x => x.index === sub) ? sub : -1);

        // The player
        await initP;
        if (disposed.current) return;
        const on = (type: string, fn: (e: any) => void) => {
          v.addEventListener(type, fn);
          listeners.current.push([type, fn]);
        };
        on('loadedmetadata', () => {
          setReady(true);
          metaReady.current = true;
          tryStart();
        });
        on('waiting', () => {
          setBuffering(true);
          syncState(true);
        });
        on('seeking', () => {
          setBuffering(true);
          syncState(true);
        });
        on('seeked', () => {
          setBuffering(false);
          // Arrived (an earlier jump finishing doesn't count while a newer one is on its way)
          const t = seekingTo.current;
          if (t && Math.abs((video.current?.currentTime ?? 0) * 1000 - t.ms) < 2500) seekingTo.current = null;
          syncState(false);
        });
        on('canplay', () => {
          // Ready but waiting on purpose (paused, or the group hasn't started): no spinner over the picture
          if (!wantPlay.current) setBuffering(false);
          syncState(false);
        });
        on('playing', () => {
          setBuffering(false);
          setPlaying(true);
          syncState(false);
        });
        on('timeupdate', () => {
          setBuffering(false);
          if (!bufferingNow.current) return;
          syncState(false);
        });
        on('play', () => {
          setPlaying(true);
          report('progress', false);
        });
        on('pause', () => {
          setPlaying(false);
          report('progress', true);
        });
        on('ended', () => onEnded());
        on('error', () => onPlayerError());
        v.autoplay = false;
        // Text subtitles, fetched from the server as WebVTT
        s.subs.forEach((x: ExternalSub) => {
          try {
            const t = v.addTextTrack('subtitles', x.title, x.language ?? '', x.url, 'text/vtt');
            subTracks.current.set(x.index, t);
          } catch {
            // skip this subtitle
          }
        });
        const real = await realP;
        if (disposed.current) return;
        playingUrl.current = real;
        const headers = { 'User-Agent': 'PHOENIXA/1.0 (Fire TV; Vega OS)' };
        if (typeof (v as any).setSrcWithCustomHeaders === 'function') (v as any).setSrcWithCustomHeaders(real, headers);
        else v.src = real;
        // TVs: the screen switches to the film's own rate while it plays (Android 2.5.2); it goes back on close
        const vid = s.streams.find(x => x.type === 'Video');
        if (!test && vid && vid.fps > 0 && prefs.matchFrameRate) {
          try {
            const tm: any = W3CMediaTurboModule;
            if (typeof tm?.setRefreshRate === 'function') {
              tm.setRefreshRate(vid.fps);
              rateSet.current = true;
            }
          } catch {
            // this TV can't change its rate
          }
        }
        // 4K AV1 without a decoder chip for it: say why it may stutter
        if (vid && heavyAv1(vid.codec, vid.width, vid.height)) {
          setToast('This is a 4K AV1 file and this TV has no AV1 chip, so it may stutter. Another version will play better.');
        }
        v.pause();
        v.load();
        // The video surface goes on screen now (not only after the file's details arrived), so
        // playback starts as soon as the first pictures are there
        setInited(true);
      } catch (e: any) {
        if (!disposed.current) setError(e?.message ?? "Couldn't start playback");
      }
    })();

    return () => {
      disposed.current = true;
      // Done with this title: remember the place, tell the server, and make sure it has it
      const done = itemRef.current;
      const pos = placeNow();
      const s = srcRef.current;
      if (started.current && done && pos !== null && cur.itemId !== PLAYER_TEST_ID) {
        const ended = endedRef.current || !!video.current?.ended;
        WatchPosition.save(done, pos, durationMs(), ended);
        WatchPosition.stopped(done, s ? playback.body(done.id, s, pos * 10000, false, audioRef.current, subRef.current) : null);
      } else if (started.current) report('stopped');
      const v = video.current;
      if (v) {
        try {
          v.pause();
          ls.forEach(([t, f]) => v.removeEventListener(t, f));
          if (surfaceHandle.current) v.clearSurfaceHandle(surfaceHandle.current);
          if (captionHandle.current) v.clearCaptionViewHandle(captionHandle.current);
          v.deinitializeSync(1500);
        } catch {
          // already gone
        }
      }
      if (rateSet.current) {
        rateSet.current = false;
        try {
          (W3CMediaTurboModule as any).resetDisplayMode?.();
        } catch {
          // ignore
        }
      }
      video.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Next episode (for the Next buttons and auto-play)
  useEffect(() => {
    if (!item || !isEpisode(item) || !item.seriesId) return;
    api.episodes(item.seriesId).then(all => {
      // Specials (season 0) aren't "next" after a normal episode
      const eps = item.parentIndexNumber === 0 ? all : all.filter(e => e.parentIndexNumber !== 0);
      const i = eps.findIndex(e => e.id === item.id);
      if (i >= 0 && !disposed.current) setNextEpisode(eps[i + 1] ?? null);
    }).catch(() => {});
  }, [item]);

  const nextRef = useRef<Item | null>(null);
  nextRef.current = nextEpisode;

  const onEnded = () => {
    endedRef.current = true;
    const done = itemRef.current;
    if (done && cur.itemId !== PLAYER_TEST_ID) WatchPosition.save(done, placeNow() ?? 0, durationMs(), true);
    if (SyncPlay.inGroup) {
      // The group moves on together (or stops at the end)
      if (!(prefs.autoPlayNext && SyncPlay.onEnded())) onExit();
      return;
    }
    const n = nextRef.current;
    if (n && prefs.autoPlayNext) onNext(n);
    else onExit();
  };

  const onPlayerError = () => {
    const s = srcRef.current;
    const v = video.current;
    const a = audioRef.current;
    const stream = s?.streams.find(x => x.index === a);
    // DTS needs a soundbar/receiver that takes DTS: try another audio track of the file once
    if (s && stream && isDts(stream.codec)) {
      const others = s.streams.filter(x => x.type === 'Audio' && !x.isExternal && !isDts(x.codec) && !isUnplayableAudio(x.codec));
      if (others.length) {
        const pos = (v?.currentTime ?? 0) * 10000000;
        const alt = others.find(x => Lang.same(x.language, stream.language)) ?? others[0];
        onRestart(Math.max(pos, cur.startTicks), { mediaSourceId: s.mediaSourceId, audioIndex: alt.index, subtitleIndex: subRef.current }, [
          ...cur.failedAudio, stream.index,
        ], cur.retries, !!v?.paused && !wantPlay.current);
        return;
      }
    }
    const err: any = (v as any)?.error;
    const native: string = String((v as any)?.mediaControlStateUtil?.mError?.message_ ?? err?.message ?? '');
    const code = err?.code ? ` (code ${err.code})` : '';
    // Details that help find the reason (what the file contains and what the player said)
    const vid = s?.streams.find(x => x.type === 'Video');
    const fileInfo = [
      s?.container ? s.container.toUpperCase() : null,
      vid ? [vid.codec.toUpperCase(), vid.height ? `${vid.height}p` : null, vid.videoRangeType || null].filter(Boolean).join(' ') : null,
      stream ? `${stream.codec.toUpperCase()} ${stream.channels ? stream.channels + 'ch' : ''}`.trim() : null,
    ].filter(Boolean).join(' · ');
    const tail = `${fileInfo ? `\nFile: ${fileInfo}` : ''}${native ? `\nPlayer: ${native.slice(0, 200)}` : ''}`;

    // The download from the server broke (not the decoding): try again from the same spot, twice
    const network = /httpsrc|soup|network|connection|timed out|resolve/i.test(native) || err?.code === 2;
    // Player test: that sample couldn't be reached, try the next one
    if (network && cur.itemId === PLAYER_TEST_ID && cur.retries < TEST_URLS.length - 1) {
      setBuffering(true);
      setTimeout(() => {
        if (!disposed.current) onRestart(0, { mediaSourceId: 'test', audioIndex: null, subtitleIndex: -1 }, [], cur.retries + 1);
      }, 500);
      return;
    }
    if (network && s && cur.retries < 2 && cur.itemId !== PLAYER_TEST_ID) {
      const pos = (v?.currentTime ?? 0) * 10000000;
      setBuffering(true);
      setTimeout(() => {
        if (disposed.current) return;
        onRestart(Math.max(pos, cur.startTicks), { mediaSourceId: s.mediaSourceId, audioIndex: audioRef.current, subtitleIndex: subRef.current },
          cur.failedAudio, cur.retries + 1, !wantPlay.current);
      }, 1500);
      return;
    }
    if (network && s) {
      setError(`Couldn't stream this file from your server${code}.\nChecking the connection…${tail}`);
      probe(s.url).then(r => {
        if (!disposed.current) setError(`Couldn't stream this file from your server${code}.\nServer check: ${r}${tail}`);
      });
      return;
    }
    // A picture larger than this TV plays (direct play only: the server isn't asked to convert)
    const big = vid && tooBig(vid.codec, vid.width, vid.height) ? tooBigText(vid.codec, vid.width, vid.height) + ' Choose a smaller version.' : null;
    const what = big ?? (stream && isDts(stream.codec)
      ? 'This TV needs a soundbar or receiver that supports DTS to play this audio.'
      : "The TV couldn't decode this file.");
    setError(`${what}${code}${tail}`);
  };

  // Vega's player can wait forever without saying anything (it never even asks for a film at an http:// address):
  // then the reason is shown instead of a spinner without end
  useEffect(() => {
    if (!inited || ready || error) return;
    const plain = /^http:\/\//i.test(playingUrl.current);
    const t = setTimeout(() => {
      if (disposed.current || metaReady.current) return;
      setBuffering(false);
      setError(plain ? HTTP_ONLY : 'The server is taking too long to respond.');
    }, plain ? 20000 : 90000);
    return () => clearTimeout(t);
  }, [inited, ready, error]);

  // ---------- surface: attach, jump to the resume point, play ----------
  const onSurfaceCreated = (handle: string) => {
    surfaceHandle.current = handle;
    surfaceReady.current = true;
    const v = video.current;
    if (!v) return;
    v.setSurfaceHandle(handle);
    tryStart();
  };

  /** Starts playback once both the surface is on screen and the file's details are known (resume needs them) */
  const metaReady = useRef(false);
  const startedPlayback = useRef(false);
  const tryStart = () => {
    const v = video.current;
    if (!v || !surfaceReady.current || !metaReady.current || startedPlayback.current || disposed.current) return;
    startedPlayback.current = true;
    if (cur.startTicks > 0) {
      try {
        v.currentTime = cur.startTicks / 10000000;
      } catch {
        // ignore
      }
    }
    v.playbackRate = speed;
    if (cur.paused) {
      // Watch together: wait here; the group says when to start
      wantPlay.current = false;
      v.pause();
      if (!started.current) {
        started.current = true;
        report('start', true);
      }
      setTimeout(() => {
        applyAudio(audioRef.current);
        applySubs(subRef.current);
        syncState(false);
      }, 300);
      return;
    }
    if (cur.hold) {
      // Was paused before it was set up again: stays paused where it was
      wantPlay.current = false;
      v.pause();
      if (!started.current) {
        started.current = true;
        report('start', true);
      }
      setTimeout(() => {
        applyAudio(audioRef.current);
        applySubs(subRef.current);
      }, 300);
      return;
    }
    wantPlay.current = true;
    v.play().then(() => {
      if (!started.current) {
        started.current = true;
        report('start');
      }
      applyAudio(audioRef.current);
      applySubs(subRef.current);
    }).catch(() => onPlayerError());
  };

  // ---------- Watch together (SyncPlay): the server drives the player ----------
  const wantPlay = useRef(false);
  const bufferingNow = useRef(true);
  const surfaceReady = useRef(false);
  const syncTarget = useRef<SyncTarget | null>(null);
  if (syncTarget.current === null) {
    syncTarget.current = {
      get syncItemId() {
        return video.current && srcRef.current ? cur.itemId : null;
      },
      get syncPositionMs() {
        return Math.max(0, (video.current?.currentTime ?? 0) * 1000);
      },
      get syncPlayWhenReady() {
        return wantPlay.current;
      },
      get syncReady() {
        return surfaceReady.current && !bufferingNow.current;
      },
      syncLoad(id: string, startMs: number) {
        if (sameId(id, cur.itemId) && video.current) {
          try {
            video.current.currentTime = startMs / 1000;
          } catch {
            // ignore
          }
          return;
        }
        onSyncLoad(id, startMs * 10000);
      },
      syncPlay() {
        wantPlay.current = true;
        video.current?.play().catch(() => {});
      },
      syncPause() {
        wantPlay.current = false;
        video.current?.pause();
      },
      syncSeek(ms: number) {
        const v = video.current;
        if (!v) return;
        try {
          v.currentTime = Math.max(0, ms) / 1000;
        } catch {
          // ignore
        }
        setPosition(ms);
      },
      syncStop() {
        wantPlay.current = false;
        video.current?.pause();
        onExit();
      },
    };
  }
  const syncState = (buffering: boolean) => {
    bufferingNow.current = buffering;
    if (syncTarget.current) SyncPlay.onPlayerState(syncTarget.current, buffering);
  };
  useEffect(() => {
    const t = syncTarget.current!;
    SyncPlay.attach(t);
    return () => SyncPlay.detach(t);
  }, []);

  const onCaptionCreated = (handle: string) => {
    captionHandle.current = handle;
    video.current?.setCaptionViewHandle(handle);
  };

  // ---------- tracks ----------
  const applyAudio = (want: number | null) => {
    const v = video.current;
    const s = srcRef.current;
    if (!v || !s || want === null) return;
    const k = s.embeddedAudio.indexOf(want);
    const list: any = v.audioTracks;
    if (k < 0 || !list || list.length <= k) return;
    try {
      list[k].enabled = true;
      for (let i = 0; i < list.length; i++) if (i !== k) list[i].enabled = false;
    } catch {
      // keep the current track
    }
  };

  const applySubs = (want: number) => {
    subWant.current = want;
    const v = video.current;
    if (!v) return;
    const ours = new Set(subTracks.current.values());
    const list: any = v.textTracks;
    try {
      // Subtitles inside the file are shown through our WebVTT copies, so the file's own stay off
      for (let i = 0; i < (list?.length ?? 0); i++) if (!ours.has(list[i])) list[i].mode = 'disabled';
      subTracks.current.forEach((t, idx) => {
        if (idx !== want) t.mode = 'disabled';
      });
      const t = subTracks.current.get(want);
      // (Already drawn by PHOENIXA: the player's own stays off, nothing blinks)
      if (t) t.mode = drawnFor.current === want ? 'disabled' : 'showing';
    } catch {
      // ignore
    }
    if (drawnFor.current === want && want >= 0) return;
    // Drawn by PHOENIXA when its lines can be read; until then (or if not) the player shows it
    drawnFor.current = -1;
    setFirstCues(null);
    const url = srcRef.current?.subs.find(x => x.index === want)?.url;
    if (want >= 0 && url) {
      loadCues(url).then(c => {
        if (!c || disposed.current || subWant.current !== want) return;
        try {
          const n = subTracks.current.get(want);
          if (n) n.mode = 'disabled';
        } catch {
          // ignore
        }
        drawnFor.current = want;
        setFirstCues(c);
      });
    }
  };
  const subWant = useRef(-1);
  /** The subtitle PHOENIXA is drawing itself now (-1 = none) */
  const drawnFor = useRef(-1);

  // Audio tracks of the file can arrive after playback starts
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => applyAudio(audioRef.current), 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // ---------- second subtitle ----------
  /** A film remembers its own choice, a series one for all its episodes */
  const secondKey = () => (item ? item.seriesId ?? item.id : null);
  /** Text subtitles that can be the second one: all but the one shown first */
  const secondChoices = () => (srcRef.current?.subs ?? []).filter(x => x.index !== subIndex);
  /** Subtitles of this video that are pictures (Blu-ray, DVD): they can't be the second one */
  const secondPictures = () => (srcRef.current?.streams ?? []).filter(s => s.type === 'Subtitle' && !s.isTextSubtitle && s.index !== subIndex);
  const chooseSecond = (index: number | null, remember: boolean) => {
    setSecondIndex(index);
    setSecondCues(null);
    if (remember) {
      secondPick.current = index;
      const k = secondKey();
      const lang = index === null ? 'off' : srcRef.current?.subs.find(x => x.index === index)?.language ?? '?';
      if (k) prefs.setSecondSubFor(k, lang);
    }
    const url = index === null ? null : srcRef.current?.subs.find(x => x.index === index)?.url;
    if (url) {
      loadCues(url).then(c => {
        if (!disposed.current) setSecondCues(c);
        if (!c && !disposed.current) setToast("Couldn't read that subtitle");
      });
    }
  };
  // Once the tracks are known (and after every change to the first): the second one that belongs to this title
  useEffect(() => {
    const s = srcRef.current;
    const k = secondKey();
    if (!s || !k || !ready) return;
    if (subIndex < 0) {
      // (Only next to a first subtitle)
      if (secondIndex !== null) chooseSecond(null, false);
      return;
    }
    const hint = secondHint && secondHint.itemId === cur.itemId ? secondHint.index : null;
    if (hint !== null) {
      secondHint = null;
      secondPick.current = hint;
    }
    const want = prefs.secondSubFor(k) ?? prefs.secondSubLang ?? 'off';
    const list = want === 'off' ? [] : secondChoices();
    const same = list.filter(x => (want === '?' ? !x.language : Lang.same(x.language, want)));
    const pick = same.find(x => x.index === secondPick.current)
      ?? same.find(x => !s.streams.find(st => st.index === x.index)?.isForced) ?? same[0];
    const idx = pick ? pick.index : null;
    if (idx !== secondIndex) chooseSecond(idx, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, subIndex, item?.id]);

  // The lines of both subtitles, at the video's time
  useEffect(() => {
    if (!firstCues && !secondCues) {
      setSubLines([null, null]);
      return;
    }
    const t = setInterval(() => {
      const v = video.current;
      if (!v) return;
      const now = v.currentTime;
      const a = cuesAt(firstCues, now);
      const b = secondIndex !== null ? cuesAt(secondCues, now) : null;
      setSubLines(l => (l[0] === a && l[1] === b ? l : [a, b]));
    }, 150);
    return () => clearInterval(t);
  }, [firstCues, secondCues, secondIndex]);

  /**
   * Some sounds can't be played on some TVs, and the player then waits for them without an error
   * (Android 2.6.0): begin again on the spot, then go back to the sound before.
   */
  const soundWatch = useRef<ReturnType<typeof setInterval> | null>(null);
  const watchSound = (chosen: MediaStreamInfo, before: MediaStreamInfo) => {
    if (soundWatch.current) clearInterval(soundWatch.current);
    const id = cur.itemId;
    let stuck = 0;
    let again = false;
    let n = 0;
    let last = video.current?.currentTime ?? 0;
    soundWatch.current = setInterval(() => {
      const v = video.current;
      const done = () => {
        if (soundWatch.current) clearInterval(soundWatch.current);
        soundWatch.current = null;
      };
      if (!v || disposed.current || cur.itemId !== id || ++n > 40) return done();
      const now = v.currentTime;
      stuck = wantPlay.current && !v.paused && now === last ? stuck + 1 : 0;
      last = now;
      if (stuck < 7) return;
      stuck = 0;
      if (!again) {
        again = true;
        try {
          v.currentTime = now;
        } catch {
          // ignore
        }
        return;
      }
      setToast(`This TV can't play that sound (${Lang.label(chosen)[0]}). Back to ${Lang.label(before)[0]}.`);
      setAudioIndex(before.index);
      applyAudio(before.index);
      done();
    }, 500);
  };
  useEffect(() => () => {
    if (soundWatch.current) clearInterval(soundWatch.current);
  }, []);

  useEffect(() => {
    if (!buffering) {
      setWaiting(false);
      return;
    }
    const t = setTimeout(() => setWaiting(true), 400);
    return () => clearTimeout(t);
  }, [buffering]);

  const stopAdjust = () => {
    adjustOk.current = false;
    if (!adjustingRef.current) return;
    setAdjusting(0);
    SubLook.save();
  };

  // ---------- position ticker & progress loop ----------
  useEffect(() => {
    const t = setInterval(() => {
      const v = video.current;
      if (!v) return;
      // While a jump is on its way, show where it's going (not the old spot)
      const pending = jump.current?.ms ?? seekTarget();
      setPosition(pending ?? Math.max(0, v.currentTime * 1000));
      if (v.currentTime > 0) lastPos.current = v.currentTime * 1000;
      const d = v.duration;
      if (d && isFinite(d) && d > 0) setDuration(d * 1000);
      else if (item) setDuration(item.runTimeTicks / 10000);
      setPlaying(!v.paused);
    }, 500);
    // Every 5 s the place is kept on this TV, every 10 s the server is told
    let n = 0;
    const p = setInterval(() => {
      keepPosition();
      if (++n % 2 === 0 && started.current && video.current) report('progress', video.current.paused);
    }, 5000);
    return () => {
      clearInterval(t);
      clearInterval(p);
    };
    // (keepPosition only reads refs)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item, report]);

  // Home pressed, TV switched off, another app opened: from here on the app can be closed at any moment
  useEffect(() => {
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active' || !started.current || endedRef.current) return;
      keepPosition();
      if (video.current) report('progress', true);
      WatchPosition.later();
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report]);

  // ---------- controls ----------
  // Paused for a minute (video ready, no error, no menu open): the screensaver starts
  useEffect(() => {
    if (saver || playing || buffering || error || !active || panel || syncSheet || duration <= 0) return;
    const t = setTimeout(() => {
      if (!video.current?.paused) return;
      setSaver(true);
    }, 60000);
    return () => clearTimeout(t);
  }, [saver, playing, buffering, error, active, panel, syncSheet, duration, inputTick]);
  // The video started again (another remote, Watch together): the screensaver closes
  useEffect(() => {
    if (playing) setSaver(false);
  }, [playing]);

  // Another page opened over the player (voice search): the video pauses behind it, like Android
  useEffect(() => {
    if (active || !wantPlay.current) return;
    const v = video.current;
    if (!v) return;
    if (SyncPlay.inGroup) SyncPlay.requestPause();
    else {
      wantPlay.current = false;
      v.pause();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const togglePlay = () => {
    const v = video.current;
    if (!v) return;
    if (SyncPlay.inGroup) {
      // Ask the group; the server tells everyone (us too) when to pause or play
      if (wantPlay.current) SyncPlay.requestPause();
      else SyncPlay.requestUnpause();
      return;
    }
    wantPlay.current = v.paused;
    if (v.ended) v.currentTime = 0;
    if (v.paused) v.play().catch(() => {});
    else v.pause();
  };

  /** Where a seek is going (until the player arrives), so the bar doesn't jump back meanwhile */
  const seekingTo = useRef<{ ms: number; at: number } | null>(null);
  const seekTarget = () => {
    const p = seekingTo.current;
    return p && Date.now() - p.at < 8000 ? p.ms : null;
  };
  const durationRef = useRef(0);
  durationRef.current = duration;

  const seekTo = (ms: number) => {
    const v = video.current;
    if (!v) return;
    const d = durationRef.current;
    const max = d > 0 ? d - 1000 : Number.MAX_SAFE_INTEGER;
    const target = Math.max(0, Math.min(ms, max));
    setPosition(target);
    if (SyncPlay.inGroup) {
      SyncPlay.requestSeek(target);
      return;
    }
    seekingTo.current = { ms: target, at: Date.now() };
    try {
      v.currentTime = target / 1000;
    } catch {
      seekingTo.current = null;
    }
  };

  /**
   * ◀ ▶ / ⏪ ⏩ jumps. Quick presses add up (3 × ▶ = +30 s) and the player makes one jump
   * when you stop pressing, instead of starting a new download for every press.
   */
  const jump = useRef<{ ms: number; timer: ReturnType<typeof setTimeout> | null } | null>(null);
  const seekBy = (ms: number) => {
    const base = jump.current?.ms ?? seekTarget() ?? (video.current?.currentTime ?? 0) * 1000;
    const d = durationRef.current;
    const next = Math.max(0, Math.min(d > 0 ? d - 1000 : base + ms, base + ms));
    if (jump.current?.timer) clearTimeout(jump.current.timer);
    const timer = setTimeout(() => {
      const j = jump.current;
      jump.current = null;
      if (j) seekTo(j.ms);
    }, 350);
    jump.current = { ms: next, timer };
    setPosition(next);
  };
  useEffect(() => () => {
    if (jump.current?.timer) clearTimeout(jump.current.timer);
    if (scrubTimer.current) clearTimeout(scrubTimer.current);
  }, []);

  const changeSpeed = (s: number) => {
    // Watch together: everyone has to move at the same pace
    if (SyncPlay.inGroup && s !== 1) {
      SyncPlay.say('Speed stays at 1× in SyncPlay');
      return;
    }
    setSpeed(s);
    if (video.current) video.current.playbackRate = s;
  };

  const cycleFit = () => {
    const f = (fit + 1) % 3;
    setFitState(f);
    prefs.videoFit = f;
    setToast(FIT_LABELS[f]);
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.length > 40 ? 5000 : 1400);
    return () => clearTimeout(t);
  }, [toast]);

  const playNext = () => {
    if (SyncPlay.inGroup) {
      SyncPlay.requestNext();
      return;
    }
    if (nextRef.current) onNext(nextRef.current);
  };

  // Hold ◀ ▶ on the seek bar to scrub; the jump happens when you let go
  const scrubCount = useRef(0);
  const scrubLast = useRef(0);
  const scrubTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrubPos = useRef<number | null>(null);
  const scrubStep = (dir: number) => {
    const now = Date.now();
    scrubCount.current = now - scrubLast.current < 400 ? scrubCount.current + 1 : 0;
    scrubLast.current = now;
    const step = scrubCount.current > 6 ? 30000 : 10000;
    const base = scrubPos.current ?? seekTarget() ?? (video.current?.currentTime ?? 0) * 1000;
    const d = durationRef.current;
    const max = d > 0 ? d - 1000 : base + step;
    const next = Math.max(0, Math.min(max, base + dir * step));
    scrubPos.current = next;
    setScrub(next);
    if (scrubTimer.current) clearTimeout(scrubTimer.current);
    scrubTimer.current = setTimeout(() => {
      if (scrubPos.current !== null) seekTo(scrubPos.current);
      scrubPos.current = null;
      setScrub(null);
    }, 450);
  };

  // ---------- remote ----------
  const stateRef = useRef({ overlay, panel, showInfo, error });
  stateRef.current = { overlay, panel, showInfo, error };

  const syncSheetRef = useRef(syncSheet);
  syncSheetRef.current = syncSheet;
  useTVEventHandler((e: HWEvent) => {
    if (!active || syncSheetRef.current) return;
    // Screensaver showing: any button just closes it (on release), back to the paused video.
    // The press itself does nothing else, so OK doesn't also start the film.
    if (saverRef.current) {
      if (e.eventKeyAction === 1) setSaver(false);
      return;
    }
    lastInput.current = Date.now();
    setInputTick(x => x + 1);
    // Subtitles being placed: the arrows move and resize them, OK ends it
    if (adjustingRef.current) {
      const w = adjustingRef.current as 1 | 2;
      // (Only an OK pressed while placing ends it: letting go of the OK that chose "Move" is not one)
      if (e.eventType === 'select') {
        if (e.eventKeyAction === 0) adjustOk.current = true;
        else if (adjustOk.current) {
          adjustOk.current = false;
          stopAdjust();
        }
        return;
      }
      if (e.eventKeyAction !== 0) return;
      if (e.eventType === 'up' || e.eventType === 'down') stepSubtitle(w, e.eventType === 'up', subHeights.current);
      else if (e.eventType === 'left') SubLook.resize(w === 2, 1 / 1.05);
      else if (e.eventType === 'right') SubLook.resize(w === 2, 1.05);
      return;
    }
    if (e.eventKeyAction !== 0) return;
    const st = stateRef.current;
    if (st.error) return;
    // Media keys work everywhere
    switch (e.eventType) {
      case 'playpause':
      case 'play':
      case 'pause':
        togglePlay();
        setOverlay(true);
        return;
      case 'skip_forward':
        seekBy(30000);
        setSeekFlash(x => x + 1);
        return;
      case 'skip_backward':
        seekBy(-10000);
        setSeekFlash(x => x + 1);
        return;
    }
    // Menu (or holding OK): quick options
    if ((e.eventType === 'menu' || e.eventType === 'longSelect') && (st.panel === 'none' || st.panel === 'quick')) {
      setPanel(st.panel === 'quick' ? 'none' : 'quick');
      return;
    }
    if (!st.overlay && st.panel === 'none') {
      if (e.eventType === 'left') {
        seekBy(-10000);
        setSeekFlash(x => x + 1);
      } else if (e.eventType === 'right') {
        seekBy(10000);
        setSeekFlash(x => x + 1);
      } else if (e.eventType === 'up' || e.eventType === 'down') {
        setOverlay(true);
      }
      return;
    }
    if (st.overlay && st.panel === 'none' && seekFocused.current) {
      if (e.eventType === 'left') scrubStep(-1);
      else if (e.eventType === 'right') scrubStep(1);
    }
  });

  // Auto-hide the controls while playing
  useEffect(() => {
    if (!overlay || !playing || panel !== 'none' || showInfo || error || syncSheet) return;
    const t = setTimeout(() => setOverlay(false), 5000);
    return () => clearTimeout(t);
  }, [overlay, playing, panel, showInfo, error, inputTick, syncSheet]);

  // Put the highlight where it belongs
  useEffect(() => {
    // Menus keep the remote's highlight (the player doesn't take it back)
    if (!active || syncSheet) return;
    if (error) requestFocus(goBackRef, 80);
    else if (adjusting) requestFocus(rootRef, 60);
    else if (panel !== 'none') return; // the panel focuses its selected row
    else if (overlay) requestFocus(playRef, 60);
    else requestFocus(rootRef, 60);
  }, [overlay, panel, error, active, ready, syncSheet, adjusting]);

  useEffect(() => {
    if (error) setOverlay(true);
  }, [error]);

  // A phone as the remote (through the server): play / pause, skip, stop
  const remoteRef = useRef<(c: string, d: any) => void>(() => {});
  remoteRef.current = (c: string, d: any) => {
    const v = video.current;
    switch (c) {
      case 'PlayPause': togglePlay(); break;
      case 'Pause': if (v && !v.paused) togglePlay(); break;
      case 'Unpause': if (v && v.paused) togglePlay(); break;
      case 'Rewind': seekBy(-10000); break;
      case 'FastForward': seekBy(30000); break;
      case 'PreviousTrack': seekTo(0); break;
      case 'Seek': if (typeof d?.SeekPositionTicks === 'number') seekTo(d.SeekPositionTicks / 10000); break;
      case 'NextTrack': playNext(); break;
      case 'Stop': onExit(); break;
    }
    setOverlay(true);
  };
  useEffect(() => {
    if (!active) return;
    return onRemotePlaystate((c, d) => remoteRef.current(c, d));
  }, [active]);

  // The phone's arrows while the controls are hidden: the same as the TV remote's
  useEffect(() => {
    if (!active) return;
    return onRemoteKey(dir => {
      const st = stateRef.current;
      // (Like any button: the screensaver closes, and the controls stay a little longer)
      if (saverRef.current) {
        setSaver(false);
        return true;
      }
      lastInput.current = Date.now();
      setInputTick(x => x + 1);
      if (st.overlay && st.panel === 'none' && !st.error && seekFocused.current && (dir === 'left' || dir === 'right')) {
        scrubStep(dir === 'left' ? -1 : 1);
        return true;
      }
      if (st.overlay || st.panel !== 'none' || st.error || adjustingRef.current) return false;
      if (dir === 'left' || dir === 'right') {
        seekBy(dir === 'left' ? -10000 : 10000);
        setSeekFlash(x => x + 1);
      } else setOverlay(true);
      return true;
    });
  });

  // The phone as the remote: its OK on the hidden controls = OK here
  useRemoteTarget(rootRef, () => {
    if (adjustingRef.current) return;
    togglePlay();
    setOverlay(true);
  });

  useBack(active, () => {
    if (adjustingRef.current) {
      stopAdjust();
      return;
    }
    if (panel === 'subsearch' || panel === 'secondsearch') return; // the search panel handles Back itself
    if (panel !== 'none') setPanel('none');
    else if (showInfo) setShowInfo(false);
    else if (overlay && !error) setOverlay(false);
    else onExit();
  });

  // ---------- UI ----------
  /** Remote: Menu (or holding OK) opens these */
  const quickRows: Array<{ label: string; run: () => void }> = [
    { label: 'Subtitles', run: () => setPanel('subs') },
    { label: 'Audio', run: () => setPanel('audio') },
    { label: `Speed · ${speed === 1 ? 'Normal (1x)' : `${speed}x`}`, run: () => setPanel('speed') },
    { label: `Screen size · ${FIT_LABELS[fit]}`, run: () => cycleFit() },
    ...(nextEpisode || (SyncPlay.inGroup && SyncPlay.hasNext)
      ? [{ label: 'Next episode', run: () => {
          setPanel('none');
          playNext();
        } }]
      : []),
    ...(cur.itemId !== PLAYER_TEST_ID
      ? [{ label: SyncPlay.inGroup ? 'Watch together · in a group' : 'Watch together', run: () => {
          setPanel('none');
          SyncPlay.openSheet(item);
        } }]
      : []),
    { label: showInfo ? 'Hide info' : 'Info', run: () => {
      setPanel('none');
      setOverlay(true);
      setShowInfo(x => !x);
    } },
  ];
  const shownPos = scrub ?? position;
  const audioStreams = (src?.streams ?? []).filter(x => x.type === 'Audio' && !x.isExternal && !isUnplayableAudio(x.codec));
  const subStreams = (src?.subs ?? []).map(x => ({ sub: x, stream: src?.streams.find(s => s.index === x.index) }));

  return (
    <View style={{ flex: 1, backgroundColor: '#000000' }}>
      {inited ? (
        <>
          <KeplerVideoSurfaceView
            style={StyleSheet.absoluteFill}
            scalingmode={FIT_MODES[fit]}
            onSurfaceViewCreated={onSurfaceCreated}
            onSurfaceViewDestroyed={(h: string) => video.current?.clearSurfaceHandle(h)}
          />
          <KeplerCaptionsView
            style={StyleSheet.absoluteFill}
            // (Drawn by PHOENIXA instead when its lines could be read)
            show={subIndex >= 0 && !firstCues}
            onCaptionViewCreated={onCaptionCreated}
            onCaptionViewDestroyed={(h: string) => {
              video.current?.clearCaptionViewHandle(h);
              captionHandle.current = null;
            }}
          />
        </>
      ) : null}

      {/* Catches OK when the controls are hidden */}
      <Pressable
        ref={rootRef}
        focusable={(!overlay && panel === 'none' && !error) || adjusting !== 0}
        style={StyleSheet.absoluteFill}
        onFocus={() => noteFocus(rootRef, true)}
        onBlur={() => noteFocus(rootRef, false)}
        onPress={() => {
          if (adjustingRef.current) return; // (OK ends the placing, on release)
          togglePlay();
          setOverlay(true);
        }}
      >
        <View />
      </Pressable>

      <SubtitleLayer
        first={subIndex >= 0 && firstCues ? subLines[0] : null}
        second={subIndex >= 0 && secondIndex !== null ? subLines[1] : null}
        secondOn={secondIndex !== null}
        apart={!firstCues}
        adjusting={adjusting}
        onHeights={h => (subHeights.current = h)}
      />
      {adjusting ? <SubAdjustBox which={adjusting as 1 | 2} two={secondIndex !== null} /> : null}

      {waiting && !error ? (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]} pointerEvents="none">
          <View style={{ width: dp(90), height: dp(90) }}>
            <NovaLoader />
          </View>
        </View>
      ) : null}

      {toast ? (
        <View style={{ position: 'absolute', top: dp(40), left: 0, right: 0, alignItems: 'center' }} pointerEvents="none">
          <Text style={[NovaType.Button, { color: '#FFFFFF', backgroundColor: alpha(P.bgDeep, 0.75), borderRadius: dp(20), paddingHorizontal: dp(18), paddingVertical: dp(8), maxWidth: dp(620), textAlign: 'center', overflow: 'hidden' }]}>
            {toast}
          </Text>
        </View>
      ) : null}

      {!overlay && seekFlash > 0 ? <SeekToast trigger={seekFlash} position={position} duration={duration} /> : null}

      {overlay && !error && !adjusting ? (
        <Overlay
          item={item}
          showInfo={showInfo}
          playing={playing}
          position={shownPos}
          duration={duration}
          scrubbing={scrub !== null}
          speedActive={speed !== 1}
          fitActive={fit !== 0}
          hasNext={!!nextEpisode || (SyncPlay.inGroup && SyncPlay.hasNext)}
          playRef={playRef}
          seekRef={seekRef}
          onSeekFocus={f => (seekFocused.current = f)}
          onPanel={setPanel}
          onInfo={() => setShowInfo(x => !x)}
          onFit={cycleFit}
          onSync={() => SyncPlay.openSheet(item)}
          inGroup={SyncPlay.inGroup}
          onNext={playNext}
          onToggle={togglePlay}
          onSeekBy={seekBy}
        />
      ) : null}

      {panel === 'secondsearch' && item ? (
        <SubtitleSearch
          itemId={item.id}
          mediaSourceId={src?.mediaSourceId ?? null}
          onBack={() => setPanel('second')}
          onAdded={added => {
            // Downloaded as the second one: the first stays as it is (every track may have a new number)
            const k = secondKey();
            if (k) prefs.setSecondSubFor(k, added.language ?? '?');
            secondHint = { itemId: cur.itemId, index: added.index };
            setPanel('none');
            setToast('Second subtitle added');
            const v = video.current;
            const pos = (v?.currentTime ?? 0) * 10000000;
            const old = RemoteSubs.streamsBefore;
            const now = RemoteSubs.streamsNow;
            onRestart(Math.max(pos, 0), {
              mediaSourceId: src?.mediaSourceId ?? null,
              audioIndex: RemoteSubs.renumber(audioRef.current, old, now),
              subtitleIndex: RemoteSubs.renumber(subRef.current, old, now),
            }, cur.failedAudio, cur.retries, !wantPlay.current);
          }}
        />
      ) : null}

      {panel === 'subsearch' && item ? (
        <SubtitleSearch
          itemId={item.id}
          mediaSourceId={src?.mediaSourceId ?? null}
          onBack={() => setPanel('subs')}
          onAdded={added => {
            // Downloaded to the server: start again from here with it switched on
            Lang.rememberSubtitle(added.language, false, item.seriesId);
            setPanel('none');
            setToast('Subtitles added');
            const v = video.current;
            const pos = (v?.currentTime ?? 0) * 10000000;
            // (Every track may have a new number now: the sound stays on the same one)
            onRestart(Math.max(pos, 0), {
              mediaSourceId: src?.mediaSourceId ?? null,
              audioIndex: RemoteSubs.renumber(audioRef.current, RemoteSubs.streamsBefore, RemoteSubs.streamsNow),
              subtitleIndex: added.index,
            },
              cur.failedAudio, cur.retries, !wantPlay.current);
          }}
        />
      ) : panel !== 'none' && panel !== 'secondsearch' ? (
        <View style={[StyleSheet.absoluteFill, { flexDirection: 'row', justifyContent: 'flex-end' }]}>
          {panel === 'quick' ? (
            <SidePanel
              title="Quick options"
              width={360}
              options={quickRows.map(r => ({ label: r.label, detail: '', selected: false }))}
              onSelect={i => quickRows[i].run()}
            />
          ) : panel === 'speed' ? (
            <SidePanel
              title="Playback speed"
              width={360}
              options={SPEEDS.map(v => ({ label: v === 1 ? 'Normal (1x)' : `${v}x`, detail: '', selected: v === speed }))}
              onSelect={i => {
                changeSpeed(SPEEDS[i]);
                setPanel('none');
              }}
            />
          ) : panel === 'audio' ? (
            <SidePanel
              title="Audio"
              width={400}
              options={audioStreams.map(a => {
                const [l, d] = Lang.label(a);
                return { label: l, detail: d, selected: a.index === audioIndex };
              })}
              onSelect={i => {
                const a = audioStreams[i];
                const before = audioStreams.find(x => x.index === audioIndex) ?? null;
                setAudioIndex(a.index);
                applyAudio(a.index);
                if (before && before.index !== a.index) watchSound(a, before);
                Lang.rememberAudio(a.language, item?.seriesId ?? null);
                setPanel('none');
              }}
            />
          ) : panel === 'second' ? (
            subIndex < 0 ? (
              <SidePanel
                title="Second subtitle"
                detail="Subtitles are off. Turn on the first one, then come back here for the second."
                width={400}
                options={[{ label: 'Choose the first subtitle', detail: '', selected: false }]}
                onSelect={() => setPanel('subs')}
              />
            ) : (
              <SidePanel
                title="Second subtitle"
                detail="Shown together with the first one"
                width={400}
                // (First, so it's seen: pictures can't be added, or there's nothing else)
                header={secondPictures().length || !secondChoices().length ? (
                  <View style={{ borderRadius: dp(14), backgroundColor: alpha(Fixed.gold, 0.12), borderWidth: dp(1), borderColor: alpha(Fixed.gold, 0.4), padding: dp(14) }}>
                    <Text style={[NovaType.Label, { color: P.text }]}>
                      {secondPictures().length
                        ? "Some subtitles of this video can't be added as the second one: they are pictures, not text."
                        : 'This video has no other subtitle to add.'}
                    </Text>
                    {item && cur.itemId !== PLAYER_TEST_ID ? (
                      <Text style={[NovaType.Button, { color: Fixed.gold, marginTop: dp(6) }]}>To add another one, search online below  ›</Text>
                    ) : null}
                  </View>
                ) : undefined}
                options={[
                  { label: 'Off', detail: '', selected: secondIndex === null },
                  ...secondChoices().map(x => {
                    const st = src?.streams.find(s => s.index === x.index);
                    const [l, d] = st ? Lang.label(st) : [x.title, ''];
                    return { label: l, detail: d, selected: x.index === secondIndex };
                  }),
                  ...secondPictures().map(s => {
                    const [l, d] = Lang.label(s);
                    return { label: l, detail: [d, "Can't be added"].filter(Boolean).join(' · '), selected: false };
                  }),
                  ...(cur.itemId !== PLAYER_TEST_ID ? [{ label: '🔍  Find another online', detail: 'Malayalam, English and more', selected: false }] : []),
                ]}
                onSelect={i => {
                  const choices = secondChoices();
                  const pics = secondPictures().length;
                  if (i === 0) chooseSecond(null, true);
                  else if (i <= choices.length) chooseSecond(choices[i - 1].index, true);
                  else if (i <= choices.length + pics) return; // (pictures: shown, so it's clear they were seen)
                  else {
                    setPanel('secondsearch');
                    return;
                  }
                  setPanel('none');
                }}
              />
            )
          ) : panel === 'look' ? (
            <SidePanel
              title="Subtitle look"
              detail="For every video on this TV"
              width={400}
              options={[
                { label: secondIndex !== null ? 'Move and resize the first' : 'Move and resize', detail: 'With the arrows on the remote', selected: false },
                ...(secondIndex !== null ? [
                  { label: 'Move and resize the second', detail: 'With the arrows on the remote', selected: false },
                  { label: 'Place', detail: SubLook.together ? 'Both together' : 'Apart, one at the top', selected: false },
                ] : []),
                { label: secondIndex !== null ? 'Colour of the first' : 'Colour', detail: SUB_COLOURS[SubLook.v.colour1][0], selected: false },
                ...(secondIndex !== null ? [{ label: 'Colour of the second', detail: SUB_COLOURS[SubLook.v.colour2][0], selected: false }] : []),
                { label: 'Back to normal', detail: 'Size, place and colour', selected: false },
              ]}
              onSelect={i => {
                const two = secondIndex !== null;
                const rows: Array<() => void> = [
                  () => {
                    setPanel('none');
                    setShowInfo(false);
                    setOverlay(false);
                    setAdjusting(1);
                  },
                  ...(two ? [
                    () => {
                      setPanel('none');
                      setShowInfo(false);
                      setOverlay(false);
                      setAdjusting(2);
                    },
                    () => SubLook.toggleTogether(),
                  ] : []),
                  () => SubLook.nextColour(false),
                  ...(two ? [() => SubLook.nextColour(true)] : []),
                  () => SubLook.reset(),
                ];
                rows[i]?.();
                setLookTick(x => x + 1);
              }}
            />
          ) : (
            <SidePanel
              title="Subtitles"
              width={400}
              // A second one next to the first, and how they look: always there, so they can be found
              header={subStreams.length > 1 || subIndex >= 0 ? (
                <View style={{ flexDirection: 'row', columnGap: dp(8) }}>
                  <PanelButton label="Second subtitle" detail={secondIndex === null ? 'Off' : (() => {
                    const st = src?.streams.find(s => s.index === secondIndex);
                    return st ? Lang.label(st)[0] : 'On';
                  })()} onPress={() => setPanel('second')} />
                  <PanelButton label="Appearance" detail="Size, place, colour" onPress={() => setPanel('look')} />
                </View>
              ) : undefined}
              options={[
                // Missing your language? Search the internet (server's OpenSubtitles plugin)
                ...(cur.itemId !== PLAYER_TEST_ID ? [{ label: '🔍  Find subtitles online', detail: 'Malayalam, English and more', selected: false }] : []),
                { label: 'Off', detail: '', selected: subIndex < 0 },
                ...subStreams.map(({ sub, stream }) => {
                  const [l, d] = stream ? Lang.label(stream) : [sub.title, ''];
                  return { label: l, detail: d, selected: sub.index === subIndex };
                }),
              ]}
              onSelect={k => {
                const online = cur.itemId !== PLAYER_TEST_ID ? 1 : 0;
                if (online && k === 0) {
                  setPanel('subsearch');
                  return;
                }
                const i = k - online;
                const seriesId = item?.seriesId ?? null;
                if (i === 0) {
                  setSubIndex(-1);
                  applySubs(-1);
                  Lang.rememberSubtitle(null, true, seriesId);
                } else {
                  const x = subStreams[i - 1];
                  setSubIndex(x.sub.index);
                  applySubs(x.sub.index);
                  Lang.rememberSubtitle(x.stream?.language ?? x.sub.language, false, seriesId);
                }
                setPanel('none');
              }}
            />
          )}
        </View>
      ) : null}

      {saver && active && !error ? <PauseScreensaver onClose={() => setSaver(false)} /> : null}

      {error ? (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
          <View style={{ backgroundColor: alpha(P.bg, 0.9), borderRadius: dp(22), padding: dp(32), alignItems: 'center', maxWidth: dp(640) }}>
            <Text style={[NovaType.Title, { color: P.text }]}>Can't play this</Text>
            <View style={{ height: dp(8) }} />
            <Text style={[NovaType.Body, { color: P.textDim, textAlign: 'center' }]}>{error}</Text>
            <View style={{ height: dp(20) }} />
            <NovaButton ref={goBackRef} text="Go back" primary hasTVPreferredFocus onPress={onExit} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

// ---------- overlay ----------

function Overlay(props: {
  item: Item | null;
  showInfo: boolean;
  playing: boolean;
  position: number;
  duration: number;
  scrubbing: boolean;
  speedActive: boolean;
  fitActive: boolean;
  hasNext: boolean;
  playRef: React.RefObject<any>;
  seekRef: React.RefObject<any>;
  onSeekFocus: (f: boolean) => void;
  onPanel: (p: Panel) => void;
  onInfo: () => void;
  onFit: () => void;
  onSync: () => void;
  inGroup: boolean;
  onNext: () => void;
  onToggle: () => void;
  onSeekBy: (ms: number) => void;
}) {
  const P = usePalette();
  const { item, showInfo, position, duration } = props;
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(opacity, { toValue: 1, duration: 250, useNativeDriver: true }).start();
  }, [opacity]);

  const bits: string[] = [];
  if (item) {
    if (item.year !== null) bits.push(String(item.year));
    if (item.communityRating !== null) bits.push('★ ' + item.communityRating.toFixed(1));
    const ep = episodeLabel(item);
    if (ep) bits.push(ep);
    if (isEpisode(item)) bits.push(item.name);
  }
  const ep = item ? episodeLabel(item) : null;

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity }]}>
      {/* Scrims */}
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            experimental_backgroundImage:grad(
              `linear-gradient(to bottom, ${alpha(P.bgDeep, 0.8)} 0%, ${alpha(P.bgDeep, 0.2)} 25%, ` +
              `${alpha(P.bgDeep, 0.2)} 55%, ${alpha(P.bgDeep, 0.95)} 100%)`),
          },
        ]}
      />
      {showInfo ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: alpha(P.bgDeep, 0.6) }]} /> : null}

      {/* Top bar icons */}
      <View style={{ position: 'absolute', left: dp(48), top: dp(32), flexDirection: 'row', columnGap: dp(12) }}>
        <RoundIcon icon="closed_caption" onPress={() => props.onPanel('subs')} />
        <RoundIcon icon="surround_sound" onPress={() => props.onPanel('audio')} />
        <RoundIcon icon="speed" active={props.speedActive} onPress={() => props.onPanel('speed')} />
        <RoundIcon icon="aspect_ratio" active={props.fitActive} onPress={props.onFit} />
        {props.hasNext ? <RoundIcon icon="skip_next" onPress={props.onNext} /> : null}
        <RoundIcon icon="groups" active={props.inGroup} onPress={props.onSync} />
        <RoundIcon icon="info" active={showInfo} onPress={props.onInfo} />
      </View>

      {/* Info: synopsis + cast */}
      {showInfo && item ? (
        <View style={{ position: 'absolute', left: dp(48), right: dp(48), top: dp(104), flexDirection: 'row' }}>
          <View style={{ flex: 1, paddingRight: dp(48) }}>
            <Text style={[NovaType.Caption, { color: P.textFaint }]}>SYNOPSIS</Text>
            <View style={{ height: dp(12) }} />
            <Text raw numberOfLines={7} style={[NovaType.Body, { fontSize: sp(17), lineHeight: sp(27), color: P.text }]}>{item.overview}</Text>
          </View>
          <View style={{ width: dp(340) }}>
            <Text style={[NovaType.Caption, { color: P.textFaint }]}>CAST & CREW</Text>
            <View style={{ height: dp(10) }} />
            <ScrollView style={{ height: dp(270) }} contentContainerStyle={{ rowGap: dp(12) }}>
              {item.people.slice(0, 20).map((p, i) => (
                <View key={p.id + i} style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <View style={{ width: dp(48), height: dp(48), borderRadius: dp(24), overflow: 'hidden', backgroundColor: P.surfaceHi, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={[NovaType.Section, { color: P.textDim }]}>{p.name.slice(0, 1)}</Text>
                    <NetImage uri={api.personImage(p, 120)} style={StyleSheet.absoluteFill} />
                  </View>
                  <View style={{ width: dp(14) }} />
                  <View style={{ flex: 1 }}>
                    <Text raw style={[NovaType.Label, { fontSize: sp(15), color: P.text }]}>{p.name}</Text>
                    <Text numberOfLines={1} style={[NovaType.Label, { fontSize: sp(12), color: P.textFaint }]}>{p.role || p.type}</Text>
                  </View>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      ) : null}

      {/* Bottom block */}
      <View style={{ position: 'absolute', left: dp(48), right: dp(48), bottom: dp(28) }}>
        {item ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <TitleOrLogo item={item} maxLogoH={52} maxLogoW={260} big={false} />
              {bits.map((b, i) => (
                <React.Fragment key={i}>
                  <Text style={[NovaType.Section, { color: P.textFaint }]}>  •  </Text>
                  <Text numberOfLines={1} style={[NovaType.Section, { color: b === ep ? P.accent : P.text }]}>{b}</Text>
                </React.Fragment>
              ))}
            </View>
            <View style={{ height: dp(18) }} />
          </>
        ) : null}
        <SeekBar
          seekRef={props.seekRef}
          position={position}
          duration={duration}
          scrubbing={props.scrubbing}
          onFocus={props.onSeekFocus}
          onPress={props.onToggle}
        />
        <View style={{ height: dp(8) }} />
        <View style={{ flexDirection: 'row' }}>
          <Text style={[NovaType.Label, { color: P.textDim }]}>{formatTime(position)}</Text>
          <View style={{ flex: 1 }} />
          {duration > 0 ? (
            <Text style={[NovaType.Label, { color: P.textFaint }]}>Ends at {clockText(new Date(Date.now() + (duration - position)))}   ·   </Text>
          ) : null}
          <Text style={[NovaType.Label, { color: P.textDim }]}>-{formatTime(duration - position)}</Text>
        </View>
        <View style={{ height: dp(14) }} />
        <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', columnGap: dp(28) }}>
          <RoundIcon icon="replay_10" size={52} onPress={() => props.onSeekBy(-10000)} />
          <PlayButton ref={props.playRef} playing={props.playing} onPress={props.onToggle} />
          <RoundIcon icon="forward_10" size={52} onPress={() => props.onSeekBy(10000)} />
          {props.hasNext ? <RoundIcon icon="skip_next" size={52} onPress={props.onNext} /> : null}
        </View>
      </View>
    </Animated.View>
  );
}

function SeekBar({ seekRef, position, duration, scrubbing, onFocus, onPress }: {
  seekRef: React.RefObject<any>;
  position: number;
  duration: number;
  scrubbing: boolean;
  onFocus: (f: boolean) => void;
  onPress: () => void;
}) {
  const P = usePalette();
  const [focused, setFocused] = useState(false);
  useRemoteTarget(seekRef, onPress);
  const [self, setSelf] = useState<number | undefined>(undefined);
  useEffect(() => {
    const t = setTimeout(() => setSelf(seekRef.current ? findNodeHandle(seekRef.current) ?? undefined : undefined), 50);
    return () => clearTimeout(t);
  }, [seekRef]);
  const frac = duration > 0 ? Math.max(0, Math.min(1, position / duration)) : 0;
  const activeBar = focused || scrubbing;
  const h = dp(activeBar ? 8 : 4);
  return (
    <Pressable
      ref={seekRef}
      onFocus={() => {
        setFocused(true);
        noteFocus(seekRef, true);
        onFocus(true);
      }}
      onBlur={() => {
        setFocused(false);
        noteFocus(seekRef, false);
        onFocus(false);
      }}
      onPress={onPress}
      nextFocusLeft={self}
      nextFocusRight={self}
      style={{ height: dp(36), justifyContent: 'center' }}
    >
      <View style={{ height: h, borderRadius: dp(4), backgroundColor: '#FFFFFF33', overflow: 'hidden' }}>
        <View style={{ height: h, width: `${frac * 100}%`, experimental_backgroundImage: grad(accentH(P)) }} />
      </View>
      {activeBar ? (
        <View
          style={{
            position: 'absolute',
            left: `${frac * 100}%`,
            marginLeft: dp(-9),
            width: dp(18),
            height: dp(18),
            borderRadius: dp(9),
            backgroundColor: '#FFFFFF',
            borderWidth: dp(3),
            borderColor: P.accent,
          }}
        />
      ) : null}
    </Pressable>
  );
}

export function PlayButton({ playing, onPress, ref }: { playing: boolean; onPress: () => void } & { ref?: React.Ref<any> }) {
  const P = usePalette();
  return (
    <FocusSurface ref={ref} onPress={onPress} radius={38} focusedScale={1.1} borderWidth={0}>
      {focused => (
        <View
          style={{
            width: dp(76),
            height: dp(76),
            borderRadius: dp(38),
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: focused ? '#FFFFFF' : Fixed.white12,
            borderWidth: dp(2),
            borderColor: focused ? 'transparent' : '#FFFFFFCC',
          }}
        >
          <Icon name={playing ? 'pause' : 'play'} size={38} color={focused ? P.onFocus : '#FFFFFF'} />
        </View>
      )}
    </FocusSurface>
  );
}

export function RoundIcon({ icon, size = 46, active = false, onPress }: { icon: IconName; size?: number; active?: boolean; onPress: () => void }) {
  const P = usePalette();
  return (
    <FocusSurface hug onPress={onPress} radius={size / 2} focusedScale={1.12} borderWidth={0} glow={false}>
      {focused => (
        <View
          style={{
            width: dp(size),
            height: dp(size),
            borderRadius: dp(size / 2),
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: focused ? '#FFFFFF' : active ? alpha(P.accent, 0.33) : Fixed.white10,
          }}
        >
          <Icon name={icon} size={size * 0.5} color={focused ? P.onFocus : '#FFFFFF'} />
        </View>
      )}
    </FocusSurface>
  );
}

/** Seek feedback when the controls are hidden */
function SeekToast({ trigger, position, duration }: { trigger: number; position: number; duration: number }) {
  const P = usePalette();
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    setVisible(true);
    const t = setTimeout(() => setVisible(false), 1600);
    return () => clearTimeout(t);
  }, [trigger]);
  if (!visible) return null;
  const frac = duration > 0 ? Math.max(0, Math.min(1, position / duration)) : 0;
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        paddingHorizontal: dp(48),
        paddingVertical: dp(30),
        experimental_backgroundImage: grad(`linear-gradient(to bottom, transparent 0%, ${alpha(P.bgDeep, 0.8)} 100%)`),
      }}
    >
      <View style={{ height: dp(5), borderRadius: dp(3), backgroundColor: '#FFFFFF33', overflow: 'hidden' }}>
        <View style={{ height: dp(5), width: `${frac * 100}%`, experimental_backgroundImage: grad(accentH(P)) }} />
      </View>
      <View style={{ height: dp(8) }} />
      <Text style={[NovaType.Label, { color: P.text }]}>
        {formatTime(position)} / {formatTime(duration)}
      </Text>
    </View>
  );
}


/** One of the two boxes at the top of the Subtitles panel */
function PanelButton({ label, detail, onPress }: { label: string; detail: string; onPress: () => void }) {
  const P = usePalette();
  return (
    <FocusSurface onPress={onPress} radius={14} focusedScale={1.02} glow={false} style={{ flex: 1 }}>
      {focused => (
        <View style={{ paddingHorizontal: dp(14), paddingVertical: dp(10), backgroundColor: focused ? alpha(P.accent, 0.2) : '#FFFFFF14' }}>
          <Text numberOfLines={1} style={[NovaType.Button, { color: P.text }]}>{label}</Text>
          <Text numberOfLines={1} style={[NovaType.Label, { fontSize: sp(12), color: P.textDim }]}>{detail}</Text>
        </View>
      )}
    </FocusSurface>
  );
}
