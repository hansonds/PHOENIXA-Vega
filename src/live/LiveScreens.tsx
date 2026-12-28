import React, { useEffect, useReducer, useState } from 'react';
import { FlatList, View } from 'react-native';
import { Text } from '../components/Text';
import { FocusSurface } from '../components/FocusSurface';
import { Icon } from '../components/Icon';
import { NetImage } from '../components/NetImage';
import { OptionSheet } from '../components/OptionSheet';
import { DialogFrame } from '../components/Dialogs';
import { NovaTextField } from '../components/NovaTextField';
import { PageHeader, SortChip } from '../components/PageHeader';
import { TopNav } from '../components/TopNav';
import { CenterMessage, NovaButton, NovaLoader } from '../components/Widgets';
import { tr } from '../i18n';
import { nav } from '../nav/navigator';
import { SCREEN_W, dp } from '../theme/scale';
import { Fixed, NovaType, alpha, grad, usePalette } from '../theme/theme';
import { SIDE, UiScale, useCardSize } from '../theme/uiScale';
import { Channel, LiveTv, Playlist, channelCount } from './liveTv';

/** Redraws when Live TV changes */
export function useLive() {
  const [, tick] = useReducer((x: number) => x + 1, 0);
  useEffect(() => LiveTv.subscribe(tick), []);
}

/** Opens the player on [list] at [index] (one thing plays at a time: a film or a channel) */
export function playChannel(list: Channel[], index: number) {
  LiveTv.playing = list;
  LiveTv.playingIndex = index;
  if (nav.current.kind === 'LivePlayer' || nav.current.kind === 'Player') nav.back();
  nav.push({ kind: 'LivePlayer', index });
}

