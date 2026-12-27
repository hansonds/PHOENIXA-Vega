import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, ScrollView, View } from 'react-native';
import { Text } from '../components/Text';
import { WatchPosition } from '../data/watchPosition';
import { RemoteSubs } from '../data/remoteSubs';
import { tooHeavy } from '../player/deviceProfile';
import { api } from '../data/jellyfin';
import { Lang } from '../data/lang';
import {
  Item, PlaySelection, episodeLabel, isCollection, isEpisode, isSeries, progress, runtimeMinutes,
  sourceAudio, sourceDetail, sourceLabel, sourceSubs,
} from '../data/models';
import { nav } from '../nav/navigator';
import { play } from '../player/launcher';
import { effectiveAudio } from '../player/deviceProfile';
import { BackdropLayer } from '../components/Backdrop';
import { FocusSurface } from '../components/FocusSurface';
import { OptionSheet } from '../components/OptionSheet';
import { TvReadMoreText, useTvReadMore } from '../components/TvReadMore';
import { requestFocus } from '../components/focus';
import { TitleOrLogo } from '../components/TitleOrLogo';
import { SubtitleSearch } from '../components/SubtitleSearch';
import { SyncPlayButton } from '../syncplay/SyncPlayUi';
import { useSyncPlay } from '../syncplay/syncplay';
import {
  CardRow, CenterMessage, GlassChip, LandscapeCard, MetaRow, QualityChips, NovaButton, NovaLoader, PersonCard, PosterCard,
  ProgressBar, SectionTitle, clockText, formatRuntime,
} from '../components/Widgets';
import { SCREEN_H, dp, sp } from '../theme/scale';
import { NovaType, alpha, usePalette, Fixed, grad } from '../theme/theme';
import { SIDE, UiScale, useCardSize } from '../theme/uiScale';

type Sheet = 'version' | 'audio' | 'subs' | 'subsearch' | null;

