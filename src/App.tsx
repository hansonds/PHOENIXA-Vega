import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, View, AppState, Text as RNText } from 'react-native';
import { Pressable } from '@amazon-devices/react-native-kepler';
import { FocusManager, HWEvent, useHideSplashScreenCallback, useTVEventHandler } from '@amazon-devices/react-native-kepler';
import { api } from './data/jellyfin';
import { onLanguage, refreshLanguage } from './i18n';
import { startTvRemote } from './remote/tvRemote';
import { profileGone } from './data/prefs';
import { Profile, loadPrefs, prefs, profileKey } from './data/prefs';
import { WatchPosition } from './data/watchPosition';
import { News } from './data/news';
import { checkAv1, checkSizes } from './player/deviceProfile';
import { ServerMessages } from './data/serverMessages';
import { ServerMessageBanner } from './components/ServerMessageBanner';
import { SyncPlay } from './syncplay/syncplay';
import { VoiceSearch, startContentLauncher, useVoiceSearch } from './search/voiceSearch';
import { SyncPlayNotice, SyncPlaySheet } from './syncplay/SyncPlayUi';
import { LibrariesScreen } from './screens/LibrariesScreen';
import { ProfilesScreen } from './screens/ProfilesScreen';
import { installBackHandler } from './nav/back';
import { Screen, StackEntry, nav, useNav } from './nav/navigator';
import { HomeScreen, homeState } from './screens/HomeScreen';
import { LoginScreen } from './screens/LoginScreen';
import { PlayerScreen } from './player/PlayerScreen';
import { SeasonsScreen } from './screens/SeasonsScreen';
import { LiveGroupScreen, LiveTvScreen, PlaylistsScreen } from './live/LiveScreens';
import { LivePlayerScreen } from './live/LivePlayerScreen';
import { LiveTv } from './live/liveTv';
import { APP_VERSION, AboutScreen, SettingsScreen } from './screens/SettingsScreen';
import { DashboardScreen } from './screens/DashboardScreen';
import { DetailScreen } from './screens/DetailScreen';
import { FavoritesScreen } from './screens/FavoritesScreen';
import { LibraryScreen } from './screens/LibraryScreen';
import { PersonScreen } from './screens/PersonScreen';
import { SearchScreen } from './screens/SearchScreen';
import { TorviaScreen, TorviaTitleScreen } from './screens/TorviaScreen';
import { SCREEN_W } from './theme/scale';
import { ThemeStore, usePalette, grad } from './theme/theme';
import { UiScale } from './theme/uiScale';

/** Whatever breaks, also while starting, is shown on the screen instead of closing PHOENIXA */
export function App() {
  return (
    <Guard>
      <Main />
    </Guard>
  );
}

/** One part of starting up: when it fails, the rest still starts */
function part<T>(name: string, run: () => T): T | undefined {
  try {
    return run();
  } catch (e) {
    console.log(`PHOENIXA: ${name} didn't start`, e);
    return undefined;
  }
}