/** Live TV: the playlist's groups (Malayalam, Tamil, Sports…) in its own order */
export function LiveTvScreen({ active }: { active: boolean }) {
  useLive();
  useCardSize();
  const P = usePalette();
  const key = LiveTv.source?.key;
  useEffect(() => {
    LiveTv.load().then(() => LiveTv.open());
  }, [key]);
  useEffect(() => {
    if (active) LiveTv.askServer();
  }, [active]);
  const groups = LiveTv.groups;
  const sources = LiveTv.sources;
  const src = LiveTv.source;
  const count = groups ? new Set(groups.flatMap(g => g.channels.map(c => c.url))).size : 0;

  const w = UiScale.landscapeWidth * 0.8;
  const gap = 20;
  const cols = Math.max(1, Math.floor((SCREEN_W - dp(SIDE) * 2 + dp(gap)) / (dp(w) + dp(gap))));

  let body: React.ReactNode;
  if (!src) {
    body = (
      <CenterMessage
        title={tr('No playlist is active')}
        subtitle={tr('Choose or add one under Settings → IPTV M3U')}
        action={<NovaButton text={tr('IPTV M3U')} primary hasTVPreferredFocus={active} onPress={() => nav.push({ kind: 'Playlists' })} />}
      />
    );
  } else if (!groups && LiveTv.error) {
    body = (
      <CenterMessage
        title={tr("Couldn't load the channels")}
        subtitle={LiveTv.error}
        action={<NovaButton text={tr('Try again')} icon="refresh" primary hasTVPreferredFocus={active} onPress={() => LiveTv.open(true)} />}
      />
    );
  } else if (!groups) {
    body = (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <NovaLoader size={90} />
      </View>
    );
  } else {
    body = (
      <FlatList
        key={`live-${cols}-${src.key}`}
        data={groups}
        numColumns={cols}
        keyExtractor={g => g.name}
        contentContainerStyle={{ paddingHorizontal: dp(SIDE), paddingTop: dp(14), paddingBottom: dp(40) }}
        columnWrapperStyle={cols > 1 ? { columnGap: dp(gap) } : undefined}
        ItemSeparatorComponent={() => <View style={{ height: dp(gap) }} />}
        showsVerticalScrollIndicator={false}
        renderItem={({ item: g, index: i }) => {
          // PHOENIXA's own colours, a little different from tile to tile
          const turn = [[0.42, 0.16], [0.3, 0.3], [0.18, 0.42]][i % 3];
          return (
            <FocusSurface
              onPress={() => nav.push({ kind: 'LiveGroup', name: g.name })}
              radius={16}
              focusedScale={1.05}
              hasTVPreferredFocus={active && i === 0 && sources.length < 2}
              style={{ width: dp(w), height: (dp(w) * 9) / 16 }}
            >
              {focused => (
                <View
                  style={{
                    width: dp(w), height: (dp(w) * 9) / 16, padding: dp(12), backgroundColor: P.surface,
                    experimental_backgroundImage: grad(`linear-gradient(135deg, ${alpha(P.accent, turn[0] + (focused ? 0.25 : 0))} 0%, ${alpha(P.accent2, turn[1] + (focused ? 0.25 : 0))} 100%)`),
                  }}
                >
                  <Icon name="live_tv" size={20} color="#FFFFFF8C" style={{ position: 'absolute', top: dp(12), right: dp(12) }} />
                  <View style={{ flex: 1 }} />
                  <Text raw numberOfLines={2} style={[NovaType.Section, { color: '#FFFFFF' }]}>{g.name}</Text>
                  <Text raw numberOfLines={1} style={[NovaType.Label, { color: '#FFFFFFBF' }]}>{channelCount(g.channels.length)}</Text>
                </View>
              )}
            </FocusSurface>
          );
        }}
      />
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <TopNav selected={{ kind: 'LiveTv' }} />
      <PageHeader title={tr('Live TV')} subtitle={src ? src.name + (groups ? ' · ' + channelCount(count) : '') : null} />
      {/* From more than one place: a chip for each, above the first tiles, where "up" finds them */}
      {sources.length > 1 ? (
        <View style={{ flexDirection: 'row', columnGap: dp(8), paddingHorizontal: dp(SIDE), paddingBottom: dp(8) }}>
          {sources.map(s => (
            <SortChip key={s.key} text={s.name} selected={s.key === src?.key} onPress={() => LiveTv.show(s)} hasTVPreferredFocus={active && s.key === src?.key} />
          ))}
        </View>
      ) : null}
      {body}
    </View>
  );
}

/** One group's channels with their logos */
export function LiveGroupScreen({ name, active }: { name: string; active: boolean }) {
  useLive();
  useCardSize();
  const P = usePalette();
  useEffect(() => {
    if (!LiveTv.groups) LiveTv.load().then(() => LiveTv.open());
  }, []);
  // (The list stays as it was opened, also when the playlist is being read again meanwhile)
  const [list, setList] = useState<Channel[] | null>(LiveTv.groups?.find(g => g.name === name)?.channels ?? null);
  const groups = LiveTv.groups;
  useEffect(() => {
    if (!list) setList(groups?.find(g => g.name === name)?.channels ?? null);
  }, [list, name, groups]);
  // Back from the player: at the channel that was on last
  const [landAt, setLandAt] = useState(-1);
  useEffect(() => {
    if (!active || !list) return;
    const i = LiveTv.playingIndex;
    const c = i >= 0 ? LiveTv.playing[i] : null;
    if (c && c.group === name) setLandAt(list.indexOf(c));
    LiveTv.playingIndex = -1;
  }, [active, list, name]);

  const w = UiScale.landscapeWidth * 0.56;
  const gap = 16;
  const cols = Math.max(1, Math.floor((SCREEN_W - dp(SIDE) * 2 + dp(gap)) / (dp(w) + dp(gap))));

  return (
    <View style={{ flex: 1 }}>
      <TopNav selected={{ kind: 'LiveTv' }} />
      <PageHeader title={name} subtitle={list ? channelCount(list.length) : null} />
      {!list ? (
        LiveTv.groups ? (
          <CenterMessage
            title={tr("This group isn't in the playlist any more")}
            action={<NovaButton text={tr('Live TV')} primary hasTVPreferredFocus={active} onPress={() => nav.back()} />}
          />
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <NovaLoader size={90} />
          </View>
        )
      ) : (
        <FlatList
          key={`ch-${cols}`}
          data={list}
          numColumns={cols}
          initialNumToRender={Math.max(12, landAt + cols * 2)}
          keyExtractor={(c, i) => `${i}|${c.url}`}
          contentContainerStyle={{ paddingHorizontal: dp(SIDE), paddingTop: dp(14), paddingBottom: dp(40) }}
          columnWrapperStyle={cols > 1 ? { columnGap: dp(gap) } : undefined}
          ItemSeparatorComponent={() => <View style={{ height: dp(16) }} />}
          showsVerticalScrollIndicator={false}
          renderItem={({ item: c, index: i }) => (
            <View style={{ width: dp(w), alignItems: 'center' }}>
              <FocusSurface
                onPress={() => playChannel(list, i)}
                radius={14}
                focusedScale={1.06}
                hasTVPreferredFocus={active && (landAt >= 0 ? i === landAt : i === 0)}
                style={{ width: dp(w), height: dp(w) / 1.5 }}
              >
                {focused => (
                  <View style={{ width: dp(w), height: dp(w) / 1.5, padding: dp(12), backgroundColor: focused ? '#FFFFFF38' : '#FFFFFF1A', borderWidth: dp(1), borderColor: Fixed.stroke, borderRadius: dp(14) }}>
                    <ChannelLogo c={c} />
                  </View>
                )}
              </FocusSurface>
              <Text raw numberOfLines={2} style={[NovaType.Label, { color: P.text, textAlign: 'center', marginTop: dp(7), minHeight: dp(34) }]}>{c.name}</Text>
              {c.now ? <Text raw numberOfLines={1} style={[NovaType.Label, { color: P.textFaint, fontSize: dp(11), textAlign: 'center' }]}>{c.now}</Text> : null}
            </View>
          )}
        />
      )}
    </View>
  );
}

/** The channel's logo; without one (or while it loads) the first letters of its name */
export function ChannelLogo({ c }: { c: Channel }) {
  const P = usePalette();
  const [there, setThere] = useState(false);
  const [bad, setBad] = useState(false);
  const letters = c.name.split(/[ -]/).filter(x => x && /[\p{L}\p{N}]/u.test(x[0])).slice(0, 2).map(x => x[0]).join('').toUpperCase() || 'TV';
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      {!there ? <Text raw numberOfLines={1} style={[NovaType.Title, { color: P.accent }]}>{letters}</Text> : null}
      {c.logo && !bad ? (
        <NetImage
          uri={c.logo}
          resizeMode="contain"
          onLoad={() => setThere(true)}
          onError={() => setBad(true)}
          style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}
        />
      ) : null}
    </View>
  );
}

