import React, { ReactNode, useEffect, useRef } from 'react';
import { Animated, Easing, FlatList, StyleProp, View, ViewStyle } from 'react-native';
import { Text } from './Text';
import {
  Item, episodeLabel, isEpisode, isSeries, progress as itemProgress, qualityBadges, audioLanguages, runtimeMinutes, episodeLine, shownSeriesId, itemFileTags, MediaSourceInfo,
} from '../data/models';
import { api } from '../data/jellyfin';
import { dp, sp } from '../theme/scale';
import { Fixed, NovaType, accentDiag, accentH, alpha, usePalette, grad, W } from '../theme/theme';
import { UiScale } from '../theme/uiScale';
import { FocusSurface } from './FocusSurface';
import { Icon, IconName } from './Icon';
import { NetImage } from './NetImage';

export const formatRuntime = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${min}m`);

export function formatTime(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const p2 = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${p2(m)}:${p2(sec)}` : `${m}:${p2(sec)}`;
}

/** "h:mm AM", or 24 hours where that is usual for the language */
export { clockText } from '../i18n';

// ---------- Buttons & chips ----------

export function NovaButton({ text, icon, primary = false, compact = false, style, hasTVPreferredFocus, onFocused, nextFocusLeft, nextFocusRight, onPress, ref }: {
  text: string;
  icon?: IconName;
  primary?: boolean;
  /** Smaller (inside cards and lists) */
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
  hasTVPreferredFocus?: boolean;
  onFocused?: () => void;
  nextFocusLeft?: number;
  nextFocusRight?: number;
  onPress: () => void;
} & { ref?: React.Ref<any> }) {
  const P = usePalette();
  return (
    <FocusSurface
      ref={ref}
      onPress={onPress}
      style={[{ height: dp(compact ? 40 : 48) }, style]}
      radius={compact ? 20 : 24}
      focusedScale={1.06}
      borderWidth={0}
      hasTVPreferredFocus={hasTVPreferredFocus}
      onFocused={onFocused}
      nextFocusLeft={nextFocusLeft}
      nextFocusRight={nextFocusRight}
    >
      {focused => {
        const fg = focused ? P.onFocus : P.text;
        return (
          <View
            style={{
              height: dp(compact ? 40 : 48),
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: text ? dp(compact ? 16 : 22) : dp(compact ? 10 : 12),
              borderRadius: dp(compact ? 20 : 24),
              borderWidth: dp(1),
              borderColor: focused ? 'transparent' : Fixed.stroke,
              backgroundColor: focused ? P.focus : undefined,
              experimental_backgroundImage: grad(focused
                ? undefined
                : primary
                  ? 'linear-gradient(to right, #FFFFFF40 0%, #FFFFFF26 100%)'
                  : 'linear-gradient(to right, #FFFFFF24 0%, #FFFFFF14 100%)'),
            }}
          >
            {icon ? <Icon name={icon} size={compact ? 18 : 22} color={fg} /> : null}
            {icon && text ? <View style={{ width: dp(compact ? 8 : 10) }} /> : null}
            {text ? <Text numberOfLines={1} style={[NovaType.Button, compact ? { fontSize: sp(14) } : null, { color: fg }]}>{text}</Text> : null}
          </View>
        );
      }}
    </FocusSurface>
  );
}

export function GlassChip({ text, accent, style }: { text: string; accent?: string; style?: StyleProp<ViewStyle> }) {
  const P = usePalette();
  return (
    <View
      style={[
        {
          borderRadius: dp(8),
          backgroundColor: accent ? alpha(accent, 0.16) : Fixed.white12,
          borderWidth: dp(1),
          borderColor: accent ? alpha(accent, 0.45) : Fixed.stroke,
          paddingHorizontal: dp(10),
          paddingVertical: dp(4),
        },
        style,
      ]}
    >
      <Text numberOfLines={1} style={[NovaType.Label, { color: accent ?? P.text }]}>{text}</Text>
    </View>
  );
}