function Main() {
  const [ready, setReady] = useState(false);
  // Settings → Language: every screen is drawn again in the new language (the screens you came through stay)
  const [langKey, setLangKey] = useState(0);
  const hideSplash = useHideSplashScreenCallback();

  useEffect(() => {
    let gone = false;
    const stops: Array<(() => unknown) | undefined> = [];
    /** What runs along with the app; only once the first screen is there (some of it asks which screen is open) */
    const startServices = () => {
      // "Alexa, search … / play …" said while PHOENIXA is open comes to PHOENIXA's Search
      part('Content Launcher', startContentLauncher);
      stops.push(part('messages', () => ServerMessages.watch()));
      // TV: while Home or a library is on the screen, look every minute for newly added titles
      stops.push(part('new titles', () => News.watch(() => ['Home', 'Libraries', 'Lib'].includes(nav.current.kind))));
      // A phone signed in as the same person can be this TV's remote (through the server)
      stops.push(part('phone remote', startTvRemote));
      // Live TV the server has for this person: at once as last time, then asked now and every few minutes
      part('Live TV', () => {
        LiveTv.load().then(() => LiveTv.askServer()).catch(() => {});
        const forgetLive = (k: string) => LiveTv.forget(k);
        profileGone.add(forgetLive);
        const liveAsk = setInterval(() => {
          if (AppState.currentState === 'active') LiveTv.askServer();
        }, 180000);
        stops.push(() => profileGone.delete(forgetLive), () => clearInterval(liveAsk));
      });
      // Back in the app: send positions that are still waiting (does nothing when there are none)
      part('app state', () => {
        const appState = AppState.addEventListener('change', s => {
          if (s === 'active') {
            WatchPosition.sync();
            refreshLanguage(); // (the TV's language may have changed)
          }
        });
        stops.push(() => appState.remove());
      });
    };
    stops.push(part('Back button', installBackHandler));
    stops.push(onLanguage(() => setLangKey(k => k + 1)));
    (async () => {
      await loadPrefs();
      part('crash log', installCrashLog);
      // Places kept on this TV; what couldn't be sent last time (app closed, no internet) goes now
      try {
        await WatchPosition.load();
      } catch (e) {
        console.log('PHOENIXA: saved places unreadable', e);
      }
      if (gone) return;
      part('sending places', () => WatchPosition.sync());
      // Whether 4K AV1 has a decoder chip here (a version this TV can't keep up with is skipped)
      part('decoder check', () => checkAv1().then(checkSizes).catch(() => {}));
      part('language', refreshLanguage);
      part('theme', () => ThemeStore.init());
      part('sizes', () => UiScale.init());
      nav.init(part('first screen', startScreen) ?? { kind: 'Login' });
      setReady(true);
      part('splash screen', hideSplash);
      startServices();
    })();
    return () => {
      gone = true;
      stops.forEach(s => s?.());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!ready) return <View style={{ flex: 1, backgroundColor: '#181012' }} />;
  return (
    <ThemedBackground>
      <Guard>
        <Screens key={langKey} />
      </Guard>
      <VoiceRouter />
      {/* Watch together: its menu and its short messages */}
      <SyncPlaySheet />
      <SyncPlayNotice />
      {/* Messages from the server owner, over everything (the player too) */}
      <ServerMessageBanner />
    </ThemedBackground>
  );
}

/**
 * A page that breaks while drawing shows what went wrong (kept for Settings → crash report) instead of closing
 * PHOENIXA, and OK goes back to Home.
 */
class Guard extends React.Component<{ children: React.ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: any) {
    return { error: `${String(e?.message ?? e)}\n${String(e?.stack ?? '').split('\n').slice(0, 6).join('\n')}` };
  }
  componentDidCatch(e: any) {
    try {
      prefs.lastCrashVersion = APP_VERSION;
      prefs.lastCrash = `${String(e?.message ?? e)}\n${String(e?.stack ?? '').slice(0, 4000)}`;
    } catch {
      // ignore
    }
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 }}>
        <RNText style={{ color: '#FFFFFF', fontSize: 26, marginBottom: 12 }}>Something went wrong</RNText>
        <RNText style={{ color: '#FFFFFFAA', fontSize: 15, marginBottom: 24, maxWidth: 900 }}>{this.state.error}</RNText>
        <Pressable
          hasTVPreferredFocus
          onPress={() => {
            this.setState({ error: null });
            if (api.isLoggedIn) nav.reset({ kind: 'Home' });
          }}
          style={({ focused }: any) => ({ paddingHorizontal: 28, paddingVertical: 12, borderRadius: 24, backgroundColor: focused ? '#FFFFFF' : '#FFFFFF33' })}
        >
          {({ focused }: any) => <RNText style={{ color: focused ? '#000000' : '#FFFFFF', fontSize: 18 }}>Go to Home</RNText>}
        </Pressable>
      </View>
    );
  }
}