export function DetailScreen({ itemId, active }: { itemId: string; active: boolean }) {
  const P = usePalette();
  useCardSize();
  const [item, setItem] = useState<Item | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seasons, setSeasons] = useState<Item[]>([]);
  const [selectedSeason, setSelectedSeason] = useState<Item | null>(null);
  const [episodes, setEpisodes] = useState<Item[]>([]);
  const [similar, setSimilar] = useState<Item[]>([]);
  const [children, setChildren] = useState<Item[]>([]);
  const [extras, setExtras] = useState<Item[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  useSyncPlay();
  const [nextUp, setNextUp] = useState<Item | null>(null);
  // Version / audio / subtitle choices for movies & episodes
  const [srcIdx, setSrcIdx] = useState(0);
  const loadedOnce = useRef(false);
  const [audioSel, setAudioSel] = useState<number | null>(null);
  const [subSel, setSubSel] = useState<number | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const lastSheet = useRef<Sheet>(null);
  const chipRefs = { version: useRef<any>(null), audio: useRef<any>(null), subs: useRef<any>(null) };
  const playRef = useRef<any>(null);
  const scrollRef = useRef<ScrollView>(null);
  const selectedSeasonRef = useRef<Item | null>(null);
  selectedSeasonRef.current = selectedSeason;

  const load = useCallback(async () => {
    try {
      const it = await api.item(itemId);
      // Several versions: start on one this TV can play (first time only; Android 2.7.2)
      if (!loadedOnce.current && it.mediaSources.length > 1) {
        const heavy = (m: (typeof it.mediaSources)[number]) => {
          const v = m.streams.find(s => s.type === 'Video');
          return !!v && tooHeavy(v.codec, v.width, v.height);
        };
        setSrcIdx(Math.max(0, it.mediaSources.findIndex(m => !heavy(m))));
      }
      loadedOnce.current = true;
      setItem(it);
      const simP = api.similar(itemId).catch(() => [] as Item[]);
      const extP = isCollection(it) ? Promise.resolve([] as Item[]) : api.extras(itemId).catch(() => [] as Item[]);
      if (isSeries(it)) {
        const s = await api.seasons(it.id).catch(() => [] as Item[]);
        setSeasons(s);
        const nu = await api.nextUpForSeries(it.id).catch(() => null);
        setNextUp(nu);
        if (!selectedSeasonRef.current) {
          setSelectedSeason(s.find(se => se.id === nu?.seasonId) ?? s.find(se => (se.unplayedCount ?? 0) > 0) ?? s[0] ?? null);
        } else {
          // Coming back after watching: the open season's episodes get their new watched ticks and progress
          const open = selectedSeasonRef.current;
          api.episodes(it.id, open.id)
            .then(e => {
              if (selectedSeasonRef.current?.id === open.id) setEpisodes(e);
            })
            .catch(() => {});
        }
      }
      if (isCollection(it)) setChildren(await api.children(it.id).catch(() => [] as Item[]));
      setSimilar(isCollection(it) ? [] : await simP);
      setExtras(await extP);
    } catch (e: any) {
      setError(e?.message ?? "Couldn't load");
    }
  }, [itemId]);
  // The server has just got a newer position: show it on the Resume button (Android 2.5.1)
  useEffect(() => WatchPosition.subscribe(() => load()), [load]);

  useEffect(() => {
    load();
  }, [load]);

  // Refresh progress after returning from the player
  // The top part can be taller than the screen (logo, chips, story card): the buttons and the
  // Version / Audio / Subtitles chips are always scrolled fully into view when they get the highlight
  const viewH = useRef(SCREEN_H);
  const headTall = useRef(0);
  const showButtons = () => scrollRef.current?.scrollTo({ y: Math.max(0, headTall.current - viewH.current), animated: true });
  const storyRef = useRef<any>(null);
  // The story opened in place: the page scrolls just enough to show all of the opened card
  const storyOpen = useRef(false);
  const headInnerY = useRef(0);
  const wasActive = useRef(active);
  useEffect(() => {
    let again: ReturnType<typeof setTimeout> | null = null;
    if (active && !wasActive.current && item) {
      load();
      // (again a moment later: the player tells the server its last position while closing)
      again = setTimeout(load, 2500);
      requestFocus(playRef, 120);
    }
    wasActive.current = active;
    return () => {
      if (again) clearTimeout(again);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  useEffect(() => {
    if (!selectedSeason || !item) return;
    api.episodes(item.id, selectedSeason.id).then(setEpisodes).catch(() => setEpisodes([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSeason?.id]);

  // After a picker closes, put the highlight back on its chip
  useEffect(() => {
    if (sheet === null && lastSheet.current && lastSheet.current !== 'subsearch') requestFocus(chipRefs[lastSheet.current], 60);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet]);

  if (!item) {
    return error ? <CenterMessage title="Something went wrong" subtitle={error} /> : <NovaLoader />;
  }
  const it = item;
  const headerH = SCREEN_H - dp(96);
  const src = it.mediaSources[srcIdx];
  const isMovieLike = !isSeries(it) && !!src;

  const wantedAudio = src ? audioSel ?? Lang.pickAudio(src.streams, src.defaultAudioIndex, it.seriesId) : null;
  const aIdx = src ? effectiveAudio(src.streams, wantedAudio, Lang.same) : null;
  const sIdx = src ? subSel ?? Lang.pickSubtitle(src.streams, src.defaultSubtitleIndex, it.seriesId) : -1;

  const onPlay = (fromStart: boolean) => {
    const sel: PlaySelection | null = isMovieLike ? { mediaSourceId: src!.id, audioIndex: aIdx, subtitleIndex: sIdx } : null;
    const target = isCollection(it) ? children.find(c => !c.played) ?? children[0] : nextUp ?? it;
    if (target) play(target, fromStart, isCollection(it) ? null : sel);
  };

  const credits: string[] = [];
  const directors = it.people.filter(p => p.type === 'Director').slice(0, 2).map(p => p.name);
  if (directors.length) credits.push(`Directed by ${directors.join(', ')}`);
  if (it.studios[0]) credits.push(it.studios[0]);
  if (runtimeMinutes(it) > 0 && !isSeries(it)) {
    const remainingMs = (it.runTimeTicks - it.playbackPositionTicks) / 10000;
    credits.push(`Ends at ${clockText(new Date(Date.now() + remainingMs))}`);
  }

  // (The same person in the same role can be listed twice)
  const cast = it.people.filter((p, i, all) => (p.type === 'Actor' || p.type === 'GuestStar') && all.findIndex(q => q.id === p.id && q.role === p.role) === i);
  const prog = progress(it);
  const epW = Math.trunc(UiScale.landscapeWidth * 1.15);

  const audioStream = src?.streams.find(a => a.index === aIdx) ?? (src ? sourceAudio(src)[0] : undefined);
  const subStream = src?.streams.find(x => x.index === sIdx && x.type === 'Subtitle');
  const audioText = audioStream
    ? (() => {
        const [m, d] = Lang.label(audioStream);
        return d ? `${m} · ${d.split(' · Default')[0]}` : m;
      })()
    : 'Default';

  return (
    <View style={{ flex: 1 }}>
      <BackdropLayer uri={api.backdrop(it) ?? api.landscape(it, 1280)} kenBurns dim={0} />
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: dp(80) }}
        showsVerticalScrollIndicator={false}
        onLayout={e => (viewH.current = e.nativeEvent.layout.height)}
      >
        <View style={{ minHeight: headerH, justifyContent: 'flex-end' }} onLayout={e => (headTall.current = e.nativeEvent.layout.height)}>
          <View
            style={{ paddingHorizontal: dp(SIDE), paddingBottom: dp(24), maxWidth: dp(720 + SIDE) }}
            onLayout={e => (headInnerY.current = e.nativeEvent.layout.y)}
          >
            {isEpisode(it) && it.seriesName ? (
              <>
                <Text raw style={[NovaType.Caption, { color: P.accent }]}>{it.seriesName.toUpperCase()}</Text>
                <View style={{ height: dp(10) }} />
              </>
            ) : null}
            <TitleOrLogo item={it} maxLogoH={110} maxLogoW={420} big />
            {isEpisode(it) ? (
              <>
                <View style={{ height: dp(8) }} />
                <Text style={[NovaType.Section, { color: P.text }]}>{[episodeLabel(it), it.name].filter(Boolean).join('  ·  ')}</Text>
              </>
            ) : null}
            <View style={{ height: dp(16) }} />
            <MetaRow item={it} showEpisode={false} showQuality={false} />
            <View style={{ height: dp(10) }} />
            <QualityChips item={it} source={it.mediaSources[srcIdx]} />
            {it.genres.length ? (
              <View style={{ flexDirection: 'row', columnGap: dp(8), marginTop: dp(12) }}>
                {it.genres.slice(0, 5).map(g => <GlassChip key={g} text={g} />)}
              </View>
            ) : null}
            {/* TV: tagline, story and credits on a dark glass card (readable on any picture);
                a long story makes the card selectable and OK opens it all */}
            <View style={{ height: dp(16) }} />
            <View
              onLayout={e => {
                const { y, height } = e.nativeEvent.layout;
                // after the header has settled too (it grows upwards first, then down)
                setTimeout(() => {
                  if (!storyOpen.current) return;
                  const over = headInnerY.current + y + height + dp(20) - viewH.current;
                  if (over > 0) scrollRef.current?.scrollTo({ y: over, animated: true });
                }, 0);
              }}
            >
              <StoryCard item={it} credits={credits} storyRef={storyRef}
                onFocused={() => scrollRef.current?.scrollTo({ y: 0, animated: true })}
                onOpenChange={o => {
                  storyOpen.current = o;
                  if (!o) scrollRef.current?.scrollTo({ y: 0, animated: true });
                }} />
            </View>

            <View style={{ height: dp(24) }} />
            <ActionRow
              item={it}
              nextUp={nextUp}
              playRef={playRef}
              onFocusRow={showButtons}
              onPlay={onPlay}
              onChanged={setItem}
              onRefresh={load}
              // Watched pressed on a series: show it on the episodes at once, then reload from the server
              onPlayedSet={v => {
                if (isSeries(it)) setEpisodes(eps => eps.map(e => ({ ...e, played: v, playbackPositionTicks: 0, playedPercentage: null })));
              }}
            />

            {isMovieLike && src ? (
              <View style={{ flexDirection: 'row', columnGap: dp(12), marginTop: dp(16) }}>
                {it.mediaSources.length > 1 ? (
                  <SelectorChip ref={chipRefs.version} onFocused={showButtons} caption="VERSION" value={sourceLabel(src)} onPress={() => openSheet('version')} />
                ) : null}
                {sourceAudio(src).length ? (
                  <SelectorChip ref={chipRefs.audio} onFocused={showButtons} caption="AUDIO" value={audioText} onPress={() => openSheet('audio')} />
                ) : null}
                <SelectorChip
                  ref={chipRefs.subs} onFocused={showButtons}
                  caption="SUBTITLES"
                  value={subStream ? Lang.label(subStream)[0] : 'Off'}
                  onPress={() => openSheet('subs')}
                />
              </View>
            ) : null}

            {prog > 0 && !it.played && !isSeries(it) ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: dp(14) }}>
                <ProgressBar progress={prog} style={{ width: dp(240) }} />
                <View style={{ width: dp(12) }} />
                <Text style={[NovaType.Label, { color: P.textDim }]}>
                  {formatRuntime(Math.floor((it.runTimeTicks - it.playbackPositionTicks) / 600000000))} left
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        {isCollection(it) && children.length ? (
          <CardRow
            title={`In this collection · ${children.length}`}
            data={children}
            keyOf={c => c.id}
            style={{ paddingTop: dp(8) }}
            render={c => (
              <PosterCard item={c} onPress={() => nav.push({ kind: 'Detail', itemId: c.id })} width={UiScale.posterWidth} showTitle />
            )}
          />
        ) : null}

        {isSeries(it) && seasons.length ? (
          <View>
            <SectionTitle text="Episodes" style={{ marginLeft: dp(SIDE), marginTop: dp(8) }} />
            <FlatList
              horizontal
              data={seasons}
              keyExtractor={s => s.id}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: dp(SIDE), paddingVertical: dp(12) }}
              ItemSeparatorComponent={() => <View style={{ width: dp(10) }} />}
              renderItem={({ item: s }) => (
                <SeasonTab name={s.name} selected={s.id === selectedSeason?.id} onSelect={() => setSelectedSeason(s)} />
              )}
            />
            <FlatList
              horizontal
              data={episodes}
              keyExtractor={e => e.id}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: dp(SIDE), paddingVertical: dp(18) }}
              ItemSeparatorComponent={() => <View style={{ width: dp(20) }} />}
              renderItem={({ item: e }) => (
                <View style={{ width: dp(epW) }}>
                  <LandscapeCard
                    item={e}
                    width={epW}
                    subtitle={[e.indexNumber !== null ? `Episode ${e.indexNumber}` : null, runtimeMinutes(e) > 0 ? formatRuntime(runtimeMinutes(e)) : null]
                      .filter(Boolean)
                      .join(' · ')}
                    onPress={() => play(e)}
                  />
                  <View style={{ height: dp(10) }} />
                  <Text raw numberOfLines={1} style={[NovaType.Label, { color: P.text }]}>{e.name}</Text>
                  <Text raw numberOfLines={2} style={[NovaType.Label, { fontSize: sp(12), color: P.textFaint }]}>{e.overview}</Text>
                </View>
              )}
            />
          </View>
        ) : null}

        {extras.length ? (
          <CardRow
            title={`Extras · ${extras.length}`}
            data={extras}
            keyOf={e => e.id}
            style={{ paddingTop: dp(12) }}
            render={e => (
              <View style={{ width: dp(UiScale.landscapeWidth) }}>
                <LandscapeCard item={e} onPress={() => nav.push({ kind: 'Player', itemId: e.id, startTicks: 0 })} />
                <View style={{ height: dp(8) }} />
                <Text raw numberOfLines={1} style={[NovaType.Label, { fontSize: sp(14), color: P.text }]}>{e.name}</Text>
                <Text numberOfLines={1} style={[NovaType.Label, { fontSize: sp(12), color: P.textFaint }]}>
                  {extraLabel(e.extraType) + (e.runTimeTicks > 0 ? ' · ' + formatRuntime(Math.max(1, runtimeMinutes(e))) : '')}
                </Text>
              </View>
            )}
          />
        ) : null}

        {cast.length ? (
          <CardRow
            title="Cast & Crew"
            data={cast.slice(0, 30)}
            keyOf={p => p.id + p.role}
            gap={16}
            style={{ paddingTop: dp(12) }}
            render={p => <PersonCard person={p} onPress={() => nav.push({ kind: 'Person', id: p.id, name: p.name })} />}
          />
        ) : null}

        {similar.length ? (
          <CardRow
            title="More Like This"
            data={similar}
            keyOf={s => s.id}
            style={{ paddingTop: dp(12) }}
            render={s => <PosterCard item={s} onPress={() => nav.push({ kind: 'Detail', itemId: s.id })} width={UiScale.posterWidth} showTitle />}
          />
        ) : null}
      </ScrollView>

      {sheet && src && active ? renderSheet() : null}

      {notice ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: dp(40), left: 0, right: 0, alignItems: 'center' }}>
          <Text style={[NovaType.Button, { color: '#FFFFFF', backgroundColor: alpha(P.bgDeep, 0.8), borderRadius: dp(20), paddingHorizontal: dp(18), paddingVertical: dp(8) }]}>
            {notice}
          </Text>
        </View>
      ) : null}
    </View>
  );

  function openSheet(k: Exclude<Sheet, null>) {
    lastSheet.current = k;
    setSheet(k);
  }

  function renderSheet() {
    if (!src) return null;
    if (sheet === 'version') {
      return (
        <OptionSheet
          title="Version"
          options={it.mediaSources.map((m, i) => ({ label: sourceLabel(m), detail: sourceDetail(m), selected: i === srcIdx }))}
          onSelect={i => {
            setSrcIdx(i);
            setAudioSel(null);
            setSubSel(null);
            setSheet(null);
          }}
          onDismiss={() => setSheet(null)}
        />
      );
    }
    if (sheet === 'audio') {
      const list = sourceAudio(src);
      return (
        <OptionSheet
          title="Audio"
          options={list.map(a => {
            const [m, d] = Lang.label(a);
            const bad = ['truehd', 'mlp'].includes(a.codec.toLowerCase());
            return { label: m, detail: bad ? `${d} · Can't play on this TV` : d, selected: a.index === aIdx };
          })}
          onSelect={i => {
            setAudioSel(list[i].index);
            Lang.rememberAudio(list[i].language, it.seriesId);
            setSheet(null);
          }}
          onDismiss={() => setSheet(null)}
        />
      );
    }
    if (sheet === 'subsearch') {
      return (
        <SubtitleSearch
          dim
          itemId={it.id}
          mediaSourceId={src.id}
          onBack={() => setSheet('subs')}
          onAdded={added => {
            // Show it in the list and choose it for playback
            api.item(it.id).then(setItem).catch(() => {});
            // Every track may have a new number now: keep the chosen sound on the same one (Android 2.5.9)
            setAudioSel(a => RemoteSubs.renumber(a, RemoteSubs.streamsBefore, RemoteSubs.streamsNow));
            setSubSel(added.index);
            Lang.rememberSubtitle(added.language, false, it.seriesId);
            lastSheet.current = 'subs';
            setSheet(null);
            setNotice('Subtitles added');
            setTimeout(() => setNotice(null), 2000);
          }}
        />
      );
    }
    const subs = sourceSubs(src);
    return (
      <OptionSheet
        title="Subtitles"
        options={[
          // First: missing your language? Search the internet (server's OpenSubtitles plugin)
          { label: '🔍  Find subtitles online', detail: 'Malayalam, English and more', selected: false },
          { label: 'Off', detail: '', selected: sIdx === -1 },
          ...subs.map(x => {
            const [m, d] = Lang.label(x);
            const picture = !x.isTextSubtitle && ['pgssub', 'pgs', 'hdmv_pgs_subtitle', 'dvdsub', 'dvd_subtitle', 'dvbsub', 'dvb_subtitle'].includes(x.codec.toLowerCase());
            return { label: m, detail: picture ? `${d} · Can't show on this TV` : d, selected: x.index === sIdx };
          }),
        ]}
        onSelect={k => {
          if (k === 0) {
            setSheet('subsearch');
            return;
          }
          const i = k - 1;
          setSubSel(i === 0 ? -1 : subs[i - 1].index);
          Lang.rememberSubtitle(i === 0 ? null : subs[i - 1].language, i === 0, it.seriesId);
          setSheet(null);
        }}
        onDismiss={() => setSheet(null)}
      />
    );
  }
}

