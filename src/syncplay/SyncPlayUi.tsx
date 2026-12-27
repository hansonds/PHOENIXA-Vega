/* Watch together (SyncPlay) button, menu and messages. Ported from Android PHOENIXA (syncplay/SyncPlayUi.kt). */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { Item } from '../data/models';
import { FocusSurface } from '../components/FocusSurface';
import { Icon } from '../components/Icon';
import { OptionSheet, SheetOption } from '../components/OptionSheet';
import { requestFocus } from '../components/focus';
import { nav } from '../nav/navigator';
import { dp, sp } from '../theme/scale';
import { Fixed, NovaType, alpha, usePalette, grad } from '../theme/theme';
import { SyncGroup, SyncPlay, sameId, useSyncPlay } from './syncplay';

/**
 * The "Watch together" button. With `label` it writes "Watch together" (title pages on TV),
 * otherwise it's a round icon button (Home top bar). In a group it shows how many are watching.
 */
export function SyncPlayButton({ item, label = true, onFocused }: { item: Item | null; label?: boolean; onFocused?: () => void }) {
  useSyncPlay();
  const P = usePalette();
  const ref = useRef<any>(null);
  const opened = useRef(false);
  const sheetOpen = SyncPlay.sheet !== null;
  // After the menu closes, the highlight comes back to this button (not to the first item on the page)
  useEffect(() => {
    if (!sheetOpen && opened.current) {
      opened.current = false;
      requestFocus(ref, 80);
    }
  }, [sheetOpen]);
  const g = SyncPlay.group;
  return (
    <FocusSurface
      ref={ref}
      onPress={() => {
        opened.current = true;
        SyncPlay.openSheet(item);
      }}
      onFocused={onFocused}
      style={{ height: dp(label ? 48 : 40) }}
      radius={24}
      focusedScale={1.06}
      borderWidth={0}
      glow={false}
    >
      {focused => {
        const fg = focused ? P.onFocus : g ? P.accent : P.text;
        return (
          <View
            style={{
              height: dp(label ? 48 : 40),
              minWidth: dp(label ? 48 : 40),
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: dp(label ? 18 : 10),
              borderRadius: dp(24),
              borderWidth: dp(1),
              borderColor: focused ? 'transparent' : Fixed.stroke,
              backgroundColor: focused ? P.focus : undefined,
              experimental_backgroundImage: grad(focused ? undefined : 'linear-gradient(to right, #FFFFFF24 0%, #FFFFFF14 100%)'),
            }}
          >
            <Icon name="groups" size={22} color={fg} />
            {label ? <Text numberOfLines={1} style={[NovaType.Button, { color: fg, marginLeft: dp(8) }]}>Watch together</Text> : null}
            {g ? <Text style={[NovaType.Button, { color: fg, marginLeft: dp(6) }]}>{g.members.length || 1}</Text> : null}
          </View>
        );
      }}
    </FocusSurface>
  );
}

/** Opens the player for the group's video (from a page, or when the group starts something) */
function openGroupPlayer(itemId: string, startTicks: number) {
  if (nav.current.kind === 'Player') return;
  nav.push({ kind: 'Player', itemId, startTicks, sync: true });
}