/** Page background with the two soft glows (top-right and bottom-left) */
function ThemedBackground({ children }: { children: React.ReactNode }) {
  const P = usePalette();
  // Android draws these on a 1920 px wide TV
  const px = (v: number) => (v / 1920) * SCREEN_W;
  return (
    <View style={{ flex: 1, backgroundColor: P.bg.slice(0, 7) }}>
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { experimental_backgroundImage: grad(`radial-gradient(circle ${px(1400)}px at ${px(1600)}px 0px, ${P.glow1} 0%, transparent 100%)`) }]}
      />
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { experimental_backgroundImage: grad(`radial-gradient(circle ${px(1200)}px at 0px ${px(1100)}px, ${P.glow2} 0%, transparent 100%)`) }]}
      />
      {children}
    </View>
  );
}

/** Saves the reason for a crash so it can be read in Settings (helps fixing it). */
function installCrashLog() {
  const g: any = globalThis as any;
  const eu = g.ErrorUtils;
  if (!eu?.setGlobalHandler) return;
  const previous = eu.getGlobalHandler?.();
  eu.setGlobalHandler((e: any, isFatal?: boolean) => {
    try {
      const d = new Date();
      const when = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      prefs.lastCrashVersion = APP_VERSION;
      prefs.lastCrash = `${when}${isFatal ? ' · fatal' : ''}\n${String(e?.message ?? e)}\n${String(e?.stack ?? '').slice(0, 4000)}`;
    } catch {
      // ignore
    }
    previous?.(e, isFatal);
  });
}

/** More than one person on this device: ask who's watching */
function startScreen(): Screen {
  const profiles = prefs.profiles;
  if (profiles.length > 1) return { kind: 'Profiles' };
  if (api.isLoggedIn) return { kind: 'Home' };
  if (profiles.length === 1) {
    prefs.switchTo(profiles[0]);
    return { kind: 'Home' };
  }
  return { kind: 'Login' };
}

/** Everything that belongs to the signed-in person starts fresh */
function freshSession() {
  // A different person now: leave any watch party the previous one was in
  if (SyncPlay.inGroup) SyncPlay.leave();
  ServerMessages.clear();
  homeState.reset();
  nav.clearSession();
  // Live TV the server has for this person
  setTimeout(() => LiveTv.askServer(), 500);
}

/** Leaves a watch party while still signed in as the person who joined it (before any switch) */
function leaveWatchParty() {
  if (SyncPlay.inGroup) SyncPlay.leave();
}

function signOut() {
  leaveWatchParty();
  const tok = prefs.token;
  const key = prefs.activeKey;
  const me = prefs.profiles.find(p => profileKey(p) === key);
  api.logout(tok);
  if (me) prefs.removeProfile(me);
  else prefs.signOut();
  freshSession();
  nav.reset(prefs.profiles.length ? { kind: 'Profiles' } : { kind: 'Login' });
}

function chooseProfile(p: Profile) {
  const same = profileKey(p) === prefs.activeKey && api.isLoggedIn;
  if (!same) leaveWatchParty();
  prefs.switchTo(p);
  if (!same) freshSession();
  if (same && nav.stack.length > 1) nav.back();
  else nav.reset({ kind: 'Home' });
}

/** Adding a profile, Back: return to "Who's watching?" (and keep the previous sign-in) */
function cancelAddProfile() {
  const list = prefs.profiles;
  const back = list.find(p => profileKey(p) === prefs.activeKey) ?? list[0];
  if (back) prefs.switchTo(back);
  nav.reset({ kind: 'Profiles' });
}