/**
 * TV: tagline, story and credits on a dark glass card. A story too long for it makes the card
 * selectable: OK opens the whole story (same as Android TV 2.3.7).
 */
/**
 * TV: tagline, story and credits on a dark glass card. A story too long for it makes the card
 * selectable: OK opens it right here, ▲ ▼ scroll it, OK folds it again (Android TV 2.4.4).
 */
function StoryCard({ item, credits, storyRef, onFocused, onOpenChange }: {
  item: Item; credits: string[]; storyRef: React.RefObject<any>; onFocused: () => void; onOpenChange: (open: boolean) => void;
}) {
  const st = useTvReadMore(item.id, storyRef);
  const overview = item.overview?.trim() ?? '';
  const LONG = 260;
  const more = !!overview && (st.overflows || st.open || overview.length > LONG);
  if (!overview && !item.taglines.length && !credits.length) return null;
  const body = (focused: boolean) => (
    <View
      style={{
        paddingHorizontal: dp(18), paddingVertical: dp(14), borderRadius: dp(18), overflow: 'hidden',
        borderWidth: dp(1), borderColor: 'rgba(255,255,255,0.10)',
        experimental_backgroundImage: `linear-gradient(to bottom, rgba(0,0,0,${focused ? 0.66 : 0.52}) 0%, rgba(0,0,0,${focused ? 0.72 : 0.6}) 100%)`,
      }}
    >
      {item.taglines[0] ? (
        <Text style={[NovaType.Body, { fontSize: sp(16), color: '#FFFFFF', marginBottom: dp(8) }]}>“{item.taglines[0]}”</Text>
      ) : null}
      {overview ? (
        <TvReadMoreText
          st={st} text={overview} lines={3} longChars={LONG} focused={focused}
          maxOpenHeight={SCREEN_H * 0.42 / dp(1)}
          style={[NovaType.Body, { color: 'rgba(255,255,255,0.90)' }]}
        />
      ) : null}
      {credits.length ? (
        <Text style={[NovaType.Label, { color: 'rgba(255,255,255,0.60)', marginTop: dp(10) }]}>{credits.join('   ·   ')}</Text>
      ) : null}
    </View>
  );
  if (!more) return body(false);
  return (
    <FocusSurface
      ref={storyRef}
      onPress={() => {
        onOpenChange(!st.open);
        st.toggle();
      }}
      radius={18}
      focusedScale={1.02}
      nextFocusUp={st.focusProps.nextFocusUp}
      nextFocusDown={st.focusProps.nextFocusDown}
      onFocused={() => {
        st.focusProps.onFocused();
        onFocused();
      }}
      onBlurred={st.focusProps.onBlurred}
    >
      {focused => body(focused)}
    </FocusSurface>
  );
}

