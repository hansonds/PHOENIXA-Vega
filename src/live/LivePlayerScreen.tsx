import React, { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { HWEvent, Pressable, useTVEventHandler } from '@amazon-devices/react-native-kepler';
import { KeplerVideoSurfaceView, VideoPlayer } from '@amazon-devices/react-native-w3cmedia';
import { Text } from '../components/Text';
import { noteFocus, requestFocus, useRemoteTarget } from '../components/focus';
import { SidePanel } from '../components/OptionSheet';
import { NovaButton, NovaLoader } from '../components/Widgets';
import { tr } from '../i18n';
import { useBack } from '../nav/back';
import { nav } from '../nav/navigator';
import { onRemoteKey, onRemotePlaystate } from '../remote/tvRemote';
import { deviceProfile } from '../player/deviceProfile';
import { PlayButton, RoundIcon } from '../player/PlayerScreen';
import { dp } from '../theme/scale';
import { Fixed, NovaType, alpha, grad, usePalette } from '../theme/theme';
import { HlsSession, HlsTrouble, NotHls } from './hls';
import { ChannelLogo } from './LiveScreens';
import { Channel, LiveStream, LiveTv, channelCount, openChannel, reportLive } from './liveTv';

const FIT_MODES: Array<'fit' | 'fill' | 'strech'> = ['fit', 'fill', 'strech'];
const FIT_LABELS = ['Fit to screen', 'Zoom to fill', 'Stretch'];

interface Trouble { title: string; text: string; detail: string }

/** Says what went wrong with a channel, in words (as Android PHOENIXA's LivePlayer) */
function explain(e: any): Trouble {
  const code: number = e instanceof HlsTrouble ? e.code : 0;
  const msg = String(e?.message ?? e ?? '');
  const http = /HTTP (\d+)/.exec(msg);
  const status = http ? parseInt(http[1], 10) : code >= 100 && code < 600 ? code : 0;
  let a: string;
  let b: string;
  if (code === 6000 || msg === 'encrypted') [a, b] = [tr('Protected channel'), tr("It only plays in the broadcaster's own app.")];
  else if ([401, 403, 451, 458].includes(status)) [a, b] = [tr('Channel unavailable'), tr("Its server doesn't allow it here. Some channels only work in certain countries.")];
  else if ([404, 410].includes(status)) [a, b] = [tr('Channel offline'), tr("Its link doesn't work any more, or it isn't broadcasting now.")];
  else if (status >= 500) [a, b] = [tr("The channel's server has a problem"), tr('Try again a little later.')];
  else if (msg === 'network') [a, b] = [tr("Can't reach the channel"), tr('Its server is switched off, or there is no internet.')];
  else if (msg === 'timeout') [a, b] = [tr("The channel doesn't answer"), tr('Its server is very slow or off. Try again waits longer.')];
  else if (msg === 'http') [a, b] = [tr("This device can't play this channel"), "This TV's video player only starts this kind of stream from an https:// address, and this one is http://."];
  else if (code === 4000 || msg === 'unsupported') [a, b] = [tr("This device can't play this channel"), tr("Its video or sound is in a form this device doesn't know.")];
  else [a, b] = [tr('Channel unavailable'), tr("What its server sent can't be played.")];
  return { title: a, text: b, detail: msg && !['network', 'timeout', 'encrypted', 'unsupported', 'http'].includes(msg) ? msg : '' };
}

/** The player for live channels: the same look as PHOENIXA's film player, with buttons for the channels */
export function LivePlayerScreen({ index: startIndex, active }: { index: number; active: boolean }) {
  const P = usePalette();
  const channels = useRef<Channel[]>(LiveTv.playing).current;
  const [index, setIndex] = useState(Math.min(Math.max(0, startIndex), Math.max(0, channels.length - 1)));
  const c: Channel | undefined = channels[index];
  const [n, setN] = useState(0); // a new try of the same channel
  const [paused, setPaused] = useState(false);
  const [started, setStarted] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const [reconnecting, setReconnecting] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [overlay, setOverlay] = useState(false);
  const [side, setSide] = useState<'none' | 'channels' | 'audio'>('none');
  const [info, setInfo] = useState(false);
  const [fit, setFit] = useState(0);
  const [fitToast, setFitToast] = useState<string | null>(null);
  const [card, setCard] = useState(true);
  const [hint, setHint] = useState<string | null>(null);
  const [facts, setFacts] = useState<string[]>([]);
  const [tick, setTick] = useState(0);
  const [inited, setInited] = useState(false);

  const video = useRef<VideoPlayer | null>(null);
  const hls = useRef<HlsSession | null>(null);
  const surface = useRef<string | null>(null);
  const server = useRef<{ id: string; s: LiveStream } | null>(null);
  const rootRef = useRef<any>(null);
  const playRef = useRef<any>(null);
  const retryRef = useRef<any>(null);
  const stalls = useRef(0);
  /** A plain stream at an http:// address: Vega's own player never starts those, and doesn't say so */
  const plainHttp = useRef(false);
  // Plays once the picture's surface is there and the stream is set (both can come first)
  const surfaceOk = useRef(false);
  const srcOk = useRef(false);
  const tryPlay = () => {
    if (surfaceOk.current && srcOk.current) video.current?.play();
  };
  const stateRef = useRef({ overlay, side, trouble, info, paused });
  stateRef.current = { overlay, side, trouble, info, paused };

  // Back from the player: the list shows the channel that was on last
  useEffect(() => {
    LiveTv.playingIndex = index;
  }, [index]);

  // ---------- one channel ----------
  useEffect(() => {
    if (!c) return;
    let gone = false;
    const listeners: Array<[string, (e: any) => void]> = [];
    setStarted(false);
    setBuffering(true);
    setTrouble(null);
    setPaused(false);
    setReconnecting(false);
    setInited(false);
    surfaceOk.current = false;
    srcOk.current = false;
    let told = false;
    const fail = (e: any) => {
      if (gone) return;
      setTrouble(explain(e));
      setBuffering(false);
    };
    (async () => {
      try {
        const v = new VideoPlayer();
        video.current = v;
        await v.initialize();
        if (gone) return;
        const on = (type: string, fn: (e: any) => void) => {
          v.addEventListener(type, fn);
          listeners.push([type, fn]);
        };
        on('waiting', () => {
          setBuffering(true);
          // A piece was lost: over the gap
          if (hls.current?.skipGap()) return;
        });
        on('playing', () => {
          setBuffering(false);
          setStarted(true);
          stalls.current = 0;
          setReconnecting(false);
        });
        on('timeupdate', () => setBuffering(false));
        on('pause', () => setPaused(true));
        on('play', () => setPaused(false));
        on('loadedmetadata', () => tryPlay());
        on('error', () => fail(new HlsTrouble('unsupported', 4000)));
        setInited(true);

        // The stream's address (the server's own Live TV is asked for it)
        let url = c.url;
        let headers: Record<string, string> = { 'User-Agent': c.userAgent || 'PHOENIXA/1.0 (Fire TV; Vega OS)' };
        if (c.referer) headers.Referer = c.referer;
        if (c.itemId) {
          const s = await openChannel(c.itemId, deviceProfile());
          if (gone) {
            reportLive('/Stopped', c.itemId, s);
            return;
          }
          server.current = { id: c.itemId, s };
          url = s.url;
          headers = { 'User-Agent': 'PHOENIXA/1.0 (Fire TV; Vega OS)' };
          reportLive('', c.itemId, s);
        }
        plainHttp.current = false;
        const h = new HlsSession(v, url, headers, e => {
          // The line went down while playing: a few new starts, then say so
          if (gone) return;
          if (stalls.current < 3) {
            stalls.current++;
            setReconnecting(true);
            setN(x => x + 1);
          } else fail(e);
        });
        hls.current = h;
        try {
          await h.start();
        } catch (e) {
          if (!(e instanceof NotHls)) throw e;
          hls.current = null;
          if (gone) return;
          if (e.url) url = e.url;
          plainHttp.current = /^http:\/\//i.test(url);
          // A plain stream (MPEG-TS, MP4…): the TV opens it as it is
          if (typeof (v as any).setSrcWithCustomHeaders === 'function') (v as any).setSrcWithCustomHeaders(url, headers);
          else v.src = url;
          v.load();
        }
        if (gone) return;
        srcOk.current = true;
        tryPlay();
      } catch (e) {
        if (!told) {
          told = true;
          fail(e);
        }
      }
    })();
    return () => {
      gone = true;
      hls.current?.stop();
      hls.current = null;
      const v = video.current;
      video.current = null;
      if (v) {
        try {
          v.pause();
          listeners.forEach(([t, f]) => v.removeEventListener(t, f));
          if (surface.current) v.clearSurfaceHandle(surface.current);
          surface.current = null;
          v.deinitializeSync(1500);
        } catch {
          // already gone
        }
      }
      const s = server.current;
      server.current = null;
      if (s) reportLive('/Stopped', s.id, s.s);
    };
  }, [index, n]); // eslint-disable-line react-hooks/exhaustive-deps

  // The server's Live TV: tells it the channel is still watched
  useEffect(() => {
    const t = setInterval(() => {
      const s = server.current;
      if (s) reportLive('/Progress', s.id, s.s, stateRef.current.paused);
    }, 10000);
    return () => clearInterval(t);
  }, []);

  // Stuck for long without a picture: a new start (the line may be weak)
  useEffect(() => {
    if (!buffering || paused || trouble) return;
    const t = setTimeout(() => {
      if (plainHttp.current && !started) setTrouble(explain(new HlsTrouble('http')));
      else if (stalls.current < 3) {
        stalls.current++;
        setReconnecting(true);
        setN(x => x + 1);
      } else setTrouble(explain(new HlsTrouble('timeout')));
    }, started || plainHttp.current ? 20000 : 30000);
    return () => clearTimeout(t);
  }, [buffering, paused, trouble, started, index, n]);

  // Something else on top (a search, a film) or PHOENIXA in the background: the channel stops (a live picture
  // can't wait); back here, it starts again at now, unless it was paused by hand
  const held = useRef(false);
  const activeRef = useRef(active);
  const hold = () => {
    if (held.current) return;
    held.current = !stateRef.current.paused;
    video.current?.pause();
  };
  const unhold = () => {
    if (!held.current) return;
    held.current = false;
    setN(x => x + 1);
  };
  useEffect(() => {
    if (activeRef.current === active) return;
    activeRef.current = active;
    if (!active) hold();
    else unhold();
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const sub = AppState.addEventListener('change', s => {
      if (s !== 'active') hold();
      else if (activeRef.current) unhold();
    });
    return () => sub.remove();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onSurface = (h: string) => {
    surface.current = h;
    video.current?.setSurfaceHandle(h);
    surfaceOk.current = true;
    tryPlay();
  };

  // The channel's name for a moment, when it changes
  useEffect(() => {
    setCard(true);
    const t = setTimeout(() => setCard(false), started ? 3000 : 60000);
    return () => clearTimeout(t);
  }, [index, started]);

  // A word about the channel (its pictures can't be shown, or it has more than one language)
  useEffect(() => {
    if (!started) return;
    const v: any = video.current;
    const tracks = v?.audioTracks;
    if (tracks && tracks.length > 1) {
      setHint(tr('This channel has more than one language: press the Audio button'));
      const t = setTimeout(() => setHint(null), 9000);
      return () => clearTimeout(t);
    }
  }, [started, index]);

  // Info: what really happens, every second
  useEffect(() => {
    if (!info) return;
    const read = () => {
      const v: any = video.current;
      const h = hls.current;
      const out: string[] = [];
      const w = v?.videoWidth ?? 0;
      const hh = v?.videoHeight ?? 0;
      if (w && hh) out.push(`${w} × ${hh}`);
      if (h) {
        out.push(`HLS · ${h.info.container}` + (h.info.codecs ? ` · ${h.info.codecs}` : ''));
        if (h.info.bandwidth) out.push(`${(h.info.bandwidth / 1e6).toFixed(1)} Mbps`);
        out.push(tr('Read ahead: {0} s', h.ahead().toFixed(1)) + ' · ' + tr('Connection: {0} Mbps', ((h.speed * 8) / 1e6).toFixed(1)));
      } else out.push(server.current ? tr("Server's Live TV") : c?.url.split('?')[0].split('.').pop()?.toUpperCase() ?? '');
      setFacts(out.filter(Boolean));
    };
    read();
    const t = setInterval(read, 1000);
    return () => clearInterval(t);
  }, [info, index, n]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (to: number) => {
    if (!channels.length) return;
    const i = ((to % channels.length) + channels.length) % channels.length;
    stalls.current = 0;
    setIndex(i);
  };
  const step = (by: number) => {
    if (channels.length > 1) go(index + by);
  };
  const toggle = () => {
    const v = video.current;
    if (trouble) {
      retry();
      return;
    }
    if (!v) return;
    if (v.paused) {
      // Live: back to now (what was missed meanwhile isn't kept)
      if (hls.current) setN(x => x + 1);
      else v.play();
      setPaused(false);
    } else {
      v.pause();
      setPaused(true);
    }
  };
  const retry = () => {
    stalls.current = 0;
    setTrouble(null);
    setN(x => x + 1);
  };
  const nextFit = () => {
    const f = (fit + 1) % 3;
    setFit(f);
    setFitToast(tr(FIT_LABELS[f]));
  };
  useEffect(() => {
    if (!fitToast) return;
    const t = setTimeout(() => setFitToast(null), 1800);
    return () => clearTimeout(t);
  }, [fitToast]);

  // ---------- the remote ----------
  useTVEventHandler((e: HWEvent) => {
    if (!active || e.eventKeyAction !== 0) return;
    const st = stateRef.current;
    setTick(x => x + 1);
    switch (e.eventType) {
      case 'playpause':
      case 'pause':
        toggle();
        return;
      case 'skip_forward':
      case 'channel_up':
        step(1);
        return;
      case 'skip_backward':
      case 'channel_down':
        step(-1);
        return;
    }
    if (st.side !== 'none') return;
    if (e.eventType === 'menu' || e.eventType === 'info') {
      setInfo(x => !x);
      return;
    }
    if (st.overlay || st.trouble) return;
    if (e.eventType === 'up') step(-1);
    else if (e.eventType === 'down') step(1);
    else if (e.eventType === 'left') setSide('channels');
    else if (e.eventType === 'right') setOverlay(true);
  });

  // A phone as the remote: play / pause, the next channel, stop
  const remoteRef = useRef<(cmd: string) => void>(() => {});
  remoteRef.current = (cmd: string) => {
    if (cmd === 'PlayPause') toggle();
    else if (cmd === 'Pause' && !paused) toggle();
    else if (cmd === 'Unpause' && paused) toggle();
    else if (cmd === 'NextTrack' || cmd === 'FastForward') step(1);
    else if (cmd === 'PreviousTrack' || cmd === 'Rewind') step(-1);
    else if (cmd === 'Stop') nav.back();
  };
  useEffect(() => {
    if (!active) return;
    return onRemotePlaystate(cmd => remoteRef.current(cmd));
  }, [active]);

  useRemoteTarget(rootRef, () => setOverlay(true));
  // The phone's arrows while the buttons are hidden: the same as the TV remote's
  useEffect(() => {
    if (!active) return;
    return onRemoteKey(dir => {
      const st = stateRef.current;
      if (st.overlay || st.side !== 'none' || st.trouble) return false;
      if (dir === 'up') step(-1);
      else if (dir === 'down') step(1);
      else if (dir === 'left') setSide('channels');
      else setOverlay(true);
      return true;
    });
  });

  useBack(active, () => {
    if (side !== 'none') setSide('none');
    else if (info) setInfo(false);
    else if (overlay) setOverlay(false);
    else nav.back();
  });

  // The buttons hide by themselves while it plays
  useEffect(() => {
    if (!overlay || paused || side !== 'none' || info) return;
    const t = setTimeout(() => setOverlay(false), 5000);
    return () => clearTimeout(t);
  }, [overlay, paused, side, info, tick]);

  // The highlight where it belongs
  useEffect(() => {
    if (!active || side !== 'none') return;
    if (trouble) requestFocus(retryRef, 80);
    else if (overlay) requestFocus(playRef, 60);
    else requestFocus(rootRef, 60);
  }, [overlay, side, trouble, active]);

  // A spinner only when it takes a moment
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!buffering || trouble || paused) return;
    const t = setTimeout(() => setSlow(true), 400);
    return () => clearTimeout(t);
  }, [buffering, trouble, paused, index]);

  if (!c) {
    return (
      <View style={{ flex: 1, backgroundColor: '#000000', alignItems: 'center', justifyContent: 'center' }}>
        <NovaButton text={tr('Go back')} hasTVPreferredFocus onPress={() => nav.back()} />
      </View>
    );
  }

  const audio: any[] = (() => {
    const t: any = (video.current as any)?.audioTracks;
    const out: any[] = [];
    try {
      for (let i = 0; t && i < t.length; i++) out.push(t[i]);
    } catch {
      // none
    }
    return out;
  })();

  const channelCard = (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <View style={{ width: dp(84), height: dp(56), borderRadius: dp(12), overflow: 'hidden', backgroundColor: '#FFFFFF26', padding: dp(6) }}>
        <ChannelLogo c={c} />
      </View>
      <View style={{ width: dp(16) }} />
      <View style={{ flex: 1 }}>
        <Text raw numberOfLines={1} style={[NovaType.Title, { color: '#FFFFFF' }]}>{c.name}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ width: dp(8), height: dp(8), borderRadius: dp(4), backgroundColor: paused || !started ? P.textFaint : '#FF4D4D' }} />
          <View style={{ width: dp(7) }} />
          <Text raw numberOfLines={1} style={[NovaType.Label, { color: P.textDim, flexShrink: 1 }]}>
            {[tr('LIVE'), c.now, c.group, `${index + 1} / ${channels.length}`].filter(Boolean).join('  ·  ')}
          </Text>
        </View>
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: '#000000' }}>
      {inited ? (
        <KeplerVideoSurfaceView
          key={`${index}-${n}`}
          style={StyleSheet.absoluteFill}
          scalingmode={FIT_MODES[fit]}
          onSurfaceViewCreated={onSurface}
          onSurfaceViewDestroyed={(h: string) => {
            if (h === surface.current) {
              video.current?.clearSurfaceHandle(h);
              surface.current = null;
            }
          }}
        />
      ) : null}

      {/* Catches the remote's keys when the buttons are hidden */}
      <Pressable
        ref={rootRef}
        focusable={!overlay && side === 'none' && !trouble}
        style={StyleSheet.absoluteFill}
        onFocus={() => noteFocus(rootRef, true)}
        onBlur={() => noteFocus(rootRef, false)}
        onPress={() => setOverlay(true)}
      >
        <View />
      </Pressable>

      {slow ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
          <NovaLoader size={90} />
          {reconnecting ? <Pill text={tr('Connection lost · reconnecting…')} style={{ marginTop: dp(30) }} /> : null}
        </View>
      ) : null}

      {overlay && !trouble ? (
        <View
          style={[StyleSheet.absoluteFill, {
            experimental_backgroundImage: grad(`linear-gradient(to bottom, ${alpha(P.bgDeep, 0.8)} 0%, ${alpha(P.bgDeep, 0.15)} 30%, ${alpha(P.bgDeep, 0.15)} 55%, ${alpha(P.bgDeep, 0.95)} 100%)`),
          }]}
        >
          <View style={{ flexDirection: 'row', columnGap: dp(12), paddingLeft: dp(48), paddingTop: dp(32) }}>
            <RoundIcon icon="format_list_bulleted" onPress={() => setSide('channels')} />
            <RoundIcon icon="surround_sound" onPress={() => setSide('audio')} />
            <RoundIcon icon="aspect_ratio" active={fit !== 0} onPress={nextFit} />
            <RoundIcon icon="info" active={info} onPress={() => setInfo(x => !x)} />
          </View>
          <View style={{ flex: 1 }} />
          <View style={{ paddingHorizontal: dp(48), paddingVertical: dp(28) }}>
            {channelCard}
            <View style={{ height: dp(16) }} />
            <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', columnGap: dp(28) }}>
              {channels.length > 1 ? <RoundIcon icon="skip_previous" size={52} onPress={() => step(-1)} /> : null}
              <PlayButton ref={playRef} playing={!paused} onPress={toggle} />
              {channels.length > 1 ? <RoundIcon icon="skip_next" size={52} onPress={() => step(1)} /> : null}
            </View>
          </View>
        </View>
      ) : null}

      {/* Changing channels without the buttons: only the name */}
      {card && !overlay && !trouble ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: dp(48), paddingTop: dp(60), paddingBottom: dp(28),
            experimental_backgroundImage: grad(`linear-gradient(to bottom, transparent 0%, ${alpha(P.bgDeep, 0.9)} 100%)`),
          }}
        >
          {channelCard}
        </View>
      ) : null}

      {info && !trouble ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: dp(90), right: dp(48), backgroundColor: alpha(P.bgDeep, 0.8), borderRadius: dp(16), borderWidth: dp(1), borderColor: Fixed.stroke, padding: dp(16) }}>
          <Text raw style={[NovaType.Button, { color: P.text }]}>{c.name}</Text>
          {(facts.length ? facts : [tr('Loading…')]).map((f, i) => (
            <Text raw key={i} style={[NovaType.Label, { color: P.textDim }]}>{f}</Text>
          ))}
        </View>
      ) : null}

      {hint ? <Pill text={hint} style={{ position: 'absolute', top: dp(40), alignSelf: 'center' }} /> : null}
      {fitToast ? <Pill text={fitToast} style={{ position: 'absolute', top: dp(40), alignSelf: 'center' }} /> : null}

      {trouble ? (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
          <View style={{ maxWidth: dp(560), alignItems: 'center', backgroundColor: alpha(P.bg, 0.92), borderRadius: dp(22), borderWidth: dp(1), borderColor: Fixed.stroke, padding: dp(26) }}>
            <Text raw numberOfLines={1} style={[NovaType.Label, { color: P.accent }]}>{c.name}</Text>
            <Text raw style={[NovaType.Title, { color: P.text, textAlign: 'center' }]}>{trouble.title}</Text>
            <View style={{ height: dp(8) }} />
            <Text raw style={[NovaType.Body, { color: P.textDim, textAlign: 'center' }]}>{trouble.text}</Text>
            {trouble.detail ? <Text raw style={[NovaType.Label, { color: P.textFaint }]}>{trouble.detail}</Text> : null}
            <View style={{ height: dp(18) }} />
            <View style={{ flexDirection: 'row', columnGap: dp(12) }}>
              <NovaButton ref={retryRef} text={tr('Try again')} primary compact onPress={retry} />
              {channels.length > 1 ? <NovaButton text={tr('Next channel')} icon="skip_next" compact onPress={() => step(1)} /> : null}
              <NovaButton text={tr('Go back')} compact onPress={() => nav.back()} />
            </View>
          </View>
        </View>
      ) : null}

      {side === 'channels' && active ? (
        <View style={[StyleSheet.absoluteFill, { flexDirection: 'row', justifyContent: 'flex-end' }]}>
          <SidePanel
            title={c.group}
            detail={channelCount(channels.length)}
            width={400}
            options={channels.map((x, i) => ({ label: x.name, detail: x.now ?? '', selected: i === index }))}
            onSelect={i => {
              setSide('none');
              setOverlay(false);
              if (i !== index) go(i);
            }}
          />
        </View>
      ) : null}

      {side === 'audio' && active ? (
        <View style={[StyleSheet.absoluteFill, { flexDirection: 'row', justifyContent: 'flex-end' }]}>
          <SidePanel
            title={tr('Audio')}
            width={400}
            empty={tr('Loading…')}
            options={audio.map((t, i) => ({ label: t.label || t.language || `${tr('Audio')} ${i + 1}`, detail: t.label && t.language ? t.language : '', selected: !!t.enabled }))}
            onSelect={i => {
              try {
                audio.forEach((t, j) => (t.enabled = j === i));
              } catch {
                // this stream has one sound
              }
              setSide('none');
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

function Pill({ text, style }: { text: string; style?: any }) {
  const P = usePalette();
  return (
    <View pointerEvents="none" style={[{ backgroundColor: alpha(P.bgDeep, 0.78), borderRadius: dp(16), paddingHorizontal: dp(16), paddingVertical: dp(8) }, style]}>
      <Text raw style={[NovaType.Label, { color: '#FFFFFF', textAlign: 'center' }]}>{text}</Text>
    </View>
  );
}
