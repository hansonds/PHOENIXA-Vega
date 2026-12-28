import React, { useEffect, useRef, useState } from 'react';
import { Image, ScrollView, View } from 'react-native';
import { Text } from '../components/Text';
import { prefs } from '../data/prefs';
import { LANGUAGES, chooseLanguage, languageCode, tr } from '../i18n';
import { Season } from '../season/season';
import { LiveTv } from '../live/liveTv';
import { admin } from '../data/admin';
import { api } from '../data/jellyfin';
import { nav } from '../nav/navigator';
import { PLAYER_TEST_ID } from '../player/PlayerScreen';
import { Icon } from '../components/Icon';
import { FocusSurface } from '../components/FocusSurface';
import { OptionSheet } from '../components/OptionSheet';
import { SUB_LANGUAGES } from '../data/remoteSubs';
import { requestFocus } from '../components/focus';
import { TopNav } from '../components/TopNav';
import { NovaButton } from '../components/Widgets';
import { dp, sp } from '../theme/scale';
import { Fixed, NovaType, THEMES, ThemeStore, accentDiag, alpha, usePalette, grad, W } from '../theme/theme';
import { SIDE, UiScale, useCardSize } from '../theme/uiScale';

export const APP_VERSION: string = require('../../package.json').version ?? '1.0.0';
/** Build number shown beside the version, like Android's "2.2.3 (223)" */
const BUILD: string = APP_VERSION.replace(/\./g, '');
const BITRATES = [0, 120, 60, 40, 20, 10, 4];