function SelectorChip({ caption, value, onPress, onFocused, ref }: {
  caption: string; value: string; onPress: () => void; onFocused?: () => void;
} & { ref?: React.Ref<any> }) {
  const P = usePalette();
  return (
    <FocusSurface ref={ref} onPress={onPress} onFocused={onFocused} radius={14} focusedScale={1.04} borderWidth={0} glow={false}>
      {focused => (
        <View
          style={{
            minWidth: dp(150),
            maxWidth: dp(300),
            backgroundColor: focused ? P.focus : Fixed.white12,
            borderWidth: dp(1),
            borderColor: focused ? 'transparent' : Fixed.stroke,
            borderRadius: dp(14),
            paddingHorizontal: dp(16),
            paddingVertical: dp(9),
          }}
        >
          <Text style={[NovaType.Caption, { fontSize: sp(10), color: focused ? '#4A5068' : P.textFaint }]}>{caption}</Text>
          <Text numberOfLines={1} style={[NovaType.Label, { fontSize: sp(14), color: focused ? P.onFocus : P.text }]}>{value}  ▾</Text>
        </View>
      )}
    </FocusSurface>
  );
}

function ActionRow({ item, nextUp, playRef, onPlay, onChanged, onRefresh, onPlayedSet, onFocusRow }: {
  item: Item;
  onPlayedSet: (played: boolean) => void;
  /** Loads the page again (a whole series marked watched: its episodes and Next Up change too) */
  onRefresh: () => void;
  nextUp: Item | null;
  playRef: React.RefObject<any>;
  onPlay: (fromStart: boolean) => void;
  onChanged: (i: Item) => void;
  onFocusRow: () => void;
}) {
  let label: string;
  if (isSeries(item) && nextUp) label = (nextUp.playbackPositionTicks > 0 ? 'Resume ' : 'Play ') + (episodeLabel(nextUp) ?? '');
  else if (isSeries(item)) label = 'Play';
  else if (item.playbackPositionTicks > 0 && !item.played) label = 'Resume';
  else label = 'Play';
  const canFromStart = !isSeries(item) && item.playbackPositionTicks > 0 && !item.played;
  return (
    // The buttons stay inside the page and move to a second line if they don't fit (never cut or squeezed)
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: dp(12), rowGap: dp(12) }}>
      <NovaButton ref={playRef} text={label.trim()} icon="play" primary hasTVPreferredFocus onFocused={onFocusRow} onPress={() => onPlay(false)} />
      {canFromStart ? <NovaButton text="From Start" icon="replay" onFocused={onFocusRow} onPress={() => onPlay(true)} /> : null}
      {/* Watch together: watch this with other people on the server, in sync */}
      {!isCollection(item) ? <SyncPlayButton item={item} onFocused={onFocusRow} /> : null}
      {isEpisode(item) && item.seriesId ? (
        <NovaButton text="Go to Series" icon="tv" onFocused={onFocusRow} onPress={() => nav.push({ kind: 'Detail', itemId: item.seriesId! })} />
      ) : null}
      <NovaButton
        text="Watched"
        icon={item.played ? 'check_circle' : 'check_circle_outline'}
        onFocused={onFocusRow}
        onPress={() => {
          const v = !item.played;
          onChanged({ ...item, played: v, playbackPositionTicks: v ? 0 : item.playbackPositionTicks, playedPercentage: null });
          onPlayedSet(v);
          api.setPlayed(item.id, v)
            .then(() => {
              if (isSeries(item)) onRefresh();
            })
            .catch(() => {});
        }}
      />
      <NovaButton
        text="Favourite"
        icon={item.isFavorite ? 'favorite' : 'favorite_border'}
        onFocused={onFocusRow}
        onPress={() => {
          const v = !item.isFavorite;
          onChanged({ ...item, isFavorite: v });
          api.setFavorite(item.id, v).catch(() => {});
        }}
      />
    </View>
  );
}