/** The Watch together menu (start, join, play for everyone, leave). Put it once over every screen. */
export function SyncPlaySheet() {
  useSyncPlay();
  const req = SyncPlay.sheet;
  const [page, setPage] = useState<'menu' | 'list' | 'busy'>('menu');
  const [groups, setGroups] = useState<SyncGroup[] | null>(null);

  useEffect(() => {
    setPage('menu');
    setGroups(null);
  }, [req]);
  useEffect(() => {
    if (page !== 'list') return;
    let live = true;
    SyncPlay.listGroups().then(l => live && setGroups(l));
    return () => {
      live = false;
    };
  }, [page]);

  // The group started something while no player is open: open it
  useEffect(() => {
    if (!SyncPlay.hasPendingStart) return;
    const p = SyncPlay.takePendingStart();
    if (p) openGroupPlayer(p.itemId, p.startTicks);
  });

  if (!req) return null;
  const close = () => SyncPlay.closeSheet();
  const item = req.item;
  const g = SyncPlay.group;

  if (page === 'busy') {
    return <OptionSheet title="Watch together" options={[{ label: 'Connecting…', detail: 'One moment', selected: false }]} onSelect={() => {}} onDismiss={close} />;
  }

  if (g) {
    const opts: Array<[SheetOption, string]> = [];
    if (SyncPlay.currentItemId && !SyncPlay.playerOpen) {
      opts.push([{ label: "Back to the group's video", detail: 'Carry on watching with everyone', selected: false }, 'rejoin']);
    }
    if (item && !sameId(item.id, SyncPlay.currentItemId)) {
      opts.push([{ label: `Play ${item.name} for everyone`, detail: 'Everyone in the group starts it together', selected: false }, 'play']);
    }
    opts.push([{ label: `Watching now (${g.members.length})`, detail: g.members.join(', ') || 'Just you', selected: false }, 'none']);
    opts.push([{ label: 'Leave watch party', detail: 'The others keep watching', selected: false }, 'leave']);
    return (
      <OptionSheet
        title={g.name}
        options={opts.map(o => o[0])}
        onSelect={i => {
          switch (opts[i][1]) {
            case 'play':
              close();
              SyncPlay.playForEveryone(item!);
              break;
            case 'rejoin': {
              close();
              const r = SyncPlay.rejoinPosition();
              if (r) openGroupPlayer(r.itemId, r.startTicks);
              break;
            }
            case 'leave':
              close();
              SyncPlay.leave();
              break;
          }
        }}
        onDismiss={close}
      />
    );
  }

  if (page === 'list') {
    const list = groups;
    const opts: SheetOption[] =
      list === null
        ? [{ label: 'Looking for watch parties…', detail: '', selected: false }]
        : list.length === 0
          ? [{ label: 'No watch parties right now', detail: 'Start one, and others can join it', selected: false }]
          : list.map(l => ({
              label: l.name,
              detail: [
                l.members.join(', ') || null,
                l.state === 'Playing' ? 'Playing' : l.state === 'Paused' ? 'Paused' : l.state === 'Waiting' ? 'Starting' : null,
              ].filter(Boolean).join(' · '),
              selected: false,
            }));
    return (
      <OptionSheet
        title="Join a watch party"
        options={opts}
        onSelect={i => {
          const l = list?.[i];
          if (!l) {
            if (list !== null) setPage('menu');
            return;
          }
          setPage('busy');
          SyncPlay.join(l.id).then(err => {
            SyncPlay.closeSheet();
            if (err) SyncPlay.say(err);
          });
        }}
        onDismiss={() => setPage('menu')}
      />
    );
  }

  return (
    <OptionSheet
      title="Watch together"
      options={[
        {
          label: 'Start a watch party',
          detail: item ? `Play ${item.name} for everyone who joins, in sync` : 'Create a group others can join',
          selected: false,
        },
        { label: 'Join a watch party', detail: 'See the groups on your server', selected: false },
      ]}
      onSelect={i => {
        if (i === 0) {
          setPage('busy');
          SyncPlay.create(item).then(err => {
            SyncPlay.closeSheet();
            if (err) SyncPlay.say(err);
          });
        } else setPage('list');
      }}
      onDismiss={close}
    />
  );
}

/** Short SyncPlay messages ("Divya joined", "Waiting for everyone…"), bottom centre */
export function SyncPlayNotice() {
  useSyncPlay();
  const P = usePalette();
  const n = SyncPlay.notice;
  const [text, setText] = useState<string | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!n) return;
    setText(n.text);
    opacity.setValue(0);
    Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }).start();
    const t = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 250, useNativeDriver: true }).start(() => setText(null));
    }, 3500);
    return () => clearTimeout(t);
  }, [n, opacity]);
  if (!text) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end', alignItems: 'center', paddingBottom: dp(40) }]}>
      <Animated.View
        style={{
          opacity,
          flexDirection: 'row',
          alignItems: 'center',
          maxWidth: dp(720),
          borderRadius: dp(22),
          backgroundColor: '#101418EE',
          borderWidth: dp(1),
          borderColor: alpha(P.accent, 0.7),
          paddingHorizontal: dp(18),
          paddingVertical: dp(10),
        }}
      >
        <Icon name="groups" size={20} color={P.accent} />
        <Text numberOfLines={2} style={[NovaType.Label, { fontSize: sp(14), color: P.text, marginLeft: dp(10) }]}>{text}</Text>
      </Animated.View>
    </View>
  );
}