export function SettingsScreen({ onSignOut, active }: { onSignOut: () => void; active: boolean }) {
  const P = usePalette();
  useCardSize();
  const [bitrateIdx, setBitrateIdx] = useState(Math.max(0, BITRATES.indexOf(prefs.maxBitrateMbps)));
  const [autoNext, setAutoNext] = useState(prefs.autoPlayNext);
  const [matchRate, setMatchRate] = useState(prefs.matchFrameRate);
  const [heroRotate, setHeroRotate] = useState(prefs.heroAutoRotate);
  const [showThemes, setShowThemes] = useState(false);
  const [pickSecond, setPickSecond] = useState(false);
  const [secondLang, setSecondLang] = useState(prefs.secondSubLang);
  const [pickSaver, setPickSaver] = useState(false);
  const [pickLang, setPickLang] = useState(false);
  const langRowRef = useRef<any>(null);
  const [saverSec, setSaverSec] = useState(prefs.saverSeconds);
  // The last crash, only if it happened in this version (a crash from before an update is already fixed)
  const [crash, setCrash] = useState(() => {
    if (prefs.lastCrash && prefs.lastCrashVersion !== APP_VERSION) {
      prefs.lastCrash = null;
      return null;
    }
    return prefs.lastCrash;
  });
  // Server admins: who's watching, devices, library scan, restart, Torvia
  const [isAdmin, setIsAdmin] = useState(prefs.lastAdmin);
  const [torviaVer, setTorviaVer] = useState<string | null>(null);
  useEffect(() => {
    if (!isAdmin || !active) return;
    let live = true;
    admin.torviaVersion().then(v => live && setTorviaVer(v));
    return () => {
      live = false;
    };
  }, [isAdmin, active]);
  const themeRowRef = useRef<any>(null);
  const themesWasOpen = useRef(false);

  useEffect(() => {
    if (showThemes) themesWasOpen.current = true;
    else if (themesWasOpen.current) requestFocus(themeRowRef, 80);
  }, [showThemes]);

  useEffect(() => {
    if (!active) return;
    setCrash(prefs.lastCrash && prefs.lastCrashVersion === APP_VERSION ? prefs.lastCrash : null);
    let live = true;
    admin.isAdmin().then(a => {
      if (live && a !== null) {
        setIsAdmin(a);
        prefs.lastAdmin = a;
      }
    });
    return () => {
      live = false;
    };
  }, [active]);

  return (
    <View style={{ flex: 1 }}>
      <TopNav selected={{ kind: 'Settings' }} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: dp(SIDE), paddingBottom: dp(40) }} showsVerticalScrollIndicator={false}>
        <View style={{ maxWidth: dp(760), rowGap: dp(12) }}>
          <Text style={[NovaType.Title, { color: P.text }]}>Settings</Text>

          {/* Who's signed in, with a quick way to switch */}
          <ProfileCard name={prefs.userName ?? '—'} server={prefs.server} onSwitch={() => nav.push({ kind: 'Profiles' })} />

          {isAdmin ? (
            <SettingRow
              title="Dashboard"
              sub="Everything on your server: who's watching, users, libraries, playback, plugins, tasks, logs and Torvia"
              value="Open"
              onPress={() => nav.push({ kind: 'Dashboard' })}
            />
          ) : null}

          <SectionLabel text="Playback" />
          <SettingRow
            title="Direct play only"
            sub="PHOENIXA always plays the original file. Your server never has to convert anything"
            value="On"
            onPress={() => {}}
          />
          <SettingRow
            title="Streaming quality"
            sub="Lower this if playback buffers on a slow connection"
            value={BITRATES[bitrateIdx] === 0 ? 'Maximum' : `${BITRATES[bitrateIdx]} Mbps`}
            onPress={() => {
              const i = (bitrateIdx + 1) % BITRATES.length;
              setBitrateIdx(i);
              prefs.maxBitrateMbps = BITRATES[i];
            }}
          />
          <SettingRow
            title="Match frame rate"
            sub="Smoother camera moves in films. The screen may go black for a moment when a film starts and ends"
            value={matchRate ? 'On' : 'Off'}
            onPress={() => {
              setMatchRate(!matchRate);
              prefs.matchFrameRate = !matchRate;
            }}
          />
          <SettingRow
            title="Auto-play next episode"
            sub="Start the next episode when one ends"
            value={autoNext ? 'On' : 'Off'}
            onPress={() => {
              setAutoNext(!autoNext);
              prefs.autoPlayNext = !autoNext;
            }}
          />
          <SettingRow
            title="Second subtitle"
            sub="Show a second language with every video that has it. You can also choose one while watching, under Subtitles"
            value={SUB_LANGUAGES.find(l => l[0] === secondLang)?.[1] ?? (secondLang ? secondLang : 'Off')}
            onPress={() => setPickSecond(true)}
          />
          <SettingRow
            title="Screensaver picture time"
            sub="How long each picture stays. The screensaver starts when a video has been paused for a minute"
            value={`${saverSec} seconds`}
            onPress={() => setPickSaver(true)}
          />
          <SettingRow
            title="Test the player"
            sub="Plays a short sample video (H.264 / AAC) to check that video works on this device"
            value="Play"
            onPress={() => nav.push({ kind: 'Player', itemId: PLAYER_TEST_ID, startTicks: 0 })}
          />

          <SectionLabel text="Live TV" />
          <SettingRow
            title="IPTV M3U"
            sub="Add your own M3U playlists. The active one shows as Live TV, for everyone who uses PHOENIXA on this device"
            value={LiveTv.active?.name ?? LiveTv.shared[0]?.name ?? (LiveTv.playlists.length ? tr('Off') : tr('Add'))}
            onPress={() => nav.push({ kind: 'Playlists' })}
          />
          <SectionLabel text="Appearance" />
          <SettingRow
            ref={langRowRef}
            title="Language"
            sub="The language of the app. Films and their descriptions stay as they are on your server"
            value={prefs.language ? LANGUAGES.find(l => l.code === languageCode())?.name ?? 'English' : tr('Automatic · {0}', LANGUAGES.find(l => l.code === languageCode())?.name ?? 'English')}
            onPress={() => setPickLang(true)}
          />
          <SettingRow
            ref={themeRowRef}
            title="Theme"
            sub="Change the colours of the whole app"
            value={ThemeStore.current.name.replace(' (default)', '')}
            onPress={() => setShowThemes(true)}
          />
          <SettingRow
            title="Seasonal themes"
            sub="Decorates Home on festival days, like Onam, Vishu and Christmas. Your theme stays the same"
            value={Season.auto ? tr('Automatic · {0}', tr(Season.region.title)) : tr(Season.region.title)}
            onPress={() => nav.push({ kind: 'Seasons' })}
          />
          <SettingRow
            title="Card size"
            sub="Make posters and thumbnails smaller or bigger"
            value={UiScale.labels[UiScale.cardSizeIndex]}
            onPress={() => UiScale.set((UiScale.cardSizeIndex + 1) % 3)}
          />
          <SettingRow
            title="Rotate featured carousel"
            sub="Cycle the home banner automatically"
            value={heroRotate ? 'On' : 'Off'}
            onPress={() => {
              setHeroRotate(!heroRotate);
              prefs.heroAutoRotate = !heroRotate;
            }}
          />

          {/* Server admins only: the Torvia server plugin (what it adds and where to get it, or that it's active) */}
          {isAdmin && torviaVer !== null ? (
            <>
              <SectionLabel text="Server plugin" />
              <TorviaCard installed={torviaVer || null} />
            </>
          ) : null}

          {/* About: always reachable with the remote */}
          <SectionLabel text="About" />
          <SettingRow
            title="PHOENIXA version"
            sub={'Made with ❤️ by Hanson\n🌐 phoenicx.org'}
            value={`${APP_VERSION} (${BUILD})`}
            subCentered
            onPress={() => nav.push({ kind: 'About' })}
          />

          <SectionLabel text="Account" />
          <View style={{ flexDirection: 'row' }}>
            <NovaButton text="Sign out" icon="logout" onPress={onSignOut} />
          </View>

          {/* Only server admins see the crash report (to send it to the developer) */}
          {isAdmin && crash ? (
            <>
              <View style={{ height: dp(10) }} />
              <Text style={[NovaType.Caption, { color: Fixed.rose }]}>LAST CRASH REPORT</Text>
              <Text style={[NovaType.Label, { color: P.textDim }]}>{crash.split('\n').slice(0, 14).join('\n')}</Text>
              <View style={{ flexDirection: 'row' }}>
                <NovaButton
                  text="Clear crash report"
                  onPress={() => {
                    prefs.lastCrash = null;
                    setCrash(null);
                  }}
                />
              </View>
            </>
          ) : null}
          <View style={{ height: dp(40) }} />
        </View>
      </ScrollView>

      {pickLang && active ? (
        <OptionSheet
          title="Language"
          options={[
            { label: 'Automatic', detail: "Follows this device's language", selected: !prefs.language },
            ...LANGUAGES.map(l => ({ label: l.name, detail: '', selected: l.code === prefs.language })),
          ]}
          onSelect={i => {
            setPickLang(false);
            chooseLanguage(i === 0 ? '' : LANGUAGES[i - 1].code);
          }}
          onDismiss={() => setPickLang(false)}
        />
      ) : null}
      {pickSecond && active ? (
        <OptionSheet
          title="Second subtitle"
          options={[
            { label: 'Off', detail: 'Only when you choose one while watching', selected: secondLang === null },
            ...SUB_LANGUAGES.map(([code, nm]) => ({ label: nm, detail: '', selected: code === secondLang })),
          ]}
          onSelect={i => {
            const v = i === 0 ? null : SUB_LANGUAGES[i - 1][0];
            prefs.secondSubLang = v;
            setSecondLang(v);
            setPickSecond(false);
          }}
          onDismiss={() => setPickSecond(false)}
        />
      ) : null}
      {pickSaver && active ? (
        <OptionSheet
          title="Screensaver picture time"
          options={prefs.saverTimes.map(s => ({ label: `${s} seconds`, detail: s === 5 ? 'Default' : '', selected: s === saverSec }))}
          onSelect={i => {
            prefs.saverSeconds = prefs.saverTimes[i];
            setSaverSec(prefs.saverTimes[i]);
            setPickSaver(false);
          }}
          onDismiss={() => setPickSaver(false)}
        />
      ) : null}
      {showThemes && active ? (
        <OptionSheet
          title="Theme"
          options={THEMES.map((t, i) => ({
            label: t.name,
            detail: i === 1 ? 'Default' : i === 0 ? 'Original cyan & violet look' : '',
            selected: i === ThemeStore.index,
          }))}
          onSelect={i => {
            ThemeStore.set(i);
            setShowThemes(false);
          }}
          onDismiss={() => setShowThemes(false)}
        />
      ) : null}
    </View>
  );
}

