import React, { useEffect, useRef, useState } from 'react';
import { Image, ScrollView, Text, View } from 'react-native';
import { prefs } from '../data/prefs';
import { admin } from '../data/admin';
import { api } from '../data/jellyfin';
import { nav } from '../nav/navigator';
import { PLAYER_TEST_ID } from '../player/PlayerScreen';
import { FocusSurface } from '../components/FocusSurface';
import { OptionSheet } from '../components/OptionSheet';
import { requestFocus } from '../components/focus';
import { TopNav } from '../components/TopNav';
import { NovaButton } from '../components/Widgets';
import { dp, sp } from '../theme/scale';
import { Fixed, NovaType, THEMES, ThemeStore, accentDiag, alpha, usePalette, grad } from '../theme/theme';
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
  const [heroRotate, setHeroRotate] = useState(prefs.heroAutoRotate);
  const [showThemes, setShowThemes] = useState(false);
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
  }, [active, prefs.userId]);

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
              sub="Who's watching now, activity, devices, library scan, restart and Torvia"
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
            title="Auto-play next episode"
            sub="Start the next episode when one ends"
            value={autoNext ? 'On' : 'Off'}
            onPress={() => {
              setAutoNext(!autoNext);
              prefs.autoPlayNext = !autoNext;
            }}
          />
          <SettingRow
            title="Test the player"
            sub="Plays a short sample video (H.264 / AAC) to check that video works on this device"
            value="Play"
            onPress={() => nav.push({ kind: 'Player', itemId: PLAYER_TEST_ID, startTicks: 0 })}
          />

          <SectionLabel text="Appearance" />
          <SettingRow
            ref={themeRowRef}
            title="Theme"
            sub="Change the colours of the whole app"
            value={ThemeStore.current.name.replace(' (default)', '')}
            onPress={() => setShowThemes(true)}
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
        <Text style={[NovaType.Section, { fontWeight: '400', color: P.textDim }]}>Your cinema, reimagined.</Text>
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