/** Settings → IPTV M3U: this TV's playlists, and which one Live TV shows */
export function PlaylistsScreen({ active }: { active: boolean }) {
  useLive();
  const P = usePalette();
  useEffect(() => {
    LiveTv.load();
  }, []);
  const [open, setOpen] = useState<Playlist | null>(null);
  const [editing, setEditing] = useState<Playlist | null>(null);
  const [adding, setAdding] = useState(false);
  const list = LiveTv.playlists;
  const boxOpen = adding || !!editing;

  return (
    <View style={{ flex: 1 }}>
      <TopNav selected={{ kind: 'Settings' }} />
      <PageHeader title={tr('IPTV M3U')} />
      <FlatList
        data={list}
        keyExtractor={p => p.id}
        contentContainerStyle={{ paddingHorizontal: dp(SIDE), paddingTop: dp(4), paddingBottom: dp(60), rowGap: dp(10), maxWidth: dp(820) }}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View style={{ rowGap: dp(10), marginBottom: dp(10) }}>
            <Text style={[NovaType.Body, { color: P.textDim, marginBottom: dp(2) }]}>
              {tr('Paste the link of an M3U playlist you have. Its channels show under Live TV. PHOENIXA has no channels of its own.') + ' ' + tr('Easier than typing here: add it on your phone, then choose Send to TV.')}
            </Text>
            <FocusSurface onPress={() => setAdding(true)} radius={18} focusedScale={1.02} hasTVPreferredFocus={active && !boxOpen && !open}>
              {focused => (
                <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: dp(18), paddingVertical: dp(16), backgroundColor: focused ? '#FFFFFF26' : '#FFFFFF1A' }}>
                  <Icon name="add" size={24} color={P.accent} />
                  <View style={{ width: dp(12) }} />
                  <Text style={[NovaType.Section, { color: P.text }]}>{tr('Add a playlist')}</Text>
                </View>
              )}
            </FocusSurface>
            {/* Shared by the server owner (Torvia): there by themselves, nothing to set up */}
            {LiveTv.shared.length ? (
              <View style={{ backgroundColor: alpha(P.accent, 0.12), borderRadius: dp(18), borderWidth: dp(1), borderColor: Fixed.stroke, paddingHorizontal: dp(18), paddingVertical: dp(12) }}>
                <Text style={[NovaType.Label, { color: P.accent }]}>{tr('From your server')}</Text>
                {LiveTv.shared.map(s => (
                  <Text raw key={s.key} numberOfLines={1} style={[NovaType.Section, { color: P.text }]}>{s.name}</Text>
                ))}
                <Text style={[NovaType.Label, { color: P.textDim }]}>{tr('Always under Live TV. A playlist you add shows beside it')}</Text>
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item: p }) => {
          const on = p.id === LiveTv.activeId;
          const host = p.url.replace(/^[a-z]+:\/\//i, '').split('/')[0].replace(/^.*@/, '');
          const shownCount = on && LiveTv.source?.key === p.id && LiveTv.groups ? ' · ' + channelCount(LiveTv.groups.reduce((n, g) => n + g.channels.length, 0)) : '';
          return (
            <View style={{ flexDirection: 'row', alignItems: 'center', columnGap: dp(10) }}>
              <FocusSurface onPress={() => setOpen(p)} radius={18} focusedScale={1.02} style={{ flex: 1 }}>
                {focused => (
                  <View style={{ paddingHorizontal: dp(18), paddingVertical: dp(12), backgroundColor: focused ? '#FFFFFF26' : '#FFFFFF1A' }}>
                    <Text raw numberOfLines={1} style={[NovaType.Section, { color: P.text }]}>{p.name}</Text>
                    {/* (Only the server: some links have a password in them) */}
                    <Text raw numberOfLines={1} style={[NovaType.Label, { color: P.textDim }]}>{host + shownCount}</Text>
                  </View>
                )}
              </FocusSurface>
              <FocusSurface onPress={() => LiveTv.activate(on ? null : p.id)} radius={18} focusedScale={1.04}>
                {focused => (
                  <View style={{ height: dp(62), flexDirection: 'row', alignItems: 'center', paddingHorizontal: dp(16), backgroundColor: on ? alpha(P.accent, 0.26) : focused ? '#FFFFFF26' : '#FFFFFF1A' }}>
                    {on ? <Icon name="check" size={18} color={P.accent} style={{ marginRight: dp(6) }} /> : null}
                    <Text numberOfLines={1} style={[NovaType.Button, { color: on ? P.accent : P.text }]}>{on ? tr('Active') : tr('Make active')}</Text>
                  </View>
                )}
              </FocusSurface>
            </View>
          );
        }}
      />

      {open && active ? (() => {
        const p = open;
        const on = p.id === LiveTv.activeId;
        const acts: Array<[{ label: string; detail: string; selected: boolean }, () => void]> = [
          [{ label: on ? tr('Turn off') : tr('Make active'), detail: on ? tr('Live TV goes away until a playlist is active') : tr('Live TV shows this one'), selected: false }, () => LiveTv.activate(on ? null : p.id)],
          [{ label: tr('Change'), detail: tr('Its name or its link'), selected: false }, () => setEditing(p)],
          [{ label: tr('Remove'), detail: tr('From this device only'), selected: false }, () => LiveTv.remove(p.id)],
        ];
        return (
          <OptionSheet
            title={p.name}
            options={acts.map(a => a[0])}
            onSelect={i => {
              setOpen(null);
              acts[i][1]();
            }}
            onDismiss={() => setOpen(null)}
          />
        );
      })() : null}
      {boxOpen && active ? <AddBox old={editing} onClose={() => {
        setAdding(false);
        setEditing(null);
      }} /> : null}
    </View>
  );
}