const QR_TORVIA = require('../../assets/image/qr_torvia.png');

/**
 * Admins: the Torvia plugin for their Jellyfin server. [installed] = its version when the server has
 * it (a slim "active" card), null = not installed (what it unlocks, and the QR code to get it).
 */
function TorviaCard({ installed }: { installed: string | null }) {
  const P = usePalette();
  const accent = P.accent;
  return (
    <FocusSurface onPress={() => {}} radius={20} focusedScale={1.02}>
      {focused => (
        <View
          style={{
            paddingHorizontal: dp(18), paddingVertical: dp(16), borderRadius: dp(20), borderWidth: dp(1), borderColor: alpha(accent, 0.4),
            experimental_backgroundImage: grad(`linear-gradient(135deg, ${alpha(accent, focused ? 0.3 : 0.18)} 0%, #FFFFFF10 50%, ${alpha(Fixed.gold, 0.1)} 100%)`),
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ width: dp(46), height: dp(46), borderRadius: dp(14), backgroundColor: alpha(accent, 0.22), alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={installed ? 'check_circle_outline' : 'extension'} size={26} color={accent} />
            </View>
            <View style={{ width: dp(14) }} />
            <View style={{ flex: 1 }}>
              <Text style={[NovaType.Section, { color: P.text }]}>{installed ? 'Torvia is active' : 'Unlock the full power of PHOENIXA'}</Text>
              <Text style={[NovaType.Label, { color: P.textDim }]}>
                {installed ? `Torvia server plugin · version ${installed}` : 'with the free Torvia plugin for your Jellyfin server'}
              </Text>
            </View>
          </View>
          {!installed ? (
            <View style={{ marginTop: dp(12), marginBottom: dp(14) }}>
              {[
                'Search for movies and shows and add them to your server, right from the app',
                'Your TorBox cloud library in Jellyfin, ready to play in seconds',
                'Send notifications to everyone on your server',
                'Open source, made for PHOENIXA',
              ].map(line => (
                <View key={line} style={{ flexDirection: 'row', paddingVertical: dp(3) }}>
                  <Text style={[NovaType.Label, { color: accent }]}>✦</Text>
                  <View style={{ width: dp(10) }} />
                  <Text style={[NovaType.Label, { color: P.text, flex: 1 }]}>{line}</Text>
                </View>
              ))}
            </View>
          ) : (
            <View style={{ height: dp(10) }} />
          )}
          {/* The link and a QR code to scan with a phone */}
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <Text style={[NovaType.Label, { color: P.textDim }]}>{installed ? 'Plugin page' : 'Scan the code with your phone to get it'}</Text>
              <Text numberOfLines={2} style={[NovaType.Label, { color: P.textFaint }]}>github.com/hansonds/Torvia-Jellyfin</Text>
            </View>
            <View style={{ width: dp(12) }} />
            <View style={{ width: dp(installed ? 76 : 108), height: dp(installed ? 76 : 108), borderRadius: dp(12), backgroundColor: '#FFFFFF', padding: dp(5) }}>
              <Image source={QR_TORVIA} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
            </View>
          </View>
        </View>
      )}
    </FocusSurface>
  );
}

function SectionLabel({ text }: { text: string }) {
  const P = usePalette();
  return (
    <Text style={[NovaType.Caption, { color: P.textFaint, marginLeft: dp(6), marginTop: dp(14), marginBottom: dp(2) }]}>
      {text.toUpperCase()}
    </Text>
  );
}

/** Your picture, name and server, with a Switch button */
function ProfileCard({ name, server, onSwitch }: { name: string; server: string; onSwitch: () => void }) {
  const P = usePalette();
  const [imgFailed, setImgFailed] = useState(false);
  const img = prefs.userImageTag ? api.userImage() : null;
  return (
    <FocusSurface onPress={onSwitch} radius={20} focusedScale={1.02}>
      {focused => (
        <View
          style={{
            flexDirection: 'row', alignItems: 'center', paddingHorizontal: dp(18), paddingVertical: dp(16),
            experimental_backgroundImage: grad(`linear-gradient(to right, ${alpha(P.accent, focused ? 0.3 : 0.16)} 0%, #FFFFFF14 100%)`),
          }}
        >
          <View
            style={{
              width: dp(56), height: dp(56), borderRadius: dp(28), overflow: 'hidden',
              experimental_backgroundImage: grad(accentDiag(P)), alignItems: 'center', justifyContent: 'center',
            }}
          >
            <Text style={[NovaType.Title, { color: P.onFocus }]}>{name.slice(0, 1).toUpperCase()}</Text>
            {img && !imgFailed ? (
              <Image source={{ uri: img }} onError={() => setImgFailed(true)} style={{ position: 'absolute', width: dp(56), height: dp(56) }} resizeMode="cover" />
            ) : null}
          </View>
          <View style={{ width: dp(16) }} />
          <View style={{ flex: 1 }}>
            <Text style={[NovaType.Caption, { color: P.textFaint }]}>SIGNED IN AS</Text>
            <Text numberOfLines={1} style={[NovaType.Section, { color: P.text }]}>{name}</Text>
            <Text numberOfLines={1} style={[NovaType.Label, { color: P.textDim }]}>{server.replace(/^[a-z]+:\/\//i, '')}</Text>
          </View>
          <View style={{ width: dp(12) }} />
          <View style={{ borderRadius: dp(18), backgroundColor: focused ? P.focus : '#FFFFFF22', paddingHorizontal: dp(14), paddingVertical: dp(8) }}>
            <Text style={[NovaType.Button, { color: focused ? P.onFocus : P.text }]}>Switch</Text>
          </View>
        </View>
      )}
    </FocusSurface>
  );
}

/** One setting: title and value on the first line, the explanation below */
function SettingRow({ title, sub, value, subCentered = false, onPress, ref }: {
  title: string; sub: string; value: string; subCentered?: boolean; onPress: () => void;
} & { ref?: React.Ref<any> }) {
  const P = usePalette();
  return (
    <FocusSurface ref={ref} onPress={onPress} radius={18} focusedScale={1.02}>
      {focused => (
        <View style={{ paddingHorizontal: dp(20), paddingVertical: dp(14), backgroundColor: focused ? '#FFFFFF26' : '#FFFFFF1A' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text numberOfLines={1} style={[NovaType.Section, { color: P.text, flex: 1 }]}>{title}</Text>
            <View style={{ width: dp(12) }} />
            <View style={{ borderRadius: dp(14), backgroundColor: alpha(P.accent, 0.16), paddingHorizontal: dp(12), paddingVertical: dp(4) }}>
              <Text numberOfLines={1} style={[NovaType.Button, { color: P.accent }]}>{value}</Text>
            </View>
          </View>
          <View style={{ height: dp(subCentered ? 10 : 4) }} />
          <Text style={[NovaType.Label, { color: P.textDim, textAlign: subCentered ? 'center' : 'left' }]}>{sub}</Text>
        </View>
      )}
    </FocusSurface>
  );
}

const LOGO = require('../../assets/image/logo_stacked.png');

/** About PHOENIXA: version and credits */
export function AboutScreen() {
  const P = usePalette();
  return (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: dp(80) }}>
      <View style={{ flex: 1, alignItems: 'flex-start' }}>
        <Image source={LOGO} style={{ width: dp(230), height: dp(230) }} resizeMode="contain" />
        <View style={{ height: dp(12) }} />
        <Text style={[NovaType.Section, { ...W[400], color: P.textDim }]}>Your cinema, reimagined.</Text>
      </View>
      <View
        style={{
          width: dp(500), borderRadius: dp(28), borderWidth: dp(1), borderColor: Fixed.stroke, padding: dp(36), rowGap: dp(14),
          experimental_backgroundImage: grad(`linear-gradient(to bottom, ${alpha(P.surfaceHi, 0.2)} 0%, ${alpha(P.surface, 0.4)} 100%)`),
        }}
      >
        <Text style={[NovaType.Caption, { color: P.accent }]}>ABOUT</Text>
        <Text style={[NovaType.Title, { color: P.text }]}>PHOENIXA {APP_VERSION}</Text>
        <Text style={[NovaType.Body, { color: P.textDim }]}>A cinematic Jellyfin client for Fire TV with Vega OS.</Text>
        <View>
          <Text style={[NovaType.Caption, { color: P.textFaint }]}>MADE BY</Text>
          <Text style={[NovaType.Section, { color: P.text }]}>Hanson</Text>
        </View>
        <View>
          <Text style={[NovaType.Caption, { color: P.textFaint }]}>WEBSITE</Text>
          <Text style={[NovaType.Section, { color: P.accent }]}>phoenicx.org</Text>
        </View>
        <Text style={[NovaType.Label, { fontSize: sp(12), color: P.textFaint }]}>
          Powered by Jellyfin, the free software media system. PHOENIXA is an independent project and is not affiliated with or
          endorsed by the Jellyfin project or Amazon.
        </Text>
        <View style={{ flexDirection: 'row', marginTop: dp(6) }}>
          <NovaButton text="Back" primary hasTVPreferredFocus onPress={() => nav.back()} />
        </View>
      </View>
    </View>
  );
}