/** Title page: picture and sound quality, then the spoken languages (4K · HDR10 · Atmos · 5.1 · Malayalam · Tamil) */
export function QualityChips({ item, source }: { item: Item; source?: MediaSourceInfo | null }) {
  const P = usePalette();
  // Until a title has been played, the server often knows nothing about its file (TorBox / Torvia):
  // then the file's name says it. Once played, the server has looked inside: what it found counts (Android 2.5.9).
  const named = itemFileTags(item, source);
  const known = (source?.streams.length ? source.streams : item.streams).some(s => s.type === 'Video' && (s.height ?? 0) > 0);
  const quality = known ? qualityBadges(item) : [...named.quality, ...qualityBadges(item).filter(b => b.endsWith('versions'))];
  const own = audioLanguages(item);
  const langs = known ? (own.length ? own : named.languages) : named.languages.length ? named.languages : own;
  if (!quality.length && !langs.length) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: dp(6), rowGap: dp(6) }}>
      {quality.map(b => <GlassChip key={'q' + b} text={b} accent={P.accent} />)}
      {langs.slice(0, 6).map(l => (
        <View key={'l' + l} style={{ borderRadius: dp(8), borderWidth: dp(1), borderColor: '#FFFFFF38', paddingHorizontal: dp(9), paddingVertical: dp(5) }}>
          <Text numberOfLines={1} style={[NovaType.Label, { fontSize: sp(12), color: P.text }]}>{l}</Text>
        </View>
      ))}
    </View>
  );
}

export function MetaRow({ item, showEpisode = true, showQuality = true, style }: {
  item: Item; showEpisode?: boolean; showQuality?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const P = usePalette();
  const parts: ReactNode[] = [];
  if (item.communityRating !== null) {
    parts.push(
      <View key="r" style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Icon name="star" size={16} color={Fixed.gold} />
        <View style={{ width: dp(4) }} />
        <Text style={[NovaType.Label, { color: P.text }]}>{item.communityRating.toFixed(1)}</Text>
      </View>,
    );
  }
  if (item.criticRating !== null) parts.push(<Text key="c" style={[NovaType.Label, { color: P.text }]}>🍅 {item.criticRating}%</Text>);
  if (item.year !== null) parts.push(<Text key="y" style={[NovaType.Label, { color: P.textDim }]}>{item.year}</Text>);
  const ep = showEpisode ? episodeLabel(item) : null;
  if (ep) parts.push(<Text key="e" style={[NovaType.Label, { color: P.accent }]}>{ep}</Text>);
  if (isSeries(item) && item.childCount !== null) {
    parts.push(
      <Text key="s" style={[NovaType.Label, { color: P.textDim }]}>
        {item.childCount} Season{item.childCount === 1 ? '' : 's'}
      </Text>,
    );
  } else if (runtimeMinutes(item) > 0) {
    parts.push(<Text key="t" style={[NovaType.Label, { color: P.textDim }]}>{formatRuntime(runtimeMinutes(item))}</Text>);
  }
  if (item.officialRating) parts.push(<GlassChip key="o" text={item.officialRating} />);
  if (showQuality) qualityBadges(item).forEach(b => parts.push(<GlassChip key={'q' + b} text={b} accent={P.accent} />));
  return (
    <View style={[{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: dp(12), rowGap: dp(8) }, style]}>
      {parts}
    </View>
  );
}

/** The coloured part of a progress line (put it in a row with the line's own height). Shares of the row, because
 * Vega doesn't draw it when its width is given in percent. */
export function BarFill({ part, radius = 0 }: { part: number; radius?: number }) {
  const P = usePalette();
  const f = Math.max(0, Math.min(1, part || 0));
  return (
    <>
      {f > 0 ? <View style={{ flex: f, alignSelf: 'stretch', borderRadius: radius, backgroundColor: P.accent, experimental_backgroundImage: grad(accentH(P)) }} /> : null}
      {f < 1 ? <View style={{ flex: 1 - f }} /> : null}
    </>
  );
}

export function ProgressBar({ progress, height = 4, style }: { progress: number; height?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ flexDirection: 'row', height: dp(height), borderRadius: dp(height), backgroundColor: Fixed.white25, overflow: 'hidden' }, style]}>
      <BarFill part={progress} radius={dp(height)} />
    </View>
  );
}

