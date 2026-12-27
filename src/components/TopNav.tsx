import React, { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import { Text } from './Text';
import { api } from '../data/jellyfin';
import { prefs } from '../data/prefs';
import { Screen, nav, useNav } from '../nav/navigator';
import { SyncPlayButton } from '../syncplay/SyncPlayUi';
import { dp, sp } from '../theme/scale';
import { Fixed, NovaType, accentDiag, alpha, usePalette, grad, W } from '../theme/theme';
import { FocusSurface } from './FocusSurface';
import { Icon, IconName } from './Icon';
import { clockText } from './Widgets';

const LOGO = require('../../assets/image/logo_stacked.png');

export function NovaWordmark({ size = 64 }: { size?: number }) {
  // Stacked PHOENIXA logo (phoenix above the name), transparent background
  return <Image source={LOGO} style={{ width: dp(size), height: dp(size) }} resizeMode="contain" />;
}

/**
 * The always-visible top bar, the same five places in the same spot on every page:
 * Home · Library · Search · Add (Torvia servers) · Profile. Logo on the left; the clock
 * (and on Home a Watch together button) on the right.
 */
export function TopNav({ selected, onFocusInside }: { selected: Screen; onFocusInside?: () => void }) {
  useNav();
  // Opened from the top bar: keep the highlight on the selected pill
  const [focusSelected] = useState(() => {
    const v = nav.focusNavOnEnter;
    nav.focusNavOnEnter = false;
    return v;
  });
  const P = usePalette();
  // Which pill has the remote's highlight (-1: none): the current page's glass steps aside meanwhile
  const [focusIndex, setFocusIndex] = useState(-1);
  const k = selected.kind;
  const inLibrary = k === 'Libraries' || k === 'Lib' || k === 'Favorites';
  const inProfile = k === 'Settings' || k === 'Profiles' || k === 'About' || k === 'Dashboard' || k === 'Seasons';
  const inAdd = k === 'Torvia' || k === 'TorviaTitle';
  const items: Array<{ text: string; icon: IconName | null; avatar?: boolean; sel: boolean; go: () => void }> = [
    { text: 'Home', icon: 'home', sel: k === 'Home', go: () => k !== 'Home' && nav.tab({ kind: 'Home' }) },
    { text: 'Library', icon: 'video_library', sel: inLibrary, go: () => k !== 'Libraries' && nav.tab({ kind: 'Libraries' }) },
    { text: 'Search', icon: 'search', sel: k === 'Search', go: () => k !== 'Search' && nav.tab({ kind: 'Search' }) },
  ];
  // Only on servers with the Torvia plugin
  if (nav.torvia) items.push({ text: 'Add', icon: 'add_circle_outline', sel: inAdd, go: () => k !== 'Torvia' && nav.tab({ kind: 'Torvia' }) });
  items.push({ text: 'Profile', icon: null, avatar: true, sel: inProfile, go: () => k !== 'Settings' && nav.tab({ kind: 'Settings' }) });

  return (
    <View
      style={{
        width: '100%',
        flexDirection: 'row',
        alignItems: 'center',
        paddingLeft: dp(44),
        paddingRight: dp(48),
        paddingTop: dp(18),
        paddingBottom: dp(8),
      }}
    >
      <View style={{ flex: 1, alignItems: 'flex-start' }}>
        <NovaWordmark />
      </View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          columnGap: dp(4),
          height: dp(52),
          paddingHorizontal: dp(5),
          borderRadius: dp(26),
          backgroundColor: alpha(P.surface, 0.36),
          borderWidth: dp(1),
          borderColor: Fixed.stroke,
        }}
      >
        {items.map((it, i) => (
          <NavPill
            key={it.text}
            text={it.text}
            icon={it.icon}
            avatar={!!it.avatar}
            selected={it.sel}
            showSelected={focusIndex < 0 || focusIndex === i}
            preferred={focusSelected && it.sel}
            onFocused={() => {
              setFocusIndex(i);
              onFocusInside?.();
            }}
            onBlurred={() => setFocusIndex(f => (f === i ? -1 : f))}
            onPress={it.go}
          />
        ))}
      </View>
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' }}>
        {/* Home: Watch together (SyncPlay) as its own round button, between the menu and the clock */}
        {k === 'Home' ? (
          <>
            <SyncPlayButton item={null} label={false} onFocused={onFocusInside} />
            <View style={{ width: dp(22) }} />
          </>
        ) : null}
        <Clock big />
      </View>
    </View>
  );
}