function renderScreen(s: Screen, active: boolean) {
  switch (s.kind) {
    case 'Login':
      return (
        <LoginScreen
          active={active}
          onLoggedIn={() => {
            freshSession();
            nav.reset({ kind: 'Home' });
          }}
          onCancel={prefs.profiles.length ? cancelAddProfile : null}
        />
      );
    case 'Profiles':
      return (
        <ProfilesScreen
          active={active}
          onChoose={chooseProfile}
          onAdd={() => {
            leaveWatchParty();
            prefs.prepareNewSignIn();
            nav.reset({ kind: 'Login' });
          }}
          onBack={nav.stack.length > 1 && api.isLoggedIn ? () => nav.back() : null}
        />
      );
    case 'Libraries':
      return <LibrariesScreen />;
    case 'Home':
      return <HomeScreen active={active} />;
    case 'Settings':
      return <SettingsScreen onSignOut={signOut} active={active} />;
    case 'About':
      return <AboutScreen />;
    case 'Seasons':
      return <SeasonsScreen active={active} />;
    case 'LiveTv':
      return <LiveTvScreen active={active} />;
    case 'LiveGroup':
      return <LiveGroupScreen name={s.name} active={active} />;
    case 'Playlists':
      return <PlaylistsScreen active={active} />;
    case 'LivePlayer':
      return <LivePlayerScreen index={s.index} active={active} />;
    case 'Dashboard':
      return <DashboardScreen active={active} />;
    case 'Lib':
      return <LibraryScreen lib={s.library} active={active} />;
    case 'Search':
      return <SearchScreen active={active} />;
    case 'Favorites':
      return <FavoritesScreen active={active} />;
    case 'Torvia':
      return <TorviaScreen active={active} />;
    case 'TorviaTitle':
      return <TorviaTitleScreen type={s.type} tmdbId={s.tmdbId} name={s.name} active={active} />;
    case 'Detail':
      return <DetailScreen itemId={s.itemId} active={active} />;
    case 'Person':
      return <PersonScreen personId={s.id} name={s.name} active={active} />;
    case 'Player':
      return <PlayerScreen itemId={s.itemId} startTicks={s.startTicks} sync={!!s.sync} active={active} />;
  }
}

/**
 * Every screen in the stack stays mounted, so Home keeps its rows and scroll position when you
 * come back (like Android's HomeState). Only the top screen is shown; it fades in like Android.
 */
/**
 * Voice search anywhere in PHOENIXA: the remote's search / voice key, or Alexa ("search for …"),
 * opens PHOENIXA's own Search. Signed out (or on Who's watching?) it's dropped, like Android.
 */
function VoiceRouter() {
  useNav();
  const ask = useVoiceSearch();
  const top = nav.current;
  useEffect(() => {
    if (!ask) return;
    if (!api.isLoggedIn || top.kind === 'Login' || top.kind === 'Profiles') {
      VoiceSearch.take();
      return;
    }
    // TV: what was playing is left, not kept waiting behind the search (Android 2.7.x)
    if (top.kind === 'Player' || top.kind === 'LivePlayer') {
      nav.back();
      setTimeout(() => nav.push({ kind: 'Search' }), 0);
      return;
    }
    // The Search page takes the words itself (also when it's already open)
    if (top.kind !== 'Search') nav.push({ kind: 'Search' });
  }, [ask, top]);

  // The remote's search / voice key, anywhere (also while a video plays: it pauses behind Search)
  useTVEventHandler((e: HWEvent) => {
    if (e.eventKeyAction !== 0 && e.eventKeyAction !== undefined) return;
    if (VoiceSearch.isSearchKey(e.eventType) && api.isLoggedIn) VoiceSearch.open(null, true);
  });
  return null;
}

function Screens() {
  useNav();
  const stack = nav.stack;
  const top = stack[stack.length - 1];
  return (
    <View style={{ flex: 1 }}>
      {stack.map(e => (
        <ScreenHost key={e.key} entry={e} active={e.key === top.key} />
      ))}
    </View>
  );
}

function ScreenHost({ entry, active }: { entry: StackEntry; active: boolean }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const savedFocus = useRef<number | undefined>(undefined);
  const first = useRef(true);
  useEffect(() => {
    if (active) {
      opacity.setValue(0);
      Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }).start();
      // Coming back to this screen: put the highlight where it was (Home does this itself)
      if (!first.current && entry.screen.kind !== 'Home' && savedFocus.current !== undefined) {
        const tag = savedFocus.current;
        setTimeout(() => {
          try {
            FocusManager.focus(tag);
          } catch {
            // that card is gone
          }
        }, 120);
      }
    } else {
      // Leaving this screen for another one on top: remember the highlighted control
      try {
        savedFocus.current = FocusManager.getFocused();
      } catch {
        savedFocus.current = undefined;
      }
    }
    first.current = false;
  }, [active, opacity, entry.screen.kind]);
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity, display: active ? 'flex' : 'none' }]}>
      {renderScreen(entry.screen, active)}
    </Animated.View>
  );
}