export function ShimmerBox({ style }: { style?: StyleProp<ViewStyle> }) {
  const P = usePalette();
  const a = useRef(new Animated.Value(0.35)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(a, { toValue: 0.7, duration: 900, easing: Easing.linear, useNativeDriver: true }),
        Animated.timing(a, { toValue: 0.35, duration: 900, easing: Easing.linear, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [a]);
  return <Animated.View style={[{ backgroundColor: P.surfaceHi, opacity: a }, style]} />;
}

const fill = { position: 'absolute' as const, left: 0, top: 0, right: 0, bottom: 0 };

export function PosterCard({ item, onPress, width = UiScale.posterWidth, showTitle = false, asSeries = false, hasTVPreferredFocus, onFocused, nextFocusUp, nextFocusRight, ref }: {
  item: Item;
  /** An episode or season is shown as its series (poster and name, the episode on the second line; Android 2.5.6) */
  asSeries?: boolean;
  onPress: () => void;
  width?: number;
  showTitle?: boolean;
  hasTVPreferredFocus?: boolean;
  onFocused?: () => void;
  nextFocusUp?: number;
  /** Grids: right at the end of a row goes on to the next row */
  nextFocusRight?: number;
} & { ref?: React.Ref<any> }) {
  const P = usePalette();
  const series = asSeries ? shownSeriesId(item) : null;
  const name = series ? item.seriesName ?? item.name : item.name;
  const poster = (series && item.seriesPrimaryTag ? api.image(series, 'Primary', item.seriesPrimaryTag, 360) : null) ?? api.poster(item, 360);
  const prog = itemProgress(item);
  return (
    <View style={{ width: dp(width) }}>
      <FocusSurface
        ref={ref}
        onPress={onPress}
        style={{ width: dp(width), height: dp(width * 1.5) }}
        hasTVPreferredFocus={hasTVPreferredFocus}
        onFocused={onFocused}
        nextFocusUp={nextFocusUp}
        nextFocusRight={nextFocusRight}
      >
        {() => (
          <View style={{ flexGrow: 1 }}>
            <ShimmerBox style={fill} />
            <NetImage uri={poster} style={fill} />
            {!poster ? (
              <View style={[fill, { alignItems: 'center', justifyContent: 'center', padding: dp(12) }]}>
                <Text raw style={[NovaType.Section, { color: P.text, textAlign: 'center' }]}>{name}</Text>
              </View>
            ) : null}
            {item.played ? (
              <View style={{ position: 'absolute', top: dp(8), right: dp(8), borderRadius: dp(11), backgroundColor: alpha(P.bg, 0.6) }}>
                <Icon name="check_circle" size={22} color={P.accent} />
              </View>
            ) : (item.unplayedCount ?? 0) > 0 ? (
              <View
                style={{
                  position: 'absolute', top: dp(8), right: dp(8), borderRadius: dp(10),
                  experimental_backgroundImage: grad(accentDiag(P)), paddingHorizontal: dp(8), paddingVertical: dp(2),
                }}
              >
                <Text style={[NovaType.Label, { color: P.onFocus, ...W[700] }]}>{item.unplayedCount}</Text>
              </View>
            ) : null}
            {prog > 0 && !item.played ? (
              <ProgressBar progress={prog} style={{ position: 'absolute', left: dp(8), right: dp(8), bottom: dp(8) }} />
            ) : null}
          </View>
        )}
      </FocusSurface>
      {showTitle ? (
        <>
          <View style={{ height: dp(8) }} />
          <Text raw numberOfLines={1} style={[NovaType.Label, { color: P.text }]}>{name}</Text>
          <Text numberOfLines={1} style={[NovaType.Label, { fontSize: sp(12), color: P.textFaint }]}>
            {series ? episodeLine(item) : item.year !== null ? String(item.year) : ''}
          </Text>
        </>
      ) : null}
    </View>
  );
}

export function LandscapeCard({ item, onPress, width = UiScale.landscapeWidth, subtitle, hasTVPreferredFocus, onFocused, nextFocusUp, ref }: {
  item: Item;
  onPress: () => void;
  width?: number;
  subtitle?: string | null;
  hasTVPreferredFocus?: boolean;
  onFocused?: () => void;
  nextFocusUp?: number;
} & { ref?: React.Ref<any> }) {
  const P = usePalette();
  const prog = itemProgress(item);
  const sub =
    subtitle ?? (isEpisode(item) ? [episodeLabel(item), item.name].filter(Boolean).join(' · ') : item.year !== null ? String(item.year) : null);
  return (
    <FocusSurface
      ref={ref}
      onPress={onPress}
      style={{ width: dp(width), height: dp((width * 9) / 16) }}
      hasTVPreferredFocus={hasTVPreferredFocus}
      onFocused={onFocused}
      nextFocusUp={nextFocusUp}
    >
      {() => (
        <View style={{ flexGrow: 1 }}>
          <ShimmerBox style={fill} />
          <NetImage uri={api.landscape(item, 640)} style={fill} />
          <View style={[fill, { experimental_backgroundImage: grad(`linear-gradient(to bottom, transparent 35%, ${alpha(P.bgDeep, 0.9)} 100%)`) }]} />
          <View style={{ position: 'absolute', left: dp(12), right: dp(12), bottom: dp(12) }}>
            <Text numberOfLines={1} style={[NovaType.Label, { fontSize: sp(15), ...W[600], color: P.text }]}>
              {isEpisode(item) ? item.seriesName ?? item.name : item.name}
            </Text>
            {sub ? <Text numberOfLines={1} style={[NovaType.Label, { fontSize: sp(12), color: P.textDim }]}>{sub}</Text> : null}
            {prog > 0 && !item.played ? (
              <>
                <View style={{ height: dp(8) }} />
                <ProgressBar progress={prog} height={3} />
              </>
            ) : null}
          </View>
        </View>
      )}
    </FocusSurface>
  );
}

export function SectionTitle({ text, style }: { text: string; style?: StyleProp<ViewStyle> }) {
  const P = usePalette();
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center' }, style]}>
      <View style={{ width: dp(4), height: dp(18), borderRadius: dp(2), experimental_backgroundImage: grad(accentDiag(P)) }} />
      <View style={{ width: dp(10) }} />
      <Text style={[NovaType.Section, { color: P.text }]}>{text}</Text>
    </View>
  );
}

export function CenterMessage({ title, subtitle, action }: { title: string; subtitle?: string | null; action?: ReactNode }) {
  const P = usePalette();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={[NovaType.Title, { color: P.text }]}>{title}</Text>
      {subtitle ? (
        <>
          <View style={{ height: dp(8) }} />
          <Text style={[NovaType.Body, { color: P.textDim, textAlign: 'center' }]}>{subtitle}</Text>
        </>
      ) : null}
      {action ? (
        <>
          <View style={{ height: dp(24) }} />
          {action}
        </>
      ) : null}
    </View>
  );
}