function Avatar({ size }: { size: number }) {
  const P = usePalette();
  const [imgOk, setImgOk] = useState(true);
  return (
    <View
      style={{
        width: dp(size), height: dp(size), borderRadius: dp(size / 2), overflow: 'hidden',
        experimental_backgroundImage: grad(accentDiag(P)), alignItems: 'center', justifyContent: 'center',
      }}
    >
      <Text style={[NovaType.Label, { color: P.onFocus }]}>{(prefs.userName ?? '?').slice(0, 1).toUpperCase()}</Text>
      {imgOk ? (
        <Image
          source={{ uri: api.userImage() }}
          onError={() => setImgOk(false)}
          style={{ position: 'absolute', width: dp(size), height: dp(size) }}
          resizeMode="cover"
        />
      ) : null}
    </View>
  );
}

function NavPill({ text, icon, avatar, selected, showSelected, preferred, onPress, onFocused, onBlurred }: {
  text: string; icon: IconName | null; avatar: boolean; selected: boolean; showSelected: boolean; preferred: boolean;
  onPress: () => void; onFocused?: () => void; onBlurred?: () => void;
}) {
  const P = usePalette();
  // Same as Android: the highlight is frosted glass (bright when the remote is on it); the current page
  // rests on a softer tinted glass, which steps aside while you move through the bar
  return (
    <FocusSurface onPress={onPress} radius={22} focusedScale={1.06} borderWidth={0} glow={false} decorate={false}
      style={{ height: dp(40) }} hasTVPreferredFocus={preferred} onFocused={onFocused} onBlurred={onBlurred}>
      {focused => {
        const tint = focused ? '#FFFFFF' : selected ? P.text : P.textDim;
        const glass = focused || (selected && showSelected);
        return (
          <View
            style={{
              height: dp(40),
              borderRadius: dp(22),
              overflow: 'hidden',
              paddingHorizontal: dp(16),
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              borderWidth: glass ? dp(1) : 0,
              borderTopColor: focused ? 'rgba(255,255,255,0.70)' : 'rgba(255,255,255,0.15)',
              borderLeftColor: focused ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.10)',
              borderRightColor: focused ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.10)',
              borderBottomColor: focused ? 'rgba(255,255,255,0.20)' : 'rgba(255,255,255,0.05)',
              experimental_backgroundImage: grad(
                focused
                  ? 'linear-gradient(to bottom, rgba(255,255,255,0.30) 0%, rgba(255,255,255,0.10) 100%)'
                  : glass
                    ? `linear-gradient(to bottom, ${alpha(P.accent, 0.22)} 0%, ${alpha(P.accent2, 0.18)} 100%)`
                    : undefined),
            }}
          >
            {avatar ? <Avatar size={26} /> : icon ? <Icon name={icon} size={20} color={tint} /> : null}
            <Text
              numberOfLines={1}
              style={[NovaType.Button, { color: tint, marginLeft: dp(8), lineHeight: dp(22), includeFontPadding: false, ...(focused || selected ? W[600] : W[400]) }]}
            >
              {text}
            </Text>
          </View>
        );
      }}
    </FocusSurface>
  );
}

export function Clock({ big = false }: { big?: boolean }) {
  const P = usePalette();
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(t);
  }, []);
  return (
    <Text numberOfLines={1} style={[NovaType.Label, { fontSize: sp(big ? 17 : 13), ...W[500], letterSpacing: sp(0.5), color: P.textDim }]}>
      {clockText(now)}
    </Text>
  );
}