/** The link (and a name, if wanted). It's only kept when its channels could be read. */
function AddBox({ old, onClose }: { old: Playlist | null; onClose: () => void }) {
  const P = usePalette();
  const [link, setLink] = useState(old?.url ?? '');
  const [name, setName] = useState(old?.name ?? '');
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const save = async () => {
    if (busy || !link.trim()) return;
    setBusy(true);
    setWrong(null);
    const e = await LiveTv.add(link, name, old);
    setBusy(false);
    if (e) setWrong(e);
    else {
      setDone(tr("{0} channels. They're under Live TV", LiveTv.groups?.reduce((n, g) => n + g.channels.length, 0) ?? 0));
      setTimeout(onClose, 1600);
    }
  };
  return (
    <DialogFrame onDismiss={onClose}>
      <Text style={[NovaType.Title, { color: P.text }]}>{old ? tr('Change') : tr('Add a playlist')}</Text>
      <View style={{ height: dp(14) }} />
      <NovaTextField value={link} onChangeText={t => {
        setLink(t);
        setWrong(null);
      }} label={tr('M3U link')} placeholder="https://…/playlist.m3u" icon="link" keyboardType="url" />
      <View style={{ height: dp(12) }} />
      <NovaTextField value={name} onChangeText={setName} label={tr('Name (if you like)')} returnKeyType="done" onSubmit={save} />
      {wrong ? <Text raw style={[NovaType.Label, { color: '#FF7A9A', marginTop: dp(10) }]}>{wrong}</Text> : null}
      {done ? <Text raw style={[NovaType.Label, { color: P.accent, marginTop: dp(10) }]}>{done}</Text> : null}
      <View style={{ height: dp(18) }} />
      <View style={{ flexDirection: 'row', columnGap: dp(10) }}>
        <NovaButton text={busy ? tr('Checking…') : tr('Save')} primary onPress={save} />
        <NovaButton text={tr('Cancel')} onPress={onClose} />
      </View>
    </DialogFrame>
  );
}