/** Spinning two-colour ring */
export function NovaLoader({ size = 56, style }: { size?: number; style?: StyleProp<ViewStyle> }) {
  const P = usePalette();
  const rot = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(rot, { toValue: 1, duration: 1400, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [rot]);
  const spin = rot.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return (
    <View style={[{ flex: 1, alignItems: 'center', justifyContent: 'center' }, style]}>
      <Animated.View
        style={{
          width: dp(size),
          height: dp(size),
          borderRadius: dp(size / 2),
          borderWidth: dp(5),
          borderTopColor: P.accent,
          borderRightColor: P.accent2,
          borderBottomColor: alpha(P.accent2, 0.35),
          borderLeftColor: 'transparent',
          transform: [{ rotate: spin }],
        }}
      />
    </View>
  );
}

export function PersonCard({ person, onPress }: { person: import('../data/models').Person; onPress: () => void }) {
  const P = usePalette();
  return (
    <View style={{ width: dp(120), alignItems: 'center' }}>
      <FocusSurface onPress={onPress} style={{ width: dp(96), height: dp(96) }} radius={48} focusedScale={1.1}>
        {() => (
          <View style={{ flexGrow: 1, backgroundColor: P.surfaceHi, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={[NovaType.Title, { color: P.textDim }]}>{person.name.slice(0, 1)}</Text>
            <NetImage uri={api.personImage(person)} style={fill} />
          </View>
        )}
      </FocusSurface>
      <View style={{ height: dp(10) }} />
      <Text raw numberOfLines={1} style={[NovaType.Label, { color: P.text, textAlign: 'center' }]}>{person.name}</Text>
      <Text numberOfLines={1} style={[NovaType.Label, { fontSize: sp(11), color: P.textFaint, textAlign: 'center' }]}>
        {person.role || person.type}
      </Text>
    </View>
  );
}

/** A horizontal row of cards with a section title (LazyRow + EdgeScroll on Android) */
export function CardRow<T>({ title, data, keyOf, gap = 18, render, style }: {
  title: string;
  data: T[];
  keyOf: (t: T) => string;
  gap?: number;
  render: (t: T, i: number) => ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={style}>
      <SectionTitle text={title} style={{ marginLeft: dp(56) }} />
      <FlatList
        horizontal
        data={data}
        keyExtractor={keyOf}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: dp(56), paddingVertical: dp(20) }}
        ItemSeparatorComponent={() => <View style={{ width: dp(gap) }} />}
        renderItem={({ item, index }: { item: T; index: number }) => <>{render(item, index)}</>}
      />
    </View>
  );
}

// ---------- Placeholder cards while a page loads ----------

/** Grey poster placeholders in a grid (library, favorites, search) */
export function SkeletonGrid({ padStart = 56, padTop = 18 }: { padStart?: number; padTop?: number }) {
  const w = UiScale.posterWidth;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingLeft: dp(padStart), paddingRight: dp(padStart), paddingTop: dp(padTop), columnGap: dp(20), rowGap: dp(22) }}>
      {Array.from({ length: 16 }).map((_, i) => (
        <View key={i} style={{ width: dp(w) }}>
          <ShimmerBox style={{ width: dp(w), aspectRatio: 2 / 3, borderRadius: dp(14) }} />
          <ShimmerBox style={{ width: dp(w * 0.7), height: dp(12), borderRadius: dp(6), marginTop: dp(10) }} />
        </View>
      ))}
    </View>
  );
}