/** Season tab: moving the highlight onto it shows that season's episodes */
function SeasonTab({ name, selected, onSelect }: { name: string; selected: boolean; onSelect: () => void }) {
  const P = usePalette();
  return (
    <FocusSurface onPress={onSelect} onFocused={onSelect} radius={20} focusedScale={1.05} borderWidth={0} glow={false}>
      {focused => (
        <View
          style={{
            paddingHorizontal: dp(18),
            paddingVertical: dp(9),
            borderRadius: dp(20),
            borderWidth: dp(1),
            borderColor: selected && !focused ? alpha(P.accent, 0.5) : Fixed.stroke,
            backgroundColor: focused ? P.focus : undefined,
            experimental_backgroundImage: grad(focused
              ? undefined
              : selected
                ? `linear-gradient(to right, ${alpha(P.accent, 0.33)} 0%, ${alpha(P.accent2, 0.33)} 100%)`
                : 'linear-gradient(to right, #FFFFFF1F 0%, #FFFFFF14 100%)'),
          }}
        >
          <Text style={[NovaType.Button, { color: focused ? P.onFocus : P.text }]}>{name}</Text>
        </View>
      )}
    </FocusSurface>
  );
}

/** Friendly name for a kind of extra */
function extraLabel(type: string | null): string {
  switch (type) {
    case 'Trailer': return 'Trailer';
    case 'BehindTheScenes': return 'Behind the scenes';
    case 'DeletedScene': return 'Deleted scene';
    case 'Featurette': return 'Featurette';
    case 'Interview': return 'Interview';
    case 'Scene': return 'Scene';
    case 'Sample': return 'Sample';
    case 'Short': return 'Short';
    case 'Clip': return 'Clip';
    default: return 'Extra';
  }
}