/** Grey banner and rows placeholders (Home) */
export function SkeletonHome({ padStart = 56 }: { padStart?: number }) {
  const lw = UiScale.landscapeWidth;
  const pw = UiScale.posterWidth;
  return (
    <View style={{ paddingLeft: dp(padStart), paddingTop: dp(24) }}>
      <ShimmerBox style={{ width: dp(360), height: dp(56), borderRadius: dp(12) }} />
      <ShimmerBox style={{ width: dp(520), height: dp(14), borderRadius: dp(7), marginTop: dp(16) }} />
      <ShimmerBox style={{ width: dp(460), height: dp(14), borderRadius: dp(7), marginTop: dp(8) }} />
      <View style={{ flexDirection: 'row', columnGap: dp(14), marginTop: dp(22) }}>
        <ShimmerBox style={{ width: dp(130), height: dp(48), borderRadius: dp(24) }} />
        <ShimmerBox style={{ width: dp(150), height: dp(48), borderRadius: dp(24) }} />
      </View>
      {[true, false].map((landscape, r) => (
        <View key={r} style={{ marginTop: dp(30) }}>
          <ShimmerBox style={{ width: dp(200), height: dp(18), borderRadius: dp(9) }} />
          <View style={{ flexDirection: 'row', columnGap: dp(18), marginTop: dp(14), overflow: 'hidden' }}>
            {Array.from({ length: 8 }).map((_, i) => (
              <ShimmerBox
                key={i}
                style={{ width: dp(landscape ? lw : pw), aspectRatio: landscape ? 16 / 9 : 2 / 3, borderRadius: dp(14) }}
              />
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}
