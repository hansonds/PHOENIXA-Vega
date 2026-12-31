/*
 * Settings → Dashboard (server admins only): everything the Jellyfin dashboard can do, arranged simply:
 * an overview, who's watching, users, libraries, playback, devices, activity, scheduled tasks,
 * plugins, server settings, networking, API keys, logs, backups and (when the server has it) every
 * Torvia setting. Ported from Android PHOENIXA 2.5.0 (ui/screens/DashboardScreen.kt), TV layout:
 * a side menu on the left, the chosen part on the right.
 */
import { LiveTv, channelCount } from '../live/liveTv';
import { tr } from '../i18n';
import React, { ReactNode, createContext, useContext, useEffect, useRef, useState } from 'react';
import { ScrollView, TextInput, View, findNodeHandle } from 'react-native';
import { Text } from '../components/Text';
import { HWEvent, Pressable, useTVEventHandler } from '@amazon-devices/react-native-kepler';
import { api, userImageUrl } from '../data/jellyfin';
import { prefs } from '../data/prefs';
import {
  ActivityEntry, DeviceEntry, NowPlaying, ServerUser, TorviaAdminInfo, admin, ago, compareVersions, exact, parseUtc,
} from '../data/admin';
import {
  AdminUser, ApiKey, CatalogPackage, DirEntry, InstalledPlugin, LogFile, PluginRepo, SchedTask, ServerInfo, ServerLanguage,
  VirtualFolder, formatSize, full,
} from '../data/serverAdmin';
import { LibProvider, LibraryForm } from '../data/librarySettings';
import { arrOf, bool, int, long, objOf, objects, sameId, str, torviaSettings } from '../data/torviaSettings';
import { useBack } from '../nav/back';
import { ConfirmDialog, DialogFrame } from '../components/Dialogs';
import { FocusSurface } from '../components/FocusSurface';
import { Icon, IconName } from '../components/Icon';
import { NetImage } from '../components/NetImage';
import { NovaTextField } from '../components/NovaTextField';
import { SortChip } from '../components/PageHeader';
import { TopNav } from '../components/TopNav';
import { CenterMessage, NovaButton, NovaLoader, ProgressBar, formatTime } from '../components/Widgets';
import { SCREEN_H, dp, sp } from '../theme/scale';
import { Fixed, NovaType, alpha, grad, usePalette } from '../theme/theme';
import { SIDE } from '../theme/uiScale';

/** Which part of the dashboard was open, kept while you visit other pages */
export const DashMemory = { tab: 0, torviaPart: 0 };
const TORVIA_PARTS = ['Overview', 'Library & playback', 'Search & Add', 'Notifications', 'Live TV', 'Version'];

type Notice = { text: string; ok: boolean } | null;
const errText = (e: any, fallback = "Couldn't load") => e?.message || fallback;
/** 12,345 */
const grouped = (n: number) => String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The page is on screen (another page opened over it stops the polling and the dialogs) */
const ActiveCtx = createContext(true);

// ---------- Dialogs over the whole Dashboard ----------

/** Dialogs are drawn over the whole page (not just the part they belong to) */
class OverlayStore {
  private nodes = new Map<number, ReactNode>();
  private fns = new Set<() => void>();
  set(id: number, n: ReactNode) {
    this.nodes.set(id, n);
    this.fns.forEach(f => f());
  }
  remove(id: number) {
    this.nodes.delete(id);
    this.fns.forEach(f => f());
  }
  list() {
    return [...this.nodes.entries()];
  }
  subscribe(f: () => void) {
    this.fns.add(f);
    return () => {
      this.fns.delete(f);
    };
  }
}
const OverlayCtx = createContext<OverlayStore | null>(null);
let overlayIds = 0;

function Overlay({ children }: { children: ReactNode }) {
  const store = useContext(OverlayCtx);
  const id = useRef(++overlayIds).current;
  useEffect(() => {
    store?.set(id, children);
  });
  useEffect(() => () => store?.remove(id), [store, id]);
  return null;
}

function OverlayHost({ store }: { store: OverlayStore }) {
  const [, setN] = useState(0);
  useEffect(() => store.subscribe(() => setN(n => n + 1)), [store]);
  const active = useContext(ActiveCtx);
  if (!active) return null;
  return <>{store.list().map(([id, n]) => <React.Fragment key={id}>{n}</React.Fragment>)}</>;
}

/** "Are you sure?" over the whole page */
function Ask({ title, body, confirmText, onConfirm, onDismiss, icon = 'delete_outline' }: {
  title: string; body: string; confirmText: string; onConfirm: () => void; onDismiss: () => void; icon?: IconName;
}) {
  return <Overlay><ConfirmDialog title={title} body={body} confirmText={confirmText} onConfirm={onConfirm} onDismiss={onDismiss} icon={icon} /></Overlay>;
}

// ---------- The page ----------

interface DashSection { id: number; title: string; icon: IconName }

export function DashboardScreen({ active }: { active: boolean }) {
  const P = usePalette();
  const [tab, setTabState] = useState(DashMemory.tab);
  const [torviaPart, setTorviaPartState] = useState(DashMemory.torviaPart);
  const setTab = (t: number) => {
    DashMemory.tab = t;
    setTabState(t);
  };
  const setTorviaPart = (i: number) => {
    DashMemory.torviaPart = i;
    setTorviaPartState(i);
  };
  // Torvia only when the server has the plugin; Backups only on Jellyfin 10.11+
  const [torvia, setTorvia] = useState<TorviaAdminInfo | null>(null);
  const [torviaReload, setTorviaReload] = useState(0);
  const [hasBackups, setHasBackups] = useState(false);
  useEffect(() => {
    let live = true;
    admin.torvia().catch(() => null).then(t => live && setTorvia(t));
    return () => {
      live = false;
    };
  }, [torviaReload]);
  useEffect(() => {
    full.backups().then(b => setHasBackups(b !== null));
  }, []);
  const store = useRef(new OverlayStore()).current;

  const sections: DashSection[] = [
    { id: 0, title: 'Overview', icon: 'space_dashboard' },
    // Torvia brings the titles in, so it comes first
    ...(torvia ? [{ id: 14, title: 'Torvia', icon: 'auto_awesome' as IconName }] : []),
    { id: 1, title: 'Watching now', icon: 'play_circle_outline' },
    { id: 2, title: 'Users', icon: 'people' },
    { id: 3, title: 'Libraries', icon: 'video_library' },
    { id: 4, title: 'Playback', icon: 'tune' },
    { id: 5, title: 'Devices', icon: 'devices' },
    { id: 6, title: 'Activity', icon: 'history' },
    { id: 7, title: 'Scheduled tasks', icon: 'schedule' },
    { id: 8, title: 'Plugins', icon: 'extension' },
    { id: 9, title: 'Server', icon: 'settings' },
    { id: 10, title: 'Networking', icon: 'lan' },
    { id: 11, title: 'API keys', icon: 'key' },
    { id: 12, title: 'Logs', icon: 'description' },
    ...(hasBackups ? [{ id: 13, title: 'Backups', icon: 'backup' as IconName }] : []),
  ];
  const shown = sections.find(s => s.id === tab)?.id ?? 0;

  const go = (id: number) => setTab(id);
  let content: ReactNode;
  switch (shown) {
    case 1: content = <NowPlayingTab />; break;
    case 2: content = <UsersSection />; break;
    case 3: content = <LibrariesSection />; break;
    case 4: content = <PlaybackSection />; break;
    case 5: content = <DevicesTab />; break;
    case 6: content = <ActivityTab />; break;
    case 7: content = <TasksSection />; break;
    case 8: content = <PluginsSection />; break;
    case 9: content = <ServerSettingsSection />; break;
    case 10: content = <NetworkSection />; break;
    case 11: content = <ApiKeysSection />; break;
    case 12: content = <LogsSection />; break;
    case 13: content = <BackupsSection />; break;
    case 14: content = torvia ? <TorviaTab t={torvia} part={torviaPart} reload={() => setTorviaReload(r => r + 1)} /> : null; break;
    default: content = <OverviewSection go={go} hasTorvia={!!torvia} openTorvia={i => { setTorviaPart(i); setTab(14); }} />;
  }

  return (
    <ActiveCtx.Provider value={active}>
      <OverlayCtx.Provider value={store}>
        <View style={{ flex: 1 }}>
          <TopNav selected={{ kind: 'Settings' }} />
          <View style={{ flex: 1, flexDirection: 'row' }}>
            {/* The side menu */}
            <View
              style={{
                marginLeft: dp(SIDE), marginTop: dp(4), marginBottom: dp(16), width: dp(216), borderRadius: dp(22), overflow: 'hidden',
                backgroundColor: '#FFFFFF14', borderWidth: dp(1), borderColor: Fixed.stroke,
              }}
            >
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: dp(10), rowGap: dp(2) }}>
                <Text style={[NovaType.Caption, { color: P.textFaint, marginLeft: dp(12), marginTop: dp(6), marginBottom: dp(8) }]}>DASHBOARD</Text>
                {sections.map(sec => (
                  <React.Fragment key={sec.id}>
                    <SideItem sec={sec} selected={shown === sec.id} first={sec.id === shown}
                      onPress={() => {
                        if (sec.id === 14) setTorviaPart(0);
                        setTab(sec.id);
                      }} />
                    {sec.id === 14
                      ? TORVIA_PARTS.map((name, i) => i === 0 ? null : (
                        <SideSubItem key={name} name={name} selected={shown === 14 && torviaPart === i}
                          onPress={() => {
                            setTorviaPart(i);
                            setTab(14);
                          }} />
                      ))
                      : null}
                  </React.Fragment>
                ))}
              </ScrollView>
            </View>
            <View style={{ width: dp(16) }} />
            <View style={{ flex: 1 }}>{content}</View>
          </View>
          <OverlayHost store={store} />
        </View>
      </OverlayCtx.Provider>
    </ActiveCtx.Provider>
  );
}

function SideItem({ sec, selected, first, onPress }: { sec: DashSection; selected: boolean; first: boolean; onPress: () => void }) {
  const P = usePalette();
  return (
    <FocusSurface onPress={onPress} radius={14} focusedScale={1.02} borderWidth={0} glow={false} hasTVPreferredFocus={first}>
      {focused => (
        <View
          style={{
            flexDirection: 'row', alignItems: 'center', paddingHorizontal: dp(12), paddingVertical: dp(10),
            backgroundColor: selected ? alpha(P.accent, 0.18) : focused ? '#FFFFFF1F' : undefined,
          }}
        >
          <Icon name={sec.icon} size={20} color={selected ? P.accent : P.textDim} />
          <View style={{ width: dp(12) }} />
          <Text numberOfLines={1} style={[NovaType.Button, { fontSize: sp(14), color: selected ? P.text : P.textDim }]}>{sec.title}</Text>
        </View>
      )}
    </FocusSurface>
  );
}

/** One of Torvia's parts, under Torvia in the menu */
function SideSubItem({ name, selected, onPress }: { name: string; selected: boolean; onPress: () => void }) {
  const P = usePalette();
  return (
    <FocusSurface onPress={onPress} radius={12} focusedScale={1.02} borderWidth={0} glow={false}>
      {focused => (
        <Text numberOfLines={1}
          style={[NovaType.Label, {
            fontSize: sp(13), color: selected ? P.accent : P.textDim, paddingLeft: dp(44), paddingRight: dp(10), paddingVertical: dp(7),
            backgroundColor: focused ? '#FFFFFF1F' : undefined,
          }]}>
          {name}
        </Text>
      )}
    </FocusSurface>
  );
}

// ---------- Shared bits ----------

/** Loads (and with [every], keeps loading) while the page is on screen */
function useLoad<T>(load: () => Promise<T>, deps: unknown[], every?: (d: T | null) => number | null) {
  const active = useContext(ActiveCtx);
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const has = useRef<T | null>(null);
  useEffect(() => {
    if (!active) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const run = () => {
      load()
        .then(d => {
          if (!live) return;
          has.current = d;
          setData(d);
          setError(null);
        })
        .catch(e => {
          if (live && has.current === null) setError(errText(e));
        })
        .finally(() => {
          if (!live || !every) return;
          const ms = every(has.current);
          if (ms) timer = setTimeout(run, ms);
        });
    };
    run();
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, tick, ...deps]);
  return { data, error, reload: () => setTick(t => t + 1), setData };
}

/** Shows what an action did: a running spinner, then a green or red line */
function useStatus() {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Notice>(null);
  const busyRef = useRef(false);
  const act = (okText: string | null, block: () => Promise<unknown>, after?: () => void) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    block()
      .then(() => {
        setNote(okText ? { text: okText, ok: true } : null);
        try {
          after?.();
        } catch {
          // ignore
        }
      })
      .catch(e => setNote({ text: errText(e, "It didn't work."), ok: false }))
      .finally(() => {
        busyRef.current = false;
        setBusy(false);
      });
  };
  return { busy, note, setNote, setBusy, act };
}
type Status = ReturnType<typeof useStatus>;

function StatusLine({ st }: { st: Status }) {
  const P = usePalette();
  return (
    <>
      {st.busy ? (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <NovaLoader size={40} />
          <Text style={[NovaType.Label, { color: P.textDim }]}>Working…</Text>
        </View>
      ) : null}
      <Note notice={st.note} />
    </>
  );
}

function Panel({ children, style }: { children: ReactNode; style?: object }) {
  return (
    <View style={[{ borderRadius: dp(18), backgroundColor: Fixed.white10, borderWidth: dp(1), borderColor: Fixed.stroke, padding: dp(16) }, style]}>
      {children}
    </View>
  );
}

/** A card that the TV remote can land on (so long lists scroll), but that does nothing when pressed */
function FocusCard({ children }: { children: ReactNode }) {
  return (
    <FocusSurface onPress={() => {}} radius={18} focusedScale={1.01} glow={false}>
      {focused => <View style={{ padding: dp(16), backgroundColor: focused ? '#FFFFFF26' : Fixed.white10 }}>{children}</View>}
    </FocusSurface>
  );
}

function Label({ text }: { text: string }) {
  const P = usePalette();
  return <Text style={[NovaType.Caption, { color: P.textFaint, marginLeft: dp(4), marginTop: dp(8), marginBottom: dp(2) }]}>{text.toUpperCase()}</Text>;
}

function Note({ notice }: { notice: Notice }) {
  const P = usePalette();
  if (!notice || !notice.text.trim()) return null;
  return <Text style={[NovaType.Body, { color: notice.ok ? P.accent : Fixed.rose, paddingHorizontal: dp(4), paddingVertical: dp(4) }]}>{notice.text}</Text>;
}

function Hint({ text, faint = false }: { text: string; faint?: boolean }) {
  const P = usePalette();
  return <Text style={[NovaType.Label, faint ? { fontSize: sp(12) } : null, { color: faint ? P.textFaint : P.textDim, marginLeft: dp(4) }]}>{text}</Text>;
}

/** Buttons side by side; they continue on the next line when there isn't room */
function Buttons({ gap = 10, children }: { gap?: number; children: ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: dp(gap), rowGap: dp(gap), alignItems: 'center' }}>{children}</View>;
}

function Badge({ text, color }: { text: string; color: string }) {
  return (
    <View style={{ borderRadius: dp(6), backgroundColor: alpha(color, 0.14), paddingHorizontal: dp(7), paddingVertical: dp(2), alignSelf: 'center' }}>
      <Text style={[NovaType.Caption, { fontSize: sp(10), color }]}>{text.toUpperCase()}</Text>
    </View>
  );
}

function KeyValue({ k, v, color }: { k: string; v: string; color?: string }) {
  const P = usePalette();
  return (
    <View style={{ flexDirection: 'row', paddingVertical: dp(3) }}>
      <Text style={[NovaType.Label, { color: P.textDim, flex: 1 }]}>{k}</Text>
      <Text style={[NovaType.Button, { color: color ?? P.text }]}>{v}</Text>
    </View>
  );
}

function Loading() {
  return <NovaLoader size={56} />;
}

/** A section's title, a short line about it, and its buttons on the right */
function SectionTop({ title, sub, children }: { title: string; sub: string; children?: ReactNode }) {
  const P = usePalette();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: dp(4), paddingRight: dp(SIDE), paddingBottom: dp(10) }}>
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={[NovaType.Title, { fontSize: sp(22), color: P.text }]}>{title}</Text>
        <Text numberOfLines={2} style={[NovaType.Label, { color: P.textDim }]}>{sub}</Text>
      </View>
      {children ? <View style={{ marginLeft: dp(12), flexDirection: 'row', columnGap: dp(10), alignItems: 'center' }}>{children}</View> : null}
    </View>
  );
}

/** A scrolling column for a section's content */
function SectionBody({ children }: { children: ReactNode }) {
  return (
    <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }}
      contentContainerStyle={{ paddingLeft: dp(4), paddingTop: dp(2), paddingRight: dp(SIDE), paddingBottom: dp(60), rowGap: dp(12) }}>
      {children}
    </ScrollView>
  );
}

function Section({ title, sub, actions, children }: { title: string; sub: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <View style={{ flex: 1 }}>
      <SectionTop title={title} sub={sub}>{actions}</SectionTop>
      <SectionBody>{children}</SectionBody>
    </View>
  );
}

function SmallIconButton({ icon, onPress }: { icon: IconName; onPress: () => void }) {
  const P = usePalette();
  return (
    <FocusSurface onPress={onPress} radius={12} focusedScale={1.1} borderWidth={0} glow={false}>
      {focused => (
        <View style={{ width: dp(40), height: dp(40), alignItems: 'center', justifyContent: 'center', backgroundColor: focused ? P.focus : undefined }}>
          <Icon name={icon} size={20} color={focused ? P.onFocus : P.textDim} />
        </View>
      )}
    </FocusSurface>
  );
}

/** A setting with a switch */
function ToggleRow({ title, desc = '', checked, onChange }: { title: string; desc?: string; checked: boolean; onChange: (v: boolean) => void }) {
  const P = usePalette();
  return (
    <FocusSurface onPress={() => onChange(!checked)} radius={14} focusedScale={1.01} borderWidth={0} glow={false}>
      {focused => (
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: dp(14), paddingVertical: dp(11), backgroundColor: focused ? '#FFFFFF22' : '#FFFFFF0F' }}>
          <View style={{ flex: 1 }}>
            <Text style={[NovaType.Button, { color: P.text }]}>{title}</Text>
            {desc ? <Text style={[NovaType.Label, { fontSize: sp(12), color: P.textDim }]}>{desc}</Text> : null}
          </View>
          <View style={{ width: dp(12) }} />
          <Switch on={checked} />
        </View>
      )}
    </FocusSurface>
  );
}

function Switch({ on }: { on: boolean }) {
  const P = usePalette();
  return (
    <View style={{ width: dp(44), height: dp(26), borderRadius: dp(13), backgroundColor: on ? P.accent : '#FFFFFF40' }}>
      <View style={{ marginLeft: dp(on ? 21 : 3), marginTop: dp(3), width: dp(20), height: dp(20), borderRadius: dp(10), backgroundColor: '#FFFFFF' }} />
    </View>
  );
}

function RowBox({ children }: { children: ReactNode }) {
  return <View style={{ borderRadius: dp(14), backgroundColor: '#FFFFFF0F', paddingHorizontal: dp(14), paddingVertical: dp(11) }}>{children}</View>;
}

/** A setting with a few choices (chips) */
function ChoiceRow({ title, desc = '', options, value, onChange }: {
  title: string; desc?: string; options: Array<[string, string]>; value: string; onChange: (v: string) => void;
}) {
  const P = usePalette();
  return (
    <RowBox>
      <Text style={[NovaType.Button, { color: P.text }]}>{title}</Text>
      {desc ? <Text style={[NovaType.Label, { fontSize: sp(12), color: P.textDim }]}>{desc}</Text> : null}
      <View style={{ height: dp(8) }} />
      <Buttons gap={8}>
        {options.map(([k, label]) => <SortChip key={k + label} text={label} selected={k === value} onPress={() => onChange(k)} />)}
      </Buttons>
    </RowBox>
  );
}

/** A number setting with − and + */
function NumberRow({ title, desc = '', value, step, min, max, show = v => String(v), onChange }: {
  title: string; desc?: string; value: number; step: number; min: number; max: number; show?: (v: number) => string; onChange: (v: number) => void;
}) {
  const P = usePalette();
  const clamp = (v: number) => Math.max(min, Math.min(max, v));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: dp(14), backgroundColor: '#FFFFFF0F', paddingLeft: dp(14), paddingRight: dp(6), paddingVertical: dp(8) }}>
      <View style={{ flex: 1 }}>
        <Text style={[NovaType.Button, { color: P.text }]}>{title}</Text>
        {desc ? <Text style={[NovaType.Label, { fontSize: sp(12), color: P.textDim }]}>{desc}</Text> : null}
      </View>
      <SmallIconButton icon="remove" onPress={() => onChange(clamp(value - step))} />
      <Text style={[NovaType.Button, { color: P.accent, minWidth: dp(70), textAlign: 'center' }]}>{show(value)}</Text>
      <SmallIconButton icon="add" onPress={() => onChange(clamp(value + step))} />
    </View>
  );
}

/** A text setting */
function TextRow({ title, value, placeholder = '', password = false, onChange }: {
  title: string; value: string; placeholder?: string; password?: boolean; onChange: (v: string) => void;
}) {
  return <NovaTextField value={value} onChangeText={onChange} label={title} placeholder={placeholder} password={password} returnKeyType="done" />;
}

/** A port number, typed (one step at a time would take thousands of presses) */
function PortRow({ title, value, onChange }: { title: string; value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  const port = (s: string) => {
    const n = Number(s);
    return s && Number.isInteger(n) && n >= 1 && n <= 65535 ? n : null;
  };
  useEffect(() => {
    if (port(text) !== null && port(text) !== value) setText(String(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <NovaTextField value={text} label={title} returnKeyType="done"
      onChangeText={s => {
        const d = s.replace(/[^0-9]/g, '').slice(0, 5);
        setText(d);
        const p = port(d);
        if (p !== null) onChange(p);
      }} />
  );
}

/**
 * A big text box (custom CSS, the login message). A card to land on first: OK starts typing,
 * Back stops, so the remote never gets stuck in it.
 */
function LongTextRow({ title, value, mono = false, onChange }: { title: string; value: string; mono?: boolean; onChange: (v: string) => void }) {
  const P = usePalette();
  const [typing, setTyping] = useState(false);
  const input = useRef<TextInput>(null);
  useBack(typing, () => setTyping(false));
  useEffect(() => {
    if (!typing) return;
    const t = setTimeout(() => input.current?.focus(), 60);
    return () => clearTimeout(t);
  }, [typing]);
  const style = [mono ? NovaType.Label : NovaType.Body, mono ? { fontSize: sp(13) } : null, { color: P.text }];
  return (
    <View>
      <Text style={[NovaType.Caption, { color: P.textFaint }]}>{title.toUpperCase()}</Text>
      <View style={{ height: dp(8) }} />
      {!typing ? (
        <FocusSurface onPress={() => setTyping(true)} radius={14} focusedScale={1.01} glow={false}>
          {focused => (
            <View style={{ padding: dp(14), backgroundColor: focused ? '#FFFFFF26' : Fixed.white10 }}>
              <Text raw={!!value} numberOfLines={6} style={[style, !value ? { color: P.textFaint } : null]}>{value || 'Empty'}</Text>
              {focused ? <Text style={[NovaType.Label, { color: P.textFaint, marginTop: dp(6) }]}>OK to type</Text> : null}
            </View>
          )}
        </FocusSurface>
      ) : (
        <TextInput
          ref={input}
          value={value}
          onChangeText={onChange}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          onBlur={() => setTyping(false)}
          style={[style, {
            minHeight: dp(120), maxHeight: dp(300), borderRadius: dp(14), backgroundColor: Fixed.white10, borderWidth: dp(1),
            borderColor: P.accent, padding: dp(14), textAlignVertical: 'top',
          }]}
        />
      )}
    </View>
  );
}

/** A setting that opens a list to choose from */
function PickRow({ title, desc = '', value, onPress }: { title: string; desc?: string; value: string; onPress: () => void }) {
  const P = usePalette();
  return (
    <FocusSurface onPress={onPress} radius={14} focusedScale={1.01} borderWidth={0} glow={false}>
      {focused => (
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: dp(14), paddingVertical: dp(11), backgroundColor: focused ? '#FFFFFF22' : '#FFFFFF0F' }}>
          <View style={{ flex: 1 }}>
            <Text style={[NovaType.Button, { color: P.text }]}>{title}</Text>
            {desc ? <Text style={[NovaType.Label, { fontSize: sp(12), color: P.textDim }]}>{desc}</Text> : null}
          </View>
          <View style={{ width: dp(12) }} />
          <Text numberOfLines={1} style={[NovaType.Button, { color: P.accent, maxWidth: dp(220) }]}>{value}</Text>
          <Icon name="chevron_right" size={22} color={P.textDim} />
        </View>
      )}
    </FocusSurface>
  );
}

/** Sources in order of priority: a switch for each, and arrows to move one up or down */
function ProviderList({ title, desc = '', list, onToggle, onMove }: {
  title: string; desc?: string; list: LibProvider[]; onToggle?: (name: string) => void; onMove?: (name: string, by: number) => void;
}) {
  const P = usePalette();
  if (!list.length) return null;
  return (
    <RowBox>
      <Text style={[NovaType.Button, { color: P.text }]}>{title}</Text>
      {desc ? <Text style={[NovaType.Label, { fontSize: sp(12), color: P.textDim }]}>{desc}</Text> : null}
      <View style={{ height: dp(6) }} />
      {list.map((p, i) => (
        <View key={p.name} style={{ flexDirection: 'row', alignItems: 'center' }}>
          {onMove && list.length > 1 ? <Text style={[NovaType.Label, { color: P.textFaint, width: dp(22) }]}>{i + 1}</Text> : null}
          <Text raw style={[NovaType.Label, { color: p.on ? P.text : P.textFaint, flex: 1, paddingVertical: dp(9) }]}>{p.name}</Text>
          {onMove && list.length > 1 ? (
            <>
              {i > 0 ? <SmallIconButton icon="arrow_upward" onPress={() => onMove(p.name, -1)} /> : null}
              {i < list.length - 1 ? <SmallIconButton icon="arrow_downward" onPress={() => onMove(p.name, 1)} /> : null}
              <View style={{ width: dp(8) }} />
            </>
          ) : null}
          {onToggle ? (
            <FocusSurface onPress={() => onToggle(p.name)} radius={13} focusedScale={1.06} borderWidth={0} glow={false}>
              {() => <Switch on={p.on} />}
            </FocusSurface>
          ) : null}
        </View>
      ))}
    </RowBox>
  );
}

function RenameDialog({ current, title = 'Rename', hint = '', onDismiss, onSave }: {
  current: string; title?: string; hint?: string; onDismiss: () => void; onSave: (name: string) => void;
}) {
  const P = usePalette();
  const [name, setName] = useState(current);
  return (
    <Overlay>
      <DialogFrame onDismiss={onDismiss}>
        <Text style={[NovaType.Title, { color: P.text }]}>{title}</Text>
        {hint ? <Text style={[NovaType.Label, { color: P.textDim, marginTop: dp(6) }]}>{hint}</Text> : null}
        <View style={{ height: dp(14) }} />
        <NovaTextField value={name} onChangeText={v => setName(v.slice(0, 60))} label="Name" icon="edit" returnKeyType="done" hasTVPreferredFocus onSubmit={() => onSave(name)} />
        <View style={{ height: dp(18) }} />
        <Buttons gap={12}>
          <NovaButton text="Save" icon="edit" primary onPress={() => onSave(name)} />
          <NovaButton text="Cancel" onPress={onDismiss} />
        </Buttons>
      </DialogFrame>
    </Overlay>
  );
}

interface PickRequest { title: string; options: Array<[string, string]>; chosen: string[]; many: boolean; onPick: (v: string[]) => void }

/** A long list to choose from (languages, countries), with a search box */
function PickDialog({ r, onDismiss }: { r: PickRequest; onDismiss: () => void }) {
  const P = usePalette();
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState(r.chosen);
  const q = query.trim().toLowerCase();
  const list = r.options
    .filter(([v, l]) => l.toLowerCase().includes(q) || v.toLowerCase() === q)
    .sort((a, b) => Number(r.chosen.includes(b[0])) - Number(r.chosen.includes(a[0])));
  return (
    <Overlay>
      <DialogFrame onDismiss={onDismiss}>
        <Text style={[NovaType.Title, { color: P.text }]}>{r.title}</Text>
        <View style={{ height: dp(12) }} />
        <NovaTextField value={query} onChangeText={setQuery} label="Search" icon="search" returnKeyType="done" hasTVPreferredFocus />
        <View style={{ height: dp(10) }} />
        <ScrollView style={{ maxHeight: SCREEN_H * 0.38 }} contentContainerStyle={{ rowGap: dp(4) }}>
          {list.map(([value, label]) => {
            const on = chosen.includes(value);
            return (
              <FocusSurface key={value || '-'} radius={10} focusedScale={1} borderWidth={0} glow={false}
                onPress={() => {
                  if (r.many) setChosen(c => (on ? c.filter(x => x !== value) : [...c, value]));
                  else {
                    r.onPick([value]);
                    onDismiss();
                  }
                }}>
                {f => (
                  <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: dp(12), paddingVertical: dp(9), backgroundColor: f ? '#FFFFFF22' : '#FFFFFF0F' }}>
                    <Text numberOfLines={1} style={[NovaType.Label, { color: on ? P.accent : P.text, flex: 1 }]}>{label}</Text>
                    {on ? <Icon name="check" size={18} color={P.accent} /> : null}
                  </View>
                )}
              </FocusSurface>
            );
          })}
        </ScrollView>
        <View style={{ height: dp(16) }} />
        <Buttons gap={12}>
          {r.many ? <NovaButton text={`Use these (${chosen.length})`} icon="check" primary onPress={() => { r.onPick(chosen); onDismiss(); }} /> : null}
          <NovaButton text="Cancel" onPress={onDismiss} />
        </Buttons>
      </DialogFrame>
    </Overlay>
  );
}

/** Browse the server's own disks to choose a folder */
function FolderPicker({ title, onDismiss, onPick }: { title: string; onDismiss: () => void; onPick: (p: string) => void }) {
  const P = usePalette();
  const [path, setPath] = useState<string | null>(null);
  const [entries, setEntries] = useState<DirEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  useEffect(() => {
    let live = true;
    setEntries(null);
    setError(null);
    full.browse(path)
      .then(e => live && setEntries(e))
      .catch(e => live && setError(errText(e)));
    setTyped(path ?? '');
    return () => {
      live = false;
    };
  }, [path]);
  return (
    <Overlay>
      <DialogFrame onDismiss={onDismiss}>
        <Text style={[NovaType.Title, { color: P.text }]}>{title}</Text>
        <Text style={[NovaType.Label, { color: P.textDim }]}>Folders on the server's own disk</Text>
        <View style={{ height: dp(12) }} />
        <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}>
            <NovaTextField value={typed} onChangeText={setTyped} label="Path" icon="folder" returnKeyType="done" onSubmit={() => setPath(typed.trim() || null)} />
          </View>
          <View style={{ width: dp(10) }} />
          <NovaButton text="Up" icon="arrow_upward" onPress={() => {
            if (!path) return;
            full.parentPath(path).then(setPath);
          }} />
        </View>
        <View style={{ height: dp(10) }} />
        <ScrollView style={{ maxHeight: SCREEN_H * 0.38 }} contentContainerStyle={{ rowGap: dp(4) }}>
          {error ? <Note notice={{ text: error, ok: false }} />
            : !entries ? <NovaLoader size={44} />
            : !entries.length ? <Text style={[NovaType.Label, { color: P.textDim }]}>No folders inside</Text>
            : entries.map((d, i) => (
              <FocusSurface key={d.path} onPress={() => setPath(d.path)} radius={10} focusedScale={1.01} borderWidth={0} glow={false} hasTVPreferredFocus={i === 0}>
                {f => (
                  <View style={{ flexDirection: 'row', alignItems: 'center', padding: dp(10), backgroundColor: f ? '#FFFFFF22' : '#FFFFFF0F' }}>
                    <Icon name="folder" size={18} color={P.accent} />
                    <View style={{ width: dp(10) }} />
                    <Text raw numberOfLines={1} style={[NovaType.Label, { color: P.text }]}>{d.name}</Text>
                  </View>
                )}
              </FocusSurface>
            ))}
        </ScrollView>
        <View style={{ height: dp(16) }} />
        <Buttons gap={12}>
          <NovaButton text="Use this folder" icon="check" primary onPress={() => {
            const p = typed.trim();
            if (p) onPick(p);
          }} />
          <NovaButton text="Cancel" onPress={onDismiss} />
        </Buttons>
      </DialogFrame>
    </Overlay>
  );
}

/** Lets another device sign in: type the code it shows */
function QuickConnectDialog({ onDismiss }: { onDismiss: () => void }) {
  const P = usePalette();
  const [code, setCode] = useState('');
  const [users, setUsers] = useState<ServerUser[]>([]);
  const [who, setWho] = useState<string | null>(prefs.userId);
  const st = useStatus();
  useEffect(() => {
    admin.users().then(setUsers).catch(() => {});
  }, []);
  const go = () => {
    const c = code.trim();
    if (c.length < 4) {
      st.setNote({ text: 'Type the code shown on the other device.', ok: false });
      return;
    }
    st.act('Done. The other device is signing in now.', () => full.authorizeQuickConnect(c, who), () => setCode(''));
  };
  return (
    <Overlay>
      <DialogFrame onDismiss={onDismiss}>
        <Text style={[NovaType.Title, { color: P.text }]}>Quick Connect</Text>
        <Text style={[NovaType.Label, { color: P.textDim, marginTop: dp(6) }]}>
          On the TV or other device, choose Quick Connect on the sign-in screen. Type the code it shows here.
        </Text>
        <View style={{ height: dp(14) }} />
        <NovaTextField value={code} onChangeText={v => setCode(v.replace(/[^a-z0-9]/gi, '').slice(0, 10).toUpperCase())} label="Code"
          placeholder="123456" icon="qr_code" returnKeyType="done" hasTVPreferredFocus onSubmit={go} />
        {users.length > 1 ? (
          <>
            <View style={{ height: dp(12) }} />
            <Text style={[NovaType.Caption, { color: P.textFaint }]}>SIGN IN AS</Text>
            <View style={{ height: dp(6) }} />
            <Buttons gap={8}>
              {users.map(u => <SortChip key={u.id} text={u.name} selected={!!who && sameId(u.id, who)} onPress={() => setWho(u.id)} />)}
            </Buttons>
          </>
        ) : null}
        <View style={{ height: dp(18) }} />
        <Buttons gap={12}>
          <NovaButton text="Sign in" icon="login" primary onPress={go} />
          <NovaButton text="Close" onPress={onDismiss} />
        </Buttons>
        <StatusLine st={st} />
      </DialogFrame>
    </Overlay>
  );
}

function deviceIcon(app: string, device: string): IconName {
  const t = `${app} ${device}`.toLowerCase();
  if (['tv', 'fire', 'shield', 'chromecast', 'roku', 'kodi', 'vega'].some(x => t.includes(x))) return 'tv';
  if (['android', 'ios', 'iphone', 'phone', 'mobile', 'sm-', 'pixel'].some(x => t.includes(x))) return 'phone_android';
  if (['web', 'chrome', 'firefox', 'edge', 'safari', 'windows', 'mac', 'desktop'].some(x => t.includes(x))) return 'computer';
  return 'devices';
}

function List({ gap, children }: { gap: number; children: ReactNode }) {
  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingLeft: dp(4), paddingRight: dp(SIDE), paddingTop: dp(6), paddingBottom: dp(80), rowGap: dp(gap) }}>
      {children}
    </ScrollView>
  );
}

// ---------------------------------------------------------------- Server settings pages

/** Reading and changing one settings page (changes are kept until Save) */
class Cfg {
  constructor(readonly o: any, private readonly changed: () => void) {}
  bool(k: string) {
    return !!this.o[k];
  }
  int(k: string, d = 0) {
    const n = Number(this.o[k]);
    return this.o[k] === undefined || this.o[k] === null || !isFinite(n) ? d : Math.trunc(n);
  }
  str(k: string) {
    const v = this.o[k];
    return v === null || v === undefined ? '' : String(v);
  }
  list(k: string) {
    return Array.isArray(this.o[k]) ? this.o[k].join(', ') : '';
  }
  has(k: string) {
    return Object.prototype.hasOwnProperty.call(this.o, k);
  }
  set(k: string, v: unknown) {
    this.o[k] = v;
    this.changed();
  }
  setList(k: string, text: string) {
    this.o[k] = text.split(',').map(x => x.trim()).filter(x => x);
    this.changed();
  }
}

/**
 * A page of server settings: loads them, lets the rows change a copy, and saves it with one button.
 * [name]: "" = main settings, or "encoding", "network", "branding".
 */
function ConfigPanel({ name, title, sub, note, rows }: { name: string; title: string; sub: string; note?: string; rows: (c: Cfg) => ReactNode }) {
  const P = usePalette();
  const st = useStatus();
  const [cfg, setCfg] = useState<any>(null);
  const [original, setOriginal] = useState('');
  const [, setVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true;
    full.config(name)
      .then(c => {
        if (!live) return;
        setCfg(c);
        setOriginal(JSON.stringify(c));
        setError(null);
      })
      .catch(e => live && setError(errText(e)));
    return () => {
      live = false;
    };
  }, [name, reload]);
  const c = cfg ? new Cfg(cfg, () => setVersion(v => v + 1)) : null;
  const dirty = !!cfg && JSON.stringify(cfg) !== original;
  return (
    <Panel>
      <Text style={[NovaType.Section, { color: P.text }]}>{title}</Text>
      {sub ? <Text style={[NovaType.Label, { color: P.textDim }]}>{sub}</Text> : null}
      {note ? <Text style={[NovaType.Label, { color: Fixed.gold, marginTop: dp(4) }]}>{note}</Text> : null}
      <View style={{ height: dp(12) }} />
      {error && !c ? <Note notice={{ text: error, ok: false }} />
        : !c ? <NovaLoader size={48} />
        : (
          <>
            <View style={{ rowGap: dp(8) }}>{rows(c)}</View>
            <View style={{ height: dp(14) }} />
            <Buttons gap={12}>
              <NovaButton text={dirty ? 'Save changes' : 'Saved'} icon="save" primary={dirty}
                onPress={() => dirty && st.act('Saved.', () => full.saveConfig(name, cfg), () => setReload(r => r + 1))} />
              {dirty ? <NovaButton text="Undo changes" icon="undo" onPress={() => { setReload(r => r + 1); st.setNote(null); }} /> : null}
            </Buttons>
            <StatusLine st={st} />
          </>
        )}
    </Panel>
  );
}

// ---------------------------------------------------------------- Overview

function OverviewSection({ go, hasTorvia, openTorvia }: { go: (id: number) => void; hasTorvia: boolean; openTorvia: (part: number) => void }) {
  const P = usePalette();
  const st = useStatus();
  const [confirm, setConfirm] = useState<'restart' | 'shutdown' | null>(null);
  const [quickConnect, setQuickConnect] = useState(false);
  const { data, error } = useLoad(async () => {
    const info = await full.info();
    const [u, l, w, running] = await Promise.all([
      full.users().then(x => x.length).catch(() => 0),
      full.libraries().then(x => x.length).catch(() => 0),
      admin.nowPlaying().then(x => x.length).catch(() => 0),
      full.tasks().then(x => x.filter(t => t.state === 'Running')).catch(() => [] as SchedTask[]),
    ]);
    return { info, counts: [u, l, w] as const, running };
  }, [], () => 10000);
  const i: ServerInfo | undefined = data?.info;
  return (
    <View style={{ flex: 1 }}>
      <Section title="Overview" sub="Your server at a glance">
        {!i ? (error ? <Note notice={{ text: error, ok: false }} /> : <Loading />) : (
          <>
            <Panel>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ width: dp(54), height: dp(54), borderRadius: dp(16), overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: P.accent,
                  experimental_backgroundImage: grad(`linear-gradient(135deg, ${P.accent} 0%, ${P.accent2} 100%)`) }}>
                  <Icon name="dns" size={28} color={P.onFocus} />
                </View>
                <View style={{ width: dp(16) }} />
                <View style={{ flex: 1 }}>
                  <Text style={[NovaType.Title, { fontSize: sp(24), color: P.text }]}>{i.name || 'Jellyfin server'}</Text>
                  <Text style={[NovaType.Label, { color: P.textDim }]}>{`Jellyfin ${i.version}` + (i.os ? ` · ${i.os}` : '')}</Text>
                  <Text style={[NovaType.Label, { color: P.textFaint }]}>{api.server.replace(/^\w+:\/\//, '')}</Text>
                </View>
              </View>
              {i.pendingRestart ? (
                <>
                  <View style={{ height: dp(12) }} />
                  <RestartNote text="The server needs a restart to finish an update or a change." onRestart={() => setConfirm('restart')} />
                </>
              ) : null}
            </Panel>
            {data ? (
              <View style={{ flexDirection: 'row', columnGap: dp(12) }}>
                <StatTile label="Watching now" value={String(data.counts[2])} icon="play_circle_outline" onPress={() => go(1)} />
                <StatTile label="Users" value={String(data.counts[0])} icon="people" onPress={() => go(2)} />
                <StatTile label="Libraries" value={String(data.counts[1])} icon="video_library" onPress={() => go(3)} />
              </View>
            ) : null}
            {hasTorvia ? <TorviaCard open={openTorvia} /> : null}
            <Label text="Quick actions" />
            <Buttons>
              <NovaButton text="Scan all libraries" icon="refresh" primary
                onPress={() => st.act('Scanning started. New titles show up in a few minutes.', () => full.scanAll())} />
              <NovaButton text="Sign in a device (Quick Connect)" icon="qr_code" onPress={() => setQuickConnect(true)} />
              <NovaButton text="Restart server" icon="restart_alt" onPress={() => setConfirm('restart')} />
              <NovaButton text="Shut down server" icon="power_settings_new" onPress={() => setConfirm('shutdown')} />
            </Buttons>
            <StatusLine st={st} />
            {data && data.running.length ? (
              <>
                <Label text="Running now" />
                <Panel>
                  {data.running.map(t => (
                    <View key={t.id} style={{ marginBottom: dp(10) }}>
                      <Text style={[NovaType.Button, { color: P.text }]}>{t.name}</Text>
                      <View style={{ height: dp(6) }} />
                      <ProgressBar progress={t.progress / 100} height={5} />
                    </View>
                  ))}
                </Panel>
              </>
            ) : null}
            <Label text="Where things are on the server" />
            <FocusCard>
              {([['Program data', i.programData], ['Cache', i.cachePath], ['Logs', i.logPath], ['Local address', i.localAddress]] as const)
                .filter(x => x[1])
                .map(([k, v]) => (
                  <View key={k} style={{ flexDirection: 'row', paddingVertical: dp(3) }}>
                    <Text style={[NovaType.Label, { color: P.textFaint, width: dp(110) }]}>{k}</Text>
                    <Text style={[NovaType.Label, { color: P.text, flex: 1 }]}>{v}</Text>
                  </View>
                ))}
            </FocusCard>
          </>
        )}
      </Section>
      {confirm === 'restart' ? (
        <Ask title="Restart the server?" body="Playback stops for everyone for about a minute while the server restarts." confirmText="Restart" icon="restart_alt"
          onConfirm={() => { setConfirm(null); st.act("The server is restarting. It's back in about a minute.", () => admin.restart()); }}
          onDismiss={() => setConfirm(null)} />
      ) : null}
      {confirm === 'shutdown' ? (
        <Ask title="Shut down the server?" body="Nobody can watch until the server is started again on the machine it runs on." confirmText="Shut down" icon="power_settings_new"
          onConfirm={() => { setConfirm(null); st.act('The server is shutting down.', () => admin.shutdown()); }}
          onDismiss={() => setConfirm(null)} />
      ) : null}
      {quickConnect ? <QuickConnectDialog onDismiss={() => setQuickConnect(false)} /> : null}
    </View>
  );
}

/** "The server needs a restart", with the button for it */
function RestartNote({ text, onRestart }: { text: string; onRestart: () => void }) {
  return (
    <View style={{ borderRadius: dp(12), backgroundColor: alpha(Fixed.gold, 0.14), padding: dp(12) }}>
      <Text style={[NovaType.Label, { color: Fixed.gold }]}>{text}</Text>
      <View style={{ height: dp(10) }} />
      <Buttons><NovaButton text="Restart now" icon="restart_alt" compact onPress={onRestart} /></Buttons>
    </View>
  );
}

/** Torvia on the Overview: the last sync, what it brought in, and the things used most */
function TorviaCard({ open }: { open: (part: number) => void }) {
  const P = usePalette();
  const st = useStatus();
  const [fast, setFast] = useState(0);
  const { data: s } = useLoad(() => torviaSettings.status(), [fast], () => (fast > 0 ? 6000 : 30000));
  const last = objOf(s, 'last');
  const finished = str(last, 'FinishedUtc') || null;
  const good = bool(last, 'Ok');
  const msg = str(last, 'Message');
  return (
    <>
      <Label text="Torvia" />
      <Panel>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Icon name="auto_awesome" size={28} color={P.accent} />
          <View style={{ width: dp(14) }} />
          <View style={{ flex: 1 }}>
            <Text style={[NovaType.Section, { color: P.text }]}>
              {!finished ? 'TorBox library'
                : `${grouped(int(last, 'Movies') ?? 0)} movies · ${grouped(int(last, 'Shows') ?? 0)} shows · ${grouped(int(last, 'Episodes') ?? 0)} episodes`}
            </Text>
            <Text numberOfLines={2} style={[NovaType.Label, { color: finished && !good ? Fixed.rose : P.textDim }]}>
              {!finished ? 'Not synced yet' : (good ? 'Last sync ' : 'The last sync had a problem · ') + ago(finished) + (msg ? ` · ${msg}` : '')}
            </Text>
          </View>
        </View>
        <View style={{ height: dp(12) }} />
        <Buttons>
          <NovaButton text="Sync now" icon="sync" primary compact
            onPress={() => st.act("Sync started. New titles show up when it's done.", () => torviaSettings.sync(), () => setFast(f => f + 1))} />
          {TORVIA_PARTS.map((n, i) => <NovaButton key={n} text={i === 0 ? 'Open Torvia' : n} compact onPress={() => open(i)} />)}
        </Buttons>
        <StatusLine st={st} />
      </Panel>
    </>
  );
}

function StatTile({ label, value, icon, onPress }: { label: string; value: string; icon: IconName; onPress: () => void }) {
  const P = usePalette();
  return (
    <FocusSurface onPress={onPress} radius={18} focusedScale={1.03} glow={false} style={{ flex: 1 }}>
      {focused => (
        <View style={{ padding: dp(14), backgroundColor: focused ? '#FFFFFF26' : Fixed.white10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Icon name={icon} size={24} color={P.accent} />
            <View style={{ width: dp(10) }} />
            <Text numberOfLines={1} style={[NovaType.Title, { fontSize: sp(24), color: P.text }]}>{value}</Text>
          </View>
          <Text numberOfLines={1} style={[NovaType.Label, { color: P.textDim }]}>{label}</Text>
        </View>
      )}
    </FocusSurface>
  );
}

// ---------------------------------------------------------------- Watching now

function NowPlayingTab() {
  // Follows playback live: asks the server again every 5 seconds
  const { data: list, error } = useLoad(() => admin.nowPlaying(), [], () => 5000);
  if (error) return <CenterMessage title="Couldn't load" subtitle={error} />;
  if (!list) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><NovaLoader /></View>;
  if (!list.length) return <CenterMessage title="Nobody is watching right now" subtitle="When someone plays something, it shows here with its progress." />;
  return <List gap={12}>{list.map(p => <NowPlayingCard key={p.sessionId} p={p} />)}</List>;
}

function NowPlayingCard({ p }: { p: NowPlaying }) {
  const P = usePalette();
  return (
    <FocusCard>
      {/* Device and app (like the server's own dashboard) */}
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Icon name={deviceIcon(p.client, p.deviceName)} size={30} color={P.text} />
        <View style={{ width: dp(12) }} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={[NovaType.Section, { color: P.text }]}>{p.deviceName || 'Unknown device'}</Text>
          <Text numberOfLines={1} style={[NovaType.Label, { color: P.textDim }]}>{[p.client, p.version].filter(x => x).join(' ')}</Text>
        </View>
        <View style={{ borderRadius: dp(14), backgroundColor: alpha(P.accent, 0.16), paddingHorizontal: dp(12), paddingVertical: dp(4) }}>
          <Text raw numberOfLines={1} style={[NovaType.Button, { color: P.accent }]}>{p.userName}</Text>
        </View>
      </View>
      <View style={{ height: dp(14) }} />
      {/* What's playing, and the time above the bar */}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <Text raw numberOfLines={2} style={[NovaType.Section, { color: P.text }]}>{p.title}</Text>
          {p.subtitle ? <Text raw numberOfLines={1} style={[NovaType.Label, { color: P.textDim }]}>{p.subtitle}</Text> : null}
        </View>
        <View style={{ width: dp(12) }} />
        <Text style={[NovaType.Button, { color: P.text }]}>
          {formatTime(p.positionMs) + (p.durationMs > 0 ? ' / ' + formatTime(p.durationMs) : '')}
        </Text>
      </View>
      <View style={{ height: dp(8) }} />
      <ProgressBar progress={p.durationMs > 0 ? Math.max(0, Math.min(1, p.positionMs / p.durationMs)) : 0} height={6} />
      <View style={{ height: dp(8) }} />
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Icon name={p.paused ? 'pause' : 'play_arrow'} size={18} color={P.textDim} />
        <View style={{ width: dp(6) }} />
        <Text style={[NovaType.Label, { color: P.textDim }]}>{[p.paused ? 'Paused' : 'Playing', p.method].filter(x => x).join(' · ')}</Text>
      </View>
    </FocusCard>
  );
}

// ---------------------------------------------------------------- Activity

function ActivityTab() {
  const P = usePalette();
  const { data: list, error } = useLoad(() => admin.activity(), [], () => 30000);
  if (error) return <CenterMessage title="Couldn't load" subtitle={error} />;
  if (!list) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><NovaLoader /></View>;
  if (!list.length) return <CenterMessage title="No activity yet" />;
  return (
    <List gap={8}>
      {list.map((a: ActivityEntry, i) => (
        <FocusCard key={i}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
            <View
              style={{
                marginTop: dp(6), width: dp(10), height: dp(10), borderRadius: dp(5),
                backgroundColor: a.severity === 'Error' || a.severity === 'Critical' ? Fixed.rose : a.severity === 'Warning' ? Fixed.gold : P.accent,
              }}
            />
            <View style={{ width: dp(12) }} />
            <View style={{ flex: 1 }}>
              <Text raw numberOfLines={3} style={[NovaType.Body, { color: P.text }]}>{a.name}</Text>
              {a.overview ? <Text raw numberOfLines={2} style={[NovaType.Label, { color: P.textDim }]}>{a.overview}</Text> : null}
            </View>
            <View style={{ width: dp(10) }} />
            <Text numberOfLines={1} style={[NovaType.Label, { fontSize: sp(12), color: P.textFaint }]}>{exact(a.date)}</Text>
          </View>
        </FocusCard>
      ))}
    </List>
  );
}

// ---------------------------------------------------------------- Devices

function DevicesTab() {
  const myId = prefs.deviceId;
  const { data: list, error, reload } = useLoad(() => admin.devices(), []);
  const [notice, setNotice] = useState<Notice>(null);
  const [removing, setRemoving] = useState<DeviceEntry | null>(null);
  const [renaming, setRenaming] = useState<DeviceEntry | null>(null);
  const nameOf = (d: DeviceEntry) => d.customName || d.name;
  return (
    <View style={{ flex: 1 }}>
      {error && !list ? <CenterMessage title="Couldn't load" subtitle={error} />
        : !list ? <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><NovaLoader /></View>
        : (
          <List gap={6}>
            <Note notice={notice} />
            {/* (One device can be listed once for each person who used it) */}
            {list.map((d, i) => <DeviceRow key={d.id + '|' + i} d={d} mine={d.id === myId} onRename={() => setRenaming(d)} onRemove={() => setRemoving(d)} />)}
          </List>
        )}
      {removing ? (
        <Ask
          title={`Remove ${nameOf(removing)}?`}
          body={`This signs ${removing.userName || 'the user'} out on that device. They can sign in again later.`}
          confirmText="Remove"
          onConfirm={() => {
            const d = removing;
            setRemoving(null);
            admin.deleteDevice(d.id)
              .then(() => setNotice({ text: `Removed ${nameOf(d)}.`, ok: true }))
              .catch(e => setNotice({ text: errText(e, "Couldn't remove it."), ok: false }))
              .finally(reload);
          }}
          onDismiss={() => setRemoving(null)}
        />
      ) : null}
      {renaming ? (
        <RenameDialog
          current={nameOf(renaming)}
          title="Rename device"
          hint="The name shown on the server's dashboard. Leave it empty to use the device's own name."
          onDismiss={() => setRenaming(null)}
          onSave={name => {
            const d = renaming;
            setRenaming(null);
            admin.renameDevice(d.id, name)
              .then(() => setNotice({ text: `Renamed to ${name.trim() || d.name}.`, ok: true }))
              .catch(e => setNotice({ text: errText(e, "Couldn't rename it."), ok: false }))
              .finally(reload);
          }}
        />
      ) : null}
    </View>
  );
}

/** One device in a slim row: icon, name, app and who used it when, with small Rename / Remove buttons */
function DeviceRow({ d, mine, onRename, onRemove }: { d: DeviceEntry; mine: boolean; onRename: () => void; onRemove: () => void }) {
  const P = usePalette();
  return (
    <View
      style={{
        flexDirection: 'row', alignItems: 'center', borderRadius: dp(14),
        backgroundColor: mine ? alpha(P.accent, 0.1) : '#FFFFFF14',
        borderWidth: dp(1), borderColor: mine ? alpha(P.accent, 0.35) : Fixed.stroke,
        paddingLeft: dp(12), paddingRight: dp(6), paddingVertical: dp(8),
      }}
    >
      <View style={{ width: dp(36), height: dp(36), borderRadius: dp(10), backgroundColor: '#FFFFFF1F', alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={deviceIcon(d.app, d.name)} size={20} color={mine ? P.accent : P.text} />
      </View>
      <View style={{ width: dp(12) }} />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text numberOfLines={1} style={[NovaType.Button, { color: P.text, flexShrink: 1 }]}>{d.customName || d.name}</Text>
          {mine ? <Text style={[NovaType.Caption, { fontSize: sp(10), color: P.accent, marginLeft: dp(6) }]}>THIS DEVICE</Text> : null}
        </View>
        <Text numberOfLines={1} style={[NovaType.Label, { fontSize: sp(12), color: P.textDim }]}>{[d.app, d.appVersion].filter(x => x).join(' ')}</Text>
        {/* Who used it and when, on its own line so it's never cut off */}
        <Text numberOfLines={1} style={[NovaType.Label, { fontSize: sp(12), color: P.textFaint }]}>
          {[d.userName, exact(d.lastActive)].filter(x => x).join('  ·  ')}
        </Text>
      </View>
      <SmallIconButton icon="edit" onPress={onRename} />
      {/* Signing out the device you're using would sign you out of PHOENIXA */}
      {!mine ? <SmallIconButton icon="delete_outline" onPress={onRemove} /> : null}
    </View>
  );
}

// ---------------------------------------------------------------- Users

function libraryType(t: string | null | undefined) {
  switch (t) {
    case 'movies': return 'Movies';
    case 'tvshows': return 'Shows';
    case 'music': return 'Music';
    case 'musicvideos': return 'Music videos';
    case 'homevideos': return 'Home videos and photos';
    case 'boxsets': return 'Collections';
    case 'books': return 'Books';
    case 'playlists': return 'Playlists';
    case 'livetv': return 'Live TV';
    case null: case undefined: case '': return 'Mixed movies and shows';
    default: return t.charAt(0).toUpperCase() + t.slice(1);
  }
}

function UsersSection() {
  const P = usePalette();
  const st = useStatus();
  const { data: users, error, reload } = useLoad(() => full.users(), []);
  const { data: libs } = useLoad(() => full.libraries(), []);
  const [editing, setEditing] = useState<string | null>(null);
  const [last, setLast] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const u = editing ? users?.find(x => x.id === editing) : undefined;
  if (u) return <UserEditor u={u} libs={libs ?? []} onClose={() => setEditing(null)} onChanged={reload} />;
  return (
    <View style={{ flex: 1 }}>
      <Section title="Users" sub="Who can sign in, and what each person may do"
        actions={<NovaButton text="Add user" icon="person_add" primary onPress={() => setAdding(true)} />}>
        <StatusLine st={st} />
        {!users ? (error ? <Note notice={{ text: error, ok: false }} /> : <Loading />) : users.map(user => (
          <FocusSurface key={user.id} onPress={() => { setEditing(user.id); setLast(user.id); }} radius={16} focusedScale={1.01} glow={false}
            hasTVPreferredFocus={user.id === last}>
            {focused => (
              <View style={{ flexDirection: 'row', alignItems: 'center', padding: dp(12), backgroundColor: focused ? '#FFFFFF26' : '#FFFFFF14' }}>
                <UserAvatar u={user} size={44} />
                <View style={{ width: dp(14) }} />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: dp(8), rowGap: dp(4), alignItems: 'center' }}>
                    <Text raw style={[NovaType.Section, { color: P.text }]}>{user.name}</Text>
                    {user.isAdmin ? <Badge text="Admin" color={Fixed.gold} /> : null}
                    {user.isDisabled ? <Badge text="Disabled" color={Fixed.rose} /> : null}
                    {!user.hasPassword ? <Badge text="No password" color={P.textDim} /> : null}
                  </View>
                  <Text style={[NovaType.Label, { color: P.textDim }]}>{user.lastActive ? `Last seen ${exact(user.lastActive)}` : 'Never signed in'}</Text>
                </View>
                <Icon name="chevron_right" size={24} color={P.textDim} />
              </View>
            )}
          </FocusSurface>
        ))}
      </Section>
      {adding ? (
        <AddUserDialog onDismiss={() => setAdding(false)} onAdd={(name, pass) => {
          setAdding(false);
          st.act(`Added ${name}. Open them to choose what they may do.`, () => full.createUser(name, pass), reload);
        }} />
      ) : null}
    </View>
  );
}

function UserAvatar({ u, size }: { u: AdminUser; size: number }) {
  const P = usePalette();
  return (
    <View style={{ width: dp(size), height: dp(size), borderRadius: dp(size / 2), overflow: 'hidden', backgroundColor: P.accent, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={[size > 60 ? NovaType.Title : NovaType.Section, { color: P.onFocus }]}>{u.name.slice(0, 1).toUpperCase()}</Text>
      {u.imageTag ? (
        <NetImage uri={userImageUrl(api.server, u.id, u.imageTag)}
          style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }} />
      ) : null}
    </View>
  );
}

function AddUserDialog({ onDismiss, onAdd }: { onDismiss: () => void; onAdd: (name: string, pass: string) => void }) {
  const P = usePalette();
  const [name, setName] = useState('');
  const [pass, setPass] = useState('');
  return (
    <Overlay>
      <DialogFrame onDismiss={onDismiss}>
        <Text style={[NovaType.Title, { color: P.text }]}>Add a user</Text>
        <View style={{ height: dp(14) }} />
        <NovaTextField value={name} onChangeText={v => setName(v.slice(0, 60))} label="Name" icon="person" hasTVPreferredFocus />
        <View style={{ height: dp(10) }} />
        <NovaTextField value={pass} onChangeText={setPass} label="Password (optional)" icon="lock" password returnKeyType="done"
          onSubmit={() => name.trim() && onAdd(name, pass)} />
        <View style={{ height: dp(18) }} />
        <Buttons gap={12}>
          <NovaButton text="Add" icon="person_add" primary onPress={() => name.trim() && onAdd(name, pass)} />
          <NovaButton text="Cancel" onPress={onDismiss} />
        </Buttons>
      </DialogFrame>
    </Overlay>
  );
}

const idKey = (id: string) => id.replace(/-/g, '').toLowerCase();

/** One person's rights, password and libraries */
function UserEditor({ u, libs, onClose, onChanged }: { u: AdminUser; libs: VirtualFolder[]; onClose: () => void; onChanged: () => void }) {
  const P = usePalette();
  const st = useStatus();
  const me = sameId(u.id, api.userId ?? '');
  const [policy, setPolicy] = useState<any>(() => JSON.parse(JSON.stringify(u.raw.Policy ?? {})));
  const [original, setOriginal] = useState(() => JSON.stringify(u.raw.Policy ?? {}));
  const [name, setName] = useState(u.name);
  const [newPass, setNewPass] = useState('');
  const [oldPass, setOldPass] = useState('');
  // (Name, picture and password: the answer is shown right there, not at the end of the page)
  const pst = useStatus();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [clearPass, setClearPass] = useState(false);
  useBack(true, onClose);
  const b = (k: string, d = false) => (policy[k] === undefined || policy[k] === null ? d : !!policy[k]);
  const set = (k: string, v: unknown) => setPolicy((p: any) => ({ ...p, [k]: v }));
  const dirty = JSON.stringify(policy) !== original;

  /** After a removed picture: show it here, in the list and (for yourself) at the top of the app */
  const pictureChanged = () => {
    if (me) {
      prefs.userImageTag = null;
      prefs.saveCurrentAsProfile();
    }
    onChanged();
  };

  const chosen = new Set((Array.isArray(policy.EnabledFolders) ? policy.EnabledFolders : []).map((x: string) => idKey(String(x))));
  return (
    <View style={{ flex: 1 }}>
      <Section title={u.name} sub={me ? 'This is you' : 'Rights and settings for this person'}
        actions={<NovaButton text="Back to users" icon="arrow_back" hasTVPreferredFocus onPress={onClose} />}>
        <StatusLine st={st} />
        <Label text="Profile" />
        <Panel>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <UserAvatar u={u} size={88} />
            <View style={{ width: dp(18) }} />
            <View style={{ flex: 1 }}>
              <Text style={[NovaType.Section, { color: P.text }]}>Profile picture</Text>
              <Text style={[NovaType.Label, { color: P.textDim }]}>To choose a new picture, open the Dashboard on your phone.</Text>
              {u.imageTag ? (
                <>
                  <View style={{ height: dp(10) }} />
                  <Buttons>
                    <NovaButton text="Remove picture" icon="delete_outline" compact
                      onPress={() => pst.act('Picture removed.', () => full.removeUserPicture(u.id), pictureChanged)} />
                  </Buttons>
                </>
              ) : null}
            </View>
          </View>
          <View style={{ height: dp(16) }} />
          <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}><TextRow title="Name" value={name} onChange={v => setName(v.slice(0, 60))} /></View>
            <View style={{ width: dp(10) }} />
            <NovaButton text="Rename" icon="edit" onPress={() => {
              if (name.trim() && name !== u.name) pst.act(`Renamed to ${name}.`, () => full.renameUser(u, name), onChanged);
            }} />
          </View>
          <View style={{ height: dp(16) }} />
          {/* (Jellyfin asks for the current one when it's your own, and an admin must have a password) */}
          {me ? (
            <>
              <NovaTextField value={oldPass} onChangeText={setOldPass} label="Your current password" password />
              <View style={{ height: dp(10) }} />
            </>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <NovaTextField value={newPass} onChangeText={setNewPass} label="New password" password placeholder={u.isAdmin ? '' : 'Empty = no password'} returnKeyType="done" />
            </View>
            <View style={{ width: dp(10) }} />
            <NovaButton text={!newPass && !u.isAdmin ? 'Remove password' : 'Set password'} icon="lock" onPress={() => {
              if (newPass) {
                const pw = newPass;
                const cur = oldPass;
                pst.act(`Password changed. ${me ? 'Your' : 'Their'} other devices have to sign in again.`, () => full.setPassword(u.id, pw, cur),
                  () => { setNewPass(''); setOldPass(''); onChanged(); });
              } else if (u.isAdmin) pst.setNote({ text: 'Type the new password first.', ok: false });
              else setClearPass(true);
            }} />
          </View>
          <StatusLine st={pst} />
        </Panel>

        <Label text="What they may do" />
        <Panel>
          <View style={{ rowGap: dp(6) }}>
            <ToggleRow title="Administrator" desc="Can manage the server and open this Dashboard" checked={b('IsAdministrator')} onChange={v => !me && set('IsAdministrator', v)} />
            <ToggleRow title="Account turned off" desc="They can't sign in until you turn it back on" checked={b('IsDisabled')} onChange={v => !me && set('IsDisabled', v)} />
            <ToggleRow title="Hidden on the sign-in screen" desc="Their name isn't listed on sign-in pages" checked={b('IsHidden')} onChange={v => set('IsHidden', v)} />
            <ToggleRow title="Watch" desc="Play movies and shows" checked={b('EnableMediaPlayback', true)} onChange={v => set('EnableMediaPlayback', v)} />
            <ToggleRow title="Download" desc="Save titles to watch offline (PHOENIXA downloads)" checked={b('EnableContentDownloading', true)} onChange={v => set('EnableContentDownloading', v)} />
            <ToggleRow title="Watch from outside home" desc="Use the server over the internet" checked={b('EnableRemoteAccess', true)} onChange={v => set('EnableRemoteAccess', v)} />
            <ToggleRow title="Video transcoding" desc="Let the server convert videos their device can't play" checked={b('EnableVideoPlaybackTranscoding', true)} onChange={v => set('EnableVideoPlaybackTranscoding', v)} />
            <ToggleRow title="Audio transcoding" desc="Let the server convert sound their device can't play" checked={b('EnableAudioPlaybackTranscoding', true)} onChange={v => set('EnableAudioPlaybackTranscoding', v)} />
            <ToggleRow title="Remuxing" desc="Repackage a file without converting it" checked={b('EnablePlaybackRemuxing', true)} onChange={v => set('EnablePlaybackRemuxing', v)} />
            <ToggleRow title="Find subtitles online" desc="Download subtitles (OpenSubtitles plugin)" checked={b('EnableSubtitleManagement')} onChange={v => set('EnableSubtitleManagement', v)} />
            <ToggleRow title="Delete media" desc="Delete movies and episodes from the server" checked={b('EnableContentDeletion')} onChange={v => set('EnableContentDeletion', v)} />
            <ToggleRow title="Live TV" desc="Watch Live TV" checked={b('EnableLiveTvAccess', true)} onChange={v => set('EnableLiveTvAccess', v)} />
            <ChoiceRow title="Watch together (SyncPlay)" desc="Start and join watch parties"
              options={[['CreateAndJoinGroups', 'Start and join'], ['JoinGroups', 'Join only'], ['None', 'Not allowed']]}
              value={String(policy.SyncPlayAccess ?? 'CreateAndJoinGroups')} onChange={v => set('SyncPlayAccess', v)} />
            <ChoiceRow title="Streaming quality limit (outside home)" desc="Caps the quality when they watch over the internet"
              options={[['0', 'No limit'], ['40000000', '40 Mbps'], ['20000000', '20 Mbps'], ['10000000', '10 Mbps'], ['4000000', '4 Mbps']]}
              value={String(policy.RemoteClientBitrateLimit ?? 0)} onChange={v => set('RemoteClientBitrateLimit', Number(v))} />
            <NumberRow title="Devices at the same time" desc="How many devices can watch at once (0 = no limit)" value={Number(policy.MaxActiveSessions ?? 0)}
              step={1} min={0} max={20} show={v => (v === 0 ? 'No limit' : String(v))} onChange={v => set('MaxActiveSessions', v)} />
          </View>
        </Panel>

        <Label text="Libraries they can see" />
        <Panel>
          <ToggleRow title="Every library" desc="Including libraries you add later" checked={b('EnableAllFolders', true)} onChange={v => set('EnableAllFolders', v)} />
          {!b('EnableAllFolders', true) ? (
            <View style={{ marginTop: dp(6), rowGap: dp(6) }}>
              {libs.map(l => {
                const on = chosen.has(idKey(l.itemId));
                return (
                  <ToggleRow key={l.itemId} title={l.name} desc={libraryType(l.type)} checked={on} onChange={now => {
                    const next = new Set(chosen);
                    if (now) next.add(idKey(l.itemId));
                    else next.delete(idKey(l.itemId));
                    set('EnabledFolders', libs.filter(x => next.has(idKey(x.itemId))).map(x => x.itemId));
                  }} />
                );
              })}
            </View>
          ) : null}
        </Panel>

        <Buttons gap={12}>
          <NovaButton text={dirty ? 'Save changes' : 'Saved'} icon="save" primary={dirty}
            onPress={() => dirty && st.act('Saved.', () => full.savePolicy(u.id, policy), () => { setOriginal(JSON.stringify(policy)); onChanged(); })} />
          {dirty ? <NovaButton text="Undo changes" icon="undo" onPress={() => setPolicy(JSON.parse(original))} /> : null}
          {!me ? <NovaButton text="Delete user" icon="delete_outline" onPress={() => setConfirmDelete(true)} /> : null}
        </Buttons>
        <StatusLine st={st} />
      </Section>
      {clearPass ? (
        <Ask title={`Remove ${u.name}'s password?`} body={`Anyone who can reach the server can then sign in as ${u.name} without a password.`} confirmText="Remove" icon="lock"
          onConfirm={() => { setClearPass(false); pst.act('Password removed.', () => full.setPassword(u.id, ''), onChanged); }}
          onDismiss={() => setClearPass(false)} />
      ) : null}
      {confirmDelete ? (
        <Ask title={`Delete ${u.name}?`} body="Their account, watch history and favourites are removed from the server. This can't be undone." confirmText="Delete"
          onConfirm={() => { setConfirmDelete(false); st.act(null, () => full.deleteUser(u.id), () => { onChanged(); onClose(); }); }}
          onDismiss={() => setConfirmDelete(false)} />
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------- Libraries

function LibrariesSection() {
  const P = usePalette();
  const st = useStatus();
  const { data: libs, error, reload } = useLoad(() => full.libraries(), [], d => (d?.some(l => l.refreshing) ? 3000 : 15000));
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [last, setLast] = useState<string | null>(null);
  const [addPathTo, setAddPathTo] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [removePath, setRemovePath] = useState<[string, string] | null>(null);

  const editLib = editing ? libs?.find(l => l.itemId === editing) : undefined;
  if (adding || editLib) {
    // Which settings this Jellyfin version has, seen from the libraries already there
    const sets = (libs ?? []).map(l => new Set(Object.keys(l.options ?? {}))).filter(x => x.size > 0);
    const known = sets.length ? sets.reduce((a, b2) => (b2.size > a.size ? b2 : a)) : null;
    return (
      <LibraryEditor key={editLib?.itemId ?? 'new'} existing={adding ? null : editLib ?? null} known={known}
        onClose={() => { setAdding(false); setEditing(null); reload(); }}
        onSaved={msg => { setAdding(false); setEditing(null); st.setNote({ text: msg, ok: true }); reload(); }} />
    );
  }
  return (
    <View style={{ flex: 1 }}>
      <Section title="Libraries" sub="Your movie and show folders, and scanning them"
        actions={(
          <>
            <NovaButton text="Scan all" icon="refresh" onPress={() => st.act('Scanning every library…', () => full.scanAll())} />
            <NovaButton text="Add library" icon="add" primary onPress={() => setAdding(true)} />
          </>
        )}>
        <StatusLine st={st} />
        {!libs ? (error ? <Note notice={{ text: error, ok: false }} /> : <Loading />)
          : !libs.length ? <Note notice={{ text: 'No libraries yet. Add one to start.', ok: true }} />
          : libs.map(l => (
            <Panel key={l.itemId}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ width: dp(44), height: dp(44), borderRadius: dp(12), backgroundColor: alpha(P.accent, 0.16), alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={l.type === 'tvshows' ? 'tv' : 'movie'} size={24} color={P.accent} />
                </View>
                <View style={{ width: dp(14) }} />
                <View style={{ flex: 1 }}>
                  <Text raw style={[NovaType.Section, { color: P.text }]}>{l.name}</Text>
                  <Text style={[NovaType.Label, { color: P.textDim }]}>{libraryType(l.type)}</Text>
                </View>
                <SmallIconButton icon="edit" onPress={() => setRenaming(l.name)} />
                <SmallIconButton icon="delete_outline" onPress={() => setRemoving(l.name)} />
              </View>
              {l.refreshing ? (
                <>
                  <View style={{ height: dp(10) }} />
                  <Text style={[NovaType.Label, { color: P.accent }]}>{`Scanning… ${Math.trunc(l.progress)}%`}</Text>
                  <View style={{ height: dp(4) }} />
                  <ProgressBar progress={l.progress / 100} height={5} />
                </>
              ) : null}
              <View style={{ height: dp(10) }} />
              <Text style={[NovaType.Caption, { color: P.textFaint }]}>FOLDERS</Text>
              {l.paths.map(p => (
                <View key={p} style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Icon name="folder" size={18} color={P.textDim} />
                  <View style={{ width: dp(8) }} />
                  <Text numberOfLines={1} style={[NovaType.Label, { color: P.text, flex: 1 }]}>{p}</Text>
                  <SmallIconButton icon="close" onPress={() => setRemovePath([l.name, p])} />
                </View>
              ))}
              <View style={{ height: dp(10) }} />
              <Buttons>
                <NovaButton text="Settings" icon="tune" primary compact hasTVPreferredFocus={l.itemId === last}
                  onPress={() => { setEditing(l.itemId); setLast(l.itemId); }} />
                <NovaButton text="Scan" icon="refresh" compact onPress={() => st.act(`Scanning ${l.name}…`, () => full.scanLibrary(l.itemId), reload)} />
                <NovaButton text="Refresh all details & pictures" icon="image_search" compact
                  onPress={() => st.act(`Refreshing every title in ${l.name}. This can take a while.`, () => full.scanLibrary(l.itemId, true), reload)} />
                <NovaButton text="Add a folder" icon="create_new_folder" compact onPress={() => setAddPathTo(l.name)} />
              </Buttons>
            </Panel>
          ))}
      </Section>
      {addPathTo ? (
        <FolderPicker title={`Add a folder to ${addPathTo}`} onDismiss={() => setAddPathTo(null)} onPick={path => {
          const name = addPathTo;
          setAddPathTo(null);
          st.act(`Added the folder to ${name}.`, () => full.addLibraryPath(name, path), reload);
        }} />
      ) : null}
      {renaming ? (
        <RenameDialog current={renaming} onDismiss={() => setRenaming(null)} onSave={nn => {
          const name = renaming;
          setRenaming(null);
          if (nn.trim() && nn !== name) st.act(`Renamed to ${nn}.`, () => full.renameLibrary(name, nn), reload);
        }} />
      ) : null}
      {removing ? (
        <Ask title={`Remove the library ${removing}?`} body="The library is removed from the server. Your files on the disk are not deleted." confirmText="Remove"
          onConfirm={() => { const name = removing; setRemoving(null); st.act(`Removed ${name}.`, () => full.removeLibrary(name), reload); }}
          onDismiss={() => setRemoving(null)} />
      ) : null}
      {removePath ? (
        <Ask title={`Remove this folder from ${removePath[0]}?`} body={`${removePath[1]}\n\nThe files stay on the disk; they just won't be in the library.`} confirmText="Remove"
          onConfirm={() => { const [name, path] = removePath; setRemovePath(null); st.act('Folder removed.', () => full.removeLibraryPath(name, path), reload); }}
          onDismiss={() => setRemovePath(null)} />
      ) : null}
    </View>
  );
}

const titleKind = (t: string) => ({
  Movie: 'Movies', Series: 'Shows', Season: 'Seasons', Episode: 'Episodes', MusicArtist: 'Artists', MusicAlbum: 'Albums', Audio: 'Songs',
  MusicVideo: 'Music videos', Book: 'Books', AudioBook: 'Audiobooks', BoxSet: 'Collections', Video: 'Videos', Photo: 'Photos', PhotoAlbum: 'Photo albums',
} as Record<string, string>)[t] ?? t;
const pictureKind = (k: string) => ({ Primary: 'Poster', Art: 'Clear art', Thumb: 'Thumbnail', BoxRear: 'Back of the box', Disc: 'Disc' } as Record<string, string>)[k] ?? k;

/**
 * One library with every setting Jellyfin has for it, arranged in a few parts.
 * [existing] null = adding a new one (name, kind and folders first).
 */
function LibraryEditor({ existing, known, onClose, onSaved }: {
  existing: VirtualFolder | null; known: Set<string> | null; onClose: () => void; onSaved: (msg: string) => void;
}) {
  const P = usePalette();
  const st = useStatus();
  const [name, setName] = useState('');
  const [type, setType] = useState(existing ? existing.type ?? '' : 'movies');
  const [folders, setFolders] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [form, setForm] = useState<LibraryForm | null>(null);
  const [choicesError, setChoicesError] = useState<string | null>(null);
  const [languages, setLanguages] = useState<ServerLanguage[]>([]);
  const [countries, setCountries] = useState<Array<[string, string]>>([]);
  const [pick, setPick] = useState<PickRequest | null>(null);
  const [part, setPart] = useState(0);
  const [reload, setReload] = useState(0);
  const [, setRev] = useState(0);
  useBack(true, onClose);
  useEffect(() => {
    full.languages().then(setLanguages).catch(() => {});
    full.countries().then(setCountries).catch(() => {});
  }, []);
  const formRef = useRef<LibraryForm | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      let offered: any = {};
      try {
        offered = await full.libraryChoices(type, !existing);
        setChoicesError(null);
      } catch (e) {
        setChoicesError(errText(e));
      }
      let now: any;
      if (!existing) now = LibraryForm.startNew(formRef.current?.options ?? null);
      else {
        const fresh = await full.libraries().then(l => l.find(x => x.itemId === existing.itemId)).catch(() => undefined);
        now = JSON.parse(JSON.stringify((fresh ?? existing).options ?? {}));
      }
      if (!live) return;
      const f = new LibraryForm(now, offered, known);
      f.onChange = () => setRev(r => r + 1);
      formRef.current = f;
      setForm(f);
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, reload]);

  const video = ['', 'movies', 'tvshows', 'musicvideos', 'homevideos'].includes(type);
  const subs = ['', 'movies', 'tvshows', 'musicvideos'].includes(type);
  const parts: Array<[number, string]> = [
    [0, 'General'], [1, 'Details'], [2, 'Pictures'],
    ...(subs ? [[3, 'Subtitles'] as [number, string]] : []),
    ...(video ? [[4, 'Previews & intros'] as [number, string]] : []),
    ...(type === 'music' ? [[5, 'Music'] as [number, string]] : []),
  ];
  const shown = parts.find(p => p[0] === part)?.[0] ?? 0;

  const save = () => {
    const f = form;
    if (!f) return;
    if (!existing) {
      if (!name.trim()) {
        st.setNote({ text: 'Give the library a name first.', ok: false });
        setPart(0);
      } else if (!folders.length) {
        st.setNote({ text: 'Add at least one folder first.', ok: false });
        setPart(0);
      } else st.act(null, () => full.addLibrary(name, type, folders, f.options), () => onSaved(`Added ${name}. The first scan has started.`));
    } else if (f.dirty) {
      st.act('Saved. New titles use these settings; for titles already there, use "Refresh all details & pictures".',
        () => full.saveLibraryOptions(existing.itemId, f.options), () => setReload(r => r + 1));
    }
  };

  const f = form;
  return (
    <View style={{ flex: 1 }}>
      <SectionTop title={existing?.name ?? 'Add a library'}
        sub={!existing ? 'Name, kind and folder are enough. Everything else is optional.' : `${libraryType(existing.type)} · every setting of this library`}>
        <NovaButton text="Back to libraries" icon="arrow_back" hasTVPreferredFocus onPress={onClose} />
        {!existing ? <NovaButton text="Add library" icon="add" primary onPress={save} />
          : f?.dirty ? <NovaButton text="Save changes" icon="save" primary onPress={save} /> : null}
      </SectionTop>
      <View style={{ paddingLeft: dp(4), paddingBottom: dp(8) }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ columnGap: dp(8), paddingVertical: dp(4), paddingRight: dp(SIDE) }}>
          {parts.map(([id, label]) => <SortChip key={id} text={label} selected={shown === id} onPress={() => setPart(id)} />)}
        </ScrollView>
      </View>
      <View style={{ paddingLeft: dp(4) }}><StatusLine st={st} /></View>
      {!f ? <Loading /> : (
        <SectionBody key={shown}>
          {choicesError && shown !== 0 ? <Note notice={{ text: `Couldn't read which downloaders the server has: ${choicesError}`, ok: false }} /> : null}
          {shown === 0 ? (
            <>
              {!existing ? (
                <>
                  <Label text="The library" />
                  <Panel>
                    <NovaTextField value={name} onChangeText={v => setName(v.slice(0, 60))} label="Name" placeholder="Movies" returnKeyType="done" />
                    <View style={{ height: dp(12) }} />
                    <ChoiceRow title="Kind" options={['movies', 'tvshows', 'music', 'musicvideos', 'homevideos', 'books', ''].map(t => [t, libraryType(t)] as [string, string])}
                      value={type} onChange={setType} />
                    <View style={{ height: dp(12) }} />
                    <Text style={[NovaType.Caption, { color: P.textFaint }]}>FOLDERS ON THE SERVER</Text>
                    {folders.map(p => (
                      <View key={p} style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <Icon name="folder" size={18} color={P.accent} />
                        <View style={{ width: dp(8) }} />
                        <Text numberOfLines={1} style={[NovaType.Label, { color: P.text, flex: 1 }]}>{p}</Text>
                        <SmallIconButton icon="close" onPress={() => setFolders(fs => fs.filter(x => x !== p))} />
                      </View>
                    ))}
                    <View style={{ height: dp(8) }} />
                    <Buttons><NovaButton text={folders.length ? 'Add another folder' : 'Choose a folder'} icon="create_new_folder" compact onPress={() => setPicking(true)} /></Buttons>
                  </Panel>
                </>
              ) : null}
              <Label text="General" />
              <LibraryGeneral f={f} type={type} languages={languages} countries={countries} ask={setPick} />
            </>
          ) : shown === 1 ? <LibraryDetails f={f} />
            : shown === 2 ? <LibraryPictures f={f} />
            : shown === 3 ? <LibrarySubtitles f={f} languages={languages} ask={setPick} />
            : shown === 4 ? <LibraryPreviews f={f} />
            : <LibraryMusic f={f} />}
          {existing && f.dirty ? (
            <Buttons gap={12}>
              <NovaButton text="Save changes" icon="save" primary onPress={save} />
              <NovaButton text="Undo changes" icon="undo" onPress={() => { st.setNote(null); setReload(r => r + 1); }} />
            </Buttons>
          ) : null}
        </SectionBody>
      )}
      {picking ? (
        <FolderPicker title="Choose the folder" onDismiss={() => setPicking(false)} onPick={p => {
          setPicking(false);
          setFolders(fs => (fs.includes(p) ? fs : [...fs, p]));
        }} />
      ) : null}
      {pick ? <PickDialog r={pick} onDismiss={() => setPick(null)} /> : null}
    </View>
  );
}

function OptionToggle({ f, k, title, desc }: { f: LibraryForm; k: string; title: string; desc: string }) {
  if (!f.has(k)) return null;
  return <ToggleRow title={title} desc={desc} checked={f.bool(k)} onChange={v => f.set(k, v)} />;
}

function LibraryGeneral({ f, type, languages, countries, ask }: {
  f: LibraryForm; type: string; languages: ServerLanguage[]; countries: Array<[string, string]>; ask: (r: PickRequest) => void;
}) {
  const lang = f.str('PreferredMetadataLanguage');
  const country = f.str('MetadataCountryCode');
  const days = f.int('AutomaticRefreshIntervalDays');
  return (
    <>
      <PickRow title="Language for titles and descriptions" desc="Which language details are downloaded in"
        value={!lang ? 'Server default' : languages.find(l => l.two === lang)?.name ?? lang}
        onPress={() => ask({
          title: 'Language', many: false, chosen: [lang],
          options: [['', 'Server default'], ...languages.filter(l => l.two).map(l => [l.two, l.name] as [string, string])],
          onPick: v => f.set('PreferredMetadataLanguage', v[0]),
        })} />
      <PickRow title="Country" desc="Used for age ratings and release dates"
        value={!country ? 'Server default' : countries.find(c => c[0] === country)?.[1] ?? country}
        onPress={() => ask({ title: 'Country', many: false, chosen: [country], options: [['', 'Server default'], ...countries], onPick: v => f.set('MetadataCountryCode', v[0]) })} />
      <ChoiceRow title="Refresh details from the internet" desc="How often titles already in the library are looked up again"
        options={[...new Set([0, 30, 60, 90, days])].sort((a, b) => a - b).map(d => [String(d), d === 0 ? 'Never' : `Every ${d} days`] as [string, string])}
        value={String(days)} onChange={v => f.set('AutomaticRefreshIntervalDays', Number(v))} />
      <OptionToggle f={f} k="Enabled" title="Library on" desc="Off hides this library from everyone without removing it" />
      <OptionToggle f={f} k="EnableRealtimeMonitor" title="Notice new files right away" desc="Changes in the folders are picked up at once, on drives that support it" />
      {type === 'movies' || type === '' ? <OptionToggle f={f} k="AutomaticallyAddToCollection" title="Make collections by itself" desc="When at least 2 movies belong to the same collection, they're put together" /> : null}
      {type === 'tvshows' ? (
        <>
          <OptionToggle f={f} k="EnableAutomaticSeriesGrouping" title="Join a show spread over several folders" desc="It then appears as one show" />
          <TextRow title="Name for season 0" value={f.str('SeasonZeroDisplayName')} placeholder="Specials" onChange={v => f.set('SeasonZeroDisplayName', v)} />
        </>
      ) : null}
      {type === 'homevideos' ? <OptionToggle f={f} k="EnablePhotos" title="Show photos" desc="Pictures are shown next to the videos" /> : null}
      {!['books', 'music', 'boxsets', 'playlists'].includes(type) ? (
        <>
          <OptionToggle f={f} k="EnableEmbeddedTitles" title="Use the title inside the file" desc="Instead of the file name, when nothing is found online" />
          {f.bool('EnableEmbeddedTitles') ? <OptionToggle f={f} k="EnableEmbeddedExtrasTitles" title="Also for extras" desc="Trailers and extras often carry the movie's own title" /> : null}
        </>
      ) : null}
      {type === 'tvshows' ? <OptionToggle f={f} k="EnableEmbeddedEpisodeInfos" title="Use the episode numbers inside the file" desc="Instead of the file name, when the file has them" /> : null}
    </>
  );
}

function LibraryDetails({ f }: { f: LibraryForm }) {
  const readers = f.readers();
  return (
    <>
      <Hint text="Switch sources on or off, and put the best one first. The ones below only fill in what's missing." />
      {f.types.map(t => {
        const l = f.typeProviders(t, 'MetadataFetchers', 'MetadataFetcherOrder');
        return <ProviderList key={'m' + t} title={`${titleKind(t)}: where details come from`} list={l}
          onToggle={n => f.toggleType(t, 'MetadataFetchers', n)} onMove={(n, by) => f.moveType(t, 'MetadataFetcherOrder', l.map(x => x.name), n, by)} />;
      })}
      {readers.length > 1 ? (
        <ProviderList title="Details saved next to the files" desc="Which kind of file is read first" list={readers.map(r => ({ name: r, on: true }))}
          onMove={(n, by) => f.move(readers, n, by, 'LocalMetadataReaderOrder')} />
      ) : null}
      <ProviderList title="Save details next to the files" desc="The file formats to write (for example NFO for Kodi)" list={f.savers()} onToggle={n => f.toggleSaver(n)} />
      {f.types.map(t => {
        const l = f.typeProviders(t, 'SimilarItemProviders', 'SimilarItemProviderOrder');
        return <ProviderList key={'s' + t} title={`${titleKind(t)}: where "More like this" comes from`} list={l}
          onToggle={n => f.toggleType(t, 'SimilarItemProviders', n)} onMove={(n, by) => f.moveType(t, 'SimilarItemProviderOrder', l.map(x => x.name), n, by)} />;
      })}
    </>
  );
}

function LibraryPictures({ f }: { f: LibraryForm }) {
  const P = usePalette();
  return (
    <>
      <OptionToggle f={f} k="SaveLocalMetadata" title="Save pictures next to the files" desc="Posters and backgrounds are kept in your media folders" />
      {f.types.map(t => {
        const l = f.typeProviders(t, 'ImageFetchers', 'ImageFetcherOrder');
        if (!l.length) return null;
        const kinds = f.pictureKinds(t);
        const [count, width] = f.picture(t, 'Backdrop');
        return (
          <React.Fragment key={t}>
            <ProviderList title={`${titleKind(t)}: where pictures come from`} desc="The first one is tried first" list={l}
              onToggle={n => f.toggleType(t, 'ImageFetchers', n)} onMove={(n, by) => f.moveType(t, 'ImageFetcherOrder', l.map(x => x.name), n, by)} />
            {kinds.length > 1 || (kinds.length === 1 && kinds[0] !== 'Primary') ? (
              <RowBox>
                <Text style={[NovaType.Button, { color: P.text }]}>{`${titleKind(t)}: which pictures to download`}</Text>
                <View style={{ height: dp(8) }} />
                <Buttons gap={8}>
                  {kinds.filter(k => k !== 'Backdrop').map(k => {
                    const on = f.picture(t, k)[0] > 0;
                    return <SortChip key={k} text={(on ? '✓ ' : '') + pictureKind(k)} selected={on} onPress={() => f.setPicture(t, k, on ? 0 : 1, 0)} />;
                  })}
                </Buttons>
                {kinds.includes('Backdrop') ? (
                  <>
                    <View style={{ height: dp(8) }} />
                    <NumberRow title="Background pictures" desc="How many for each title" value={count} step={1} min={0} max={30}
                      show={v => (v === 0 ? 'None' : String(v))} onChange={v => f.setPicture(t, 'Backdrop', v, width)} />
                    {count > 0 ? (
                      <>
                        <View style={{ height: dp(6) }} />
                        <NumberRow title="Smallest background width" desc="Smaller ones are skipped" value={width} step={160} min={0} max={3840}
                          show={v => (v === 0 ? 'Any' : `${v} px`)} onChange={v => f.setPicture(t, 'Backdrop', count, v)} />
                      </>
                    ) : null}
                  </>
                ) : null}
              </RowBox>
            ) : null}
          </React.Fragment>
        );
      })}
    </>
  );
}

function LibrarySubtitles({ f, languages, ask }: { f: LibraryForm; languages: ServerLanguage[]; ask: (r: PickRequest) => void }) {
  const subs = f.providers('SubtitleFetchers', 'DisabledSubtitleFetchers', 'SubtitleFetcherOrder');
  const chosen = f.list('SubtitleDownloadLanguages');
  return (
    <>
      {f.has('AllowEmbeddedSubtitles') ? (
        <ChoiceRow title="Subtitles inside the video file" desc="Which kinds may be used. A change needs a full refresh of the library."
          options={[['AllowAll', 'All'], ['AllowText', 'Text only'], ['AllowImage', 'Pictures only'], ['AllowNone', 'None']]}
          value={f.str('AllowEmbeddedSubtitles') || 'AllowAll'} onChange={v => f.set('AllowEmbeddedSubtitles', v)} />
      ) : null}
      <Label text="Download subtitles by itself" />
      {!subs.length ? (
        <Note notice={{ text: 'The server has no subtitle downloader. Install one (for example Open Subtitles) under Plugins, then come back here.', ok: true }} />
      ) : (
        <>
          <PickRow title="Languages to download" desc="Nothing is downloaded until you choose one"
            value={!chosen.length ? 'None' : chosen.map(c => languages.find(l => l.three === c)?.name ?? c).join(', ')}
            onPress={() => ask({
              title: 'Subtitle languages', many: true, chosen,
              options: languages.filter(l => l.three).map(l => [l.three, l.name] as [string, string]),
              onPick: v => f.set('SubtitleDownloadLanguages', v),
            })} />
          <ProviderList title="Where subtitles come from" desc="The first one is tried first" list={subs}
            onToggle={n => f.toggle(n, 'DisabledSubtitleFetchers')} onMove={(n, by) => f.move(subs.map(x => x.name), n, by, 'SubtitleFetcherOrder')} />
          <OptionToggle f={f} k="RequirePerfectSubtitleMatch" title="Only a perfect match" desc="Subtitles made for exactly this file. Off finds more, but some may be out of time." />
          <OptionToggle f={f} k="SkipSubtitlesIfAudioTrackMatches" title="Skip when the sound is already in that language" desc="Off = every video gets subtitles" />
          <OptionToggle f={f} k="SkipSubtitlesIfEmbeddedSubtitlesPresent" title="Skip when the file already has subtitles" desc="" />
          <OptionToggle f={f} k="SaveSubtitlesWithMedia" title="Save subtitles next to the files" desc="Off = kept in the server's own folder" />
        </>
      )}
    </>
  );
}

function LibraryPreviews({ f }: { f: LibraryForm }) {
  const seg = f.providers('MediaSegmentProviders', 'DisabledMediaSegmentProviders', 'MediaSegmentProviderOrder');
  return (
    <>
      {f.has('EnableTrickplayImageExtraction') ? (
        <>
          <Label text="Preview pictures on the seek bar (trickplay)" />
          <OptionToggle f={f} k="EnableTrickplayImageExtraction" title="Make preview pictures" desc="Small pictures while you drag the seek bar. Making them takes the server time and space." />
          {f.bool('EnableTrickplayImageExtraction') ? <OptionToggle f={f} k="ExtractTrickplayImagesDuringLibraryScan" title="Make them during the scan" desc="Off = made later by the scheduled task" /> : null}
          <OptionToggle f={f} k="SaveTrickplayWithMedia" title="Save them next to the files" desc="Easier when you move your media" />
        </>
      ) : null}
      <Label text="Chapter pictures" />
      <OptionToggle f={f} k="EnableChapterImageExtraction" title="Make a picture for each chapter" desc="For choosing a scene. Can be slow and take several GB." />
      {f.bool('EnableChapterImageExtraction') ? <OptionToggle f={f} k="ExtractChapterImagesDuringLibraryScan" title="Make them during the scan" desc="Off = made at night by the scheduled task" /> : null}
      {seg.length ? (
        <>
          <Label text="Intros and credits" />
          <ProviderList title="Where intro and credits times come from" desc="For the Skip intro button" list={seg}
            onToggle={n => f.toggle(n, 'DisabledMediaSegmentProviders')} onMove={(n, by) => f.move(seg.map(x => x.name), n, by, 'MediaSegmentProviderOrder')} />
        </>
      ) : null}
    </>
  );
}

function LibraryMusic({ f }: { f: LibraryForm }) {
  const lyr = f.providers('LyricFetchers', 'DisabledLyricFetchers', 'LyricFetcherOrder');
  return (
    <>
      <OptionToggle f={f} k="EnableLUFSScan" title="Measure loudness" desc="So songs play equally loud. Makes scans longer." />
      <ProviderList title="Where lyrics come from" desc="The first one is tried first" list={lyr}
        onToggle={n => f.toggle(n, 'DisabledLyricFetchers')} onMove={(n, by) => f.move(lyr.map(x => x.name), n, by, 'LyricFetcherOrder')} />
      <OptionToggle f={f} k="SaveLyricsWithMedia" title="Save lyrics next to the songs" desc="" />
      <OptionToggle f={f} k="PreferNonstandardArtistsTag" title="Prefer the ARTISTS tag" desc="Instead of ARTIST, when a file has both" />
      <OptionToggle f={f} k="UseCustomTagDelimiters" title="Split artists and genres at your own characters" desc="" />
      {f.has('UseCustomTagDelimiters') && f.bool('UseCustomTagDelimiters') ? (
        <>
          <TextRow title="Characters to split at" value={f.list('CustomTagDelimiters').join('')}
            onChange={t => f.set('CustomTagDelimiters', [...new Set(t.split(''))])} />
          <LongTextRow title="Never split these (one on each line)" value={f.list('DelimiterWhitelist').join('\n')} onChange={t => f.set('DelimiterWhitelist', t.split('\n'))} />
        </>
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------- Playback

const BITRATES: Array<[string, string]> = [['0', 'No limit'], ['40000000', '40 Mbps'], ['20000000', '20 Mbps'], ['10000000', '10 Mbps'], ['4000000', '4 Mbps']];

function PlaybackSection() {
  return (
    <Section title="Playback" sub="Transcoding, resuming and streaming limits">
      <ConfigPanel name="encoding" title="Transcoding" sub="Used only when a device can't play a file as it is (PHOENIXA always tries direct play first)" rows={c => (
        <>
          <ChoiceRow title="Hardware acceleration" desc="Let the server's graphics chip convert videos (much faster, if the server has one)"
            options={[['none', 'Off'], ['nvenc', 'NVIDIA'], ['qsv', 'Intel QuickSync'], ['vaapi', 'VA-API'], ['amf', 'AMD'], ['videotoolbox', 'Apple'], ['v4l2m2m', 'V4L2'], ['rkmpp', 'Rockchip']]}
            value={c.str('HardwareAccelerationType') || 'none'} onChange={v => c.set('HardwareAccelerationType', v)} />
          <ToggleRow title="Hardware encoding" desc="Also use the graphics chip to encode" checked={c.bool('EnableHardwareEncoding')} onChange={v => c.set('EnableHardwareEncoding', v)} />
          <ToggleRow title="Tone mapping" desc="Keep HDR colours right when converting to SDR" checked={c.bool('EnableTonemapping')} onChange={v => c.set('EnableTonemapping', v)} />
          <ToggleRow title="Allow HEVC encoding" desc="Smaller files for devices that play HEVC" checked={c.bool('AllowHevcEncoding')} onChange={v => c.set('AllowHevcEncoding', v)} />
          <ToggleRow title="Allow AV1 encoding" checked={c.bool('AllowAv1Encoding')} onChange={v => c.set('AllowAv1Encoding', v)} />
          <ToggleRow title="Throttle transcodes" desc="Pause converting when far enough ahead (saves CPU)" checked={c.bool('EnableThrottling')} onChange={v => c.set('EnableThrottling', v)} />
          <ToggleRow title="Delete old segments" desc="Free disk space while transcoding" checked={c.bool('EnableSegmentDeletion')} onChange={v => c.set('EnableSegmentDeletion', v)} />
          <NumberRow title="Encoding threads" desc="0 = automatic" value={Math.max(0, c.int('EncodingThreadCount', -1))} step={1} min={0} max={64}
            show={v => (v === 0 ? 'Auto' : String(v))} onChange={v => c.set('EncodingThreadCount', v === 0 ? -1 : v)} />
          <ChoiceRow title="Quality / speed" desc="Slower gives better quality at the same size"
            // ("auto" since Jellyfin 10.10, empty before)
            options={[[c.str('EncoderPreset') === '' ? '' : 'auto', 'Auto'], ['ultrafast', 'Ultra fast'], ['superfast', 'Super fast'], ['veryfast', 'Very fast'],
              ['faster', 'Faster'], ['fast', 'Fast'], ['medium', 'Medium'], ['slow', 'Slow'], ['slower', 'Slower'], ['veryslow', 'Very slow']]}
            value={c.str('EncoderPreset')} onChange={v => c.set('EncoderPreset', v)} />
          <TextRow title="Transcoding folder" value={c.str('TranscodingTempPath')} placeholder="Default" onChange={v => c.set('TranscodingTempPath', v)} />
        </>
      )} />
      <ConfigPanel name="" title="Resume and streaming" sub="When a title counts as started or watched, and the quality limit for watching away from home" rows={c => (
        <>
          <NumberRow title="Start resuming after" desc="Stopping before this point doesn't save your place" value={c.int('MinResumePct', 5)} step={1} min={0} max={50}
            show={v => `${v} %`} onChange={v => c.set('MinResumePct', v)} />
          <NumberRow title="Counts as watched after" desc="Stopping after this point marks it watched" value={c.int('MaxResumePct', 90)} step={1} min={50} max={100}
            show={v => `${v} %`} onChange={v => c.set('MaxResumePct', v)} />
          <NumberRow title="Shortest title to resume" desc="Shorter videos always start from the beginning" value={c.int('MinResumeDurationSeconds', 300)} step={30} min={0} max={3600}
            show={v => `${Math.floor(v / 60)} min ${v % 60} s`} onChange={v => c.set('MinResumeDurationSeconds', v)} />
          <ChoiceRow title="Streaming limit away from home" desc="For everyone watching over the internet" options={BITRATES}
            value={String(c.int('RemoteClientBitrateLimit', 0))} onChange={v => c.set('RemoteClientBitrateLimit', Number(v))} />
        </>
      )} />
    </Section>
  );
}

// ---------------------------------------------------------------- Scheduled tasks

function TasksSection() {
  const P = usePalette();
  const st = useStatus();
  const { data: tasks, error, reload } = useLoad(() => full.tasks(), [], d => (d?.some(t => t.state === 'Running') ? 2000 : 10000));
  const groups = new Map<string, SchedTask[]>();
  (tasks ?? []).forEach(t => groups.set(t.category, [...(groups.get(t.category) ?? []), t]));
  return (
    <Section title="Scheduled tasks" sub="Jobs the server runs by itself; start or stop any of them here">
      <StatusLine st={st} />
      {!tasks ? (error ? <Note notice={{ text: error, ok: false }} /> : <Loading />) : [...groups.keys()].sort().map(cat => (
        <React.Fragment key={cat}>
          <Label text={cat} />
          <Panel>
            {groups.get(cat)!.map((t, i) => (
              <View key={t.id} style={{ marginTop: i > 0 ? dp(10) : 0 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <View style={{ flex: 1 }}>
                    <Text style={[NovaType.Button, { color: P.text }]}>{t.name}</Text>
                    <Text numberOfLines={2} style={[NovaType.Label, { fontSize: sp(12), color: t.lastStatus === 'Failed' ? Fixed.rose : P.textDim }]}>
                      {t.state === 'Running' ? `Running · ${Math.trunc(t.progress)}%`
                        : t.state === 'Cancelling' ? 'Stopping…'
                        : t.lastEnd ? (t.lastStatus === 'Completed' ? 'Done ' : `${t.lastStatus ?? 'Ran'} `) + ago(t.lastEnd)
                        : t.description || "Hasn't run yet"}
                    </Text>
                  </View>
                  {t.state === 'Running'
                    ? <NovaButton text="Stop" icon="stop" compact onPress={() => st.act(null, () => full.stopTask(t.id), reload)} />
                    : <NovaButton text="Run" icon="play_arrow" compact onPress={() => st.act(`${t.name} started.`, () => full.runTask(t.id), reload)} />}
                </View>
                {t.state === 'Running' ? <ProgressBar progress={t.progress / 100} height={5} style={{ marginTop: dp(6) }} /> : null}
              </View>
            ))}
          </Panel>
        </React.Fragment>
      ))}
    </Section>
  );
}

// ---------------------------------------------------------------- Plugins

function PluginsSection() {
  const P = usePalette();
  const st = useStatus();
  const [view, setView] = useState(0); // 0 installed, 1 catalogue, 2 repositories
  const [installed, setInstalled] = useState<InstalledPlugin[] | null>(null);
  const [catalog, setCatalog] = useState<CatalogPackage[] | null>(null);
  const [repos, setRepos] = useState<PluginRepo[] | null>(null);
  const [reload, setReload] = useState(0);
  const [query, setQuery] = useState('');
  const [removing, setRemoving] = useState<InstalledPlugin | null>(null);
  const [newRepoName, setNewRepoName] = useState('');
  const [newRepoUrl, setNewRepoUrl] = useState('');
  const [restartNeeded, setRestartNeeded] = useState(false);
  const again = () => setReload(r => r + 1);
  useEffect(() => {
    full.plugins().then(setInstalled).catch(() => {});
    full.catalog().then(setCatalog).catch(() => {});
    full.repositories().then(setRepos).catch(() => {});
  }, [reload]);
  const newer = (p: InstalledPlugin) => {
    const c = catalog?.find(x => sameId(x.guid, p.id));
    return c && c.latest && compareVersions(c.latest, p.version) > 0 ? c : null;
  };
  const statusLabel = (s: string) => ({ Active: 'Active', Disabled: 'Off', Restart: 'Restart needed', Malfunctioned: 'Not working' } as Record<string, string>)[s] ?? s;
  const have = new Set((installed ?? []).map(p => idKey(p.id)));
  const q = query.trim().toLowerCase();
  const cats = new Map<string, CatalogPackage[]>();
  (catalog ?? []).filter(c => !q || c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q))
    .forEach(c => cats.set(c.category, [...(cats.get(c.category) ?? []), c]));
  return (
    <View style={{ flex: 1 }}>
      <Section title="Plugins" sub="Add-ons for your server" actions={(
        <>
          <SortChip text="Installed" selected={view === 0} onPress={() => setView(0)} />
          <SortChip text="Catalogue" selected={view === 1} onPress={() => setView(1)} />
          <SortChip text="Repositories" selected={view === 2} onPress={() => setView(2)} />
        </>
      )}>
        {restartNeeded ? (
          <RestartNote text="Restart the server to finish installing or removing plugins."
            onRestart={() => st.act("The server is restarting. It's back in about a minute.", () => admin.restart(), () => setRestartNeeded(false))} />
        ) : null}
        <StatusLine st={st} />
        {view === 0 ? (
          !installed ? <Loading /> : installed.map(p => {
            const up = newer(p);
            return (
              <Panel key={p.id}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Icon name="extension" size={26} color={p.status === 'Active' ? P.accent : P.textDim} />
                  <View style={{ width: dp(12) }} />
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: dp(8), rowGap: dp(4), alignItems: 'center' }}>
                      <Text raw style={[NovaType.Section, { color: P.text }]}>{p.name}</Text>
                      <Badge text={statusLabel(p.status)} color={p.status === 'Active' ? Fixed.green : Fixed.gold} />
                    </View>
                    <Text numberOfLines={2} style={[NovaType.Label, { color: P.textDim }]}>{`Version ${p.version}` + (p.description ? ` · ${p.description}` : '')}</Text>
                  </View>
                </View>
                <View style={{ height: dp(10) }} />
                <Buttons>
                  {up ? (
                    <NovaButton text={`Update to ${up.latest}`} icon="system_update" primary compact
                      onPress={() => st.act(`${p.name} ${up.latest} installed.`, () => full.install(up), () => { setRestartNeeded(true); again(); })} />
                  ) : null}
                  {p.status === 'Active' || p.status === 'Disabled' ? (
                    <NovaButton text={p.status === 'Active' ? 'Turn off' : 'Turn on'} icon={p.status === 'Active' ? 'toggle_off' : 'toggle_on'} compact
                      onPress={() => st.act(null, () => full.setPluginEnabled(p, p.status !== 'Active'), () => { setRestartNeeded(true); again(); })} />
                  ) : null}
                  {p.canUninstall ? <NovaButton text="Uninstall" icon="delete_outline" compact onPress={() => setRemoving(p)} /> : null}
                </Buttons>
              </Panel>
            );
          })
        ) : view === 1 ? (
          <>
            <NovaTextField value={query} onChangeText={setQuery} label="" placeholder="Search the catalogue" icon="search" returnKeyType="search" />
            {!catalog ? <Loading /> : [...cats.keys()].sort().map(cat => (
              <React.Fragment key={cat}>
                <Label text={cat} />
                {cats.get(cat)!.map(c => (
                  <View key={c.guid + c.name} style={{ flexDirection: 'row', alignItems: 'center', borderRadius: dp(14), backgroundColor: '#FFFFFF14', padding: dp(12) }}>
                    <View style={{ flex: 1 }}>
                      <Text style={[NovaType.Button, { color: P.text }]}>{c.name}</Text>
                      <Text numberOfLines={2} style={[NovaType.Label, { fontSize: sp(12), color: P.textDim }]}>{c.description}</Text>
                    </View>
                    <View style={{ width: dp(10) }} />
                    {have.has(idKey(c.guid)) ? <Badge text="Installed" color={Fixed.green} />
                      : <NovaButton text="Install" icon="download" compact
                        onPress={() => st.act(`${c.name} installed.`, () => full.install(c), () => { setRestartNeeded(true); again(); })} />}
                  </View>
                ))}
              </React.Fragment>
            ))}
          </>
        ) : !repos ? <Loading /> : (
          <>
            {repos.map(r => (
              <View key={r.url + r.name} style={{ flexDirection: 'row', alignItems: 'center', borderRadius: dp(14), backgroundColor: '#FFFFFF14', paddingLeft: dp(12), paddingRight: dp(6), paddingVertical: dp(8) }}>
                <View style={{ flex: 1 }}>
                  <Text style={[NovaType.Button, { color: P.text }]}>{r.name}</Text>
                  <Text numberOfLines={1} style={[NovaType.Label, { fontSize: sp(12), color: P.textDim }]}>{r.url}</Text>
                </View>
                <SmallIconButton icon="delete_outline" onPress={() => st.act(`Removed ${r.name}.`, () => full.saveRepositories(repos.filter(x => x !== r)), again)} />
              </View>
            ))}
            <Label text="Add a repository" />
            <Panel>
              <NovaTextField value={newRepoName} onChangeText={setNewRepoName} label="Name" placeholder="Torvia" />
              <View style={{ height: dp(8) }} />
              <NovaTextField value={newRepoUrl} onChangeText={setNewRepoUrl} label="Address (manifest.json)" placeholder="https://…/manifest.json" keyboardType="url" returnKeyType="done" />
              <View style={{ height: dp(10) }} />
              <Buttons>
                <NovaButton text="Add" icon="add" primary onPress={() => {
                  if (!newRepoName.trim() || !newRepoUrl.trim().startsWith('http')) {
                    st.setNote({ text: 'Enter a name and an address starting with http.', ok: false });
                    return;
                  }
                  const r = { name: newRepoName.trim(), url: newRepoUrl.trim(), enabled: true };
                  st.act(`Added ${r.name}.`, () => full.saveRepositories([...repos, r]), () => { setNewRepoName(''); setNewRepoUrl(''); again(); });
                }} />
              </Buttons>
            </Panel>
          </>
        )}
      </Section>
      {removing ? (
        <Ask title={`Uninstall ${removing.name}?`} body="It's removed when the server restarts." confirmText="Uninstall"
          onConfirm={() => {
            const p = removing;
            setRemoving(null);
            st.act(`${p.name} will be removed at the next restart.`, () => full.uninstallPlugin(p), () => { setRestartNeeded(true); again(); });
          }}
          onDismiss={() => setRemoving(null)} />
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------- Server settings

function ServerSettingsSection() {
  return (
    <Section title="Server" sub="Name, languages, sign-in and look of the server">
      <ConfigPanel name="" title="General" sub="" rows={c => (
        <>
          <TextRow title="Server name" value={c.str('ServerName')} placeholder="Jellyfin" onChange={v => c.set('ServerName', v)} />
          <TextRow title="Language for titles and stories" value={c.str('PreferredMetadataLanguage')} placeholder="en" onChange={v => c.set('PreferredMetadataLanguage', v.trim())} />
          <TextRow title="Country (for ratings)" value={c.str('MetadataCountryCode')} placeholder="IN" onChange={v => c.set('MetadataCountryCode', v.trim().toUpperCase())} />
          <ToggleRow title="Quick Connect" desc="Sign in TVs and other devices with a 6-digit code" checked={c.bool('QuickConnectAvailable')} onChange={v => c.set('QuickConnectAvailable', v)} />
          {/* (Two settings since Jellyfin 10.11, one before) */}
          {c.has('EnableGroupingIntoCollections') ? <ToggleRow title="Group movies into collections" desc="Show box sets instead of each movie in the library" checked={c.bool('EnableGroupingIntoCollections')} onChange={v => c.set('EnableGroupingIntoCollections', v)} /> : null}
          {c.has('EnableGroupingMoviesIntoCollections') ? <ToggleRow title="Group movies into collections" desc="Show box sets instead of each movie in the library" checked={c.bool('EnableGroupingMoviesIntoCollections')} onChange={v => c.set('EnableGroupingMoviesIntoCollections', v)} /> : null}
          {c.has('EnableGroupingShowsIntoCollections') ? <ToggleRow title="Group shows into collections" desc="Show box sets instead of each show in the library" checked={c.bool('EnableGroupingShowsIntoCollections')} onChange={v => c.set('EnableGroupingShowsIntoCollections', v)} /> : null}
          <ToggleRow title="Specials inside their seasons" desc="Show special episodes where they aired" checked={c.bool('DisplaySpecialsWithinSeasons')} onChange={v => c.set('DisplaySpecialsWithinSeasons', v)} />
          <ToggleRow title="Folder view" desc="Let people browse plain folders as well" checked={c.bool('EnableFolderView')} onChange={v => c.set('EnableFolderView', v)} />
          <NumberRow title="Wait before scanning a changed folder" desc="Seconds after a file changes" value={c.int('LibraryMonitorDelay', 60)} step={10} min={0} max={600}
            show={v => `${v} s`} onChange={v => c.set('LibraryMonitorDelay', v)} />
          <NumberRow title="Keep the activity log" desc="Days" value={c.int('ActivityLogRetentionDays', 30)} step={5} min={0} max={365}
            show={v => (v === 0 ? 'Forever' : `${v} days`)} onChange={v => c.set('ActivityLogRetentionDays', v)} />
          <NumberRow title="Keep log files" desc="Days" value={c.int('LogFileRetentionDays', 3)} step={1} min={1} max={60}
            show={v => `${v} days`} onChange={v => c.set('LogFileRetentionDays', v)} />
        </>
      )} />
      <ConfigPanel name="branding" title="Sign-in page and look" sub="What people see on the Jellyfin web page" rows={c => (
        <>
          <ToggleRow title="Splash screen" desc="Show the splash picture while the web page loads" checked={c.bool('SplashscreenEnabled')} onChange={v => c.set('SplashscreenEnabled', v)} />
          <LongTextRow title="Message on the sign-in page" value={c.str('LoginDisclaimer')} onChange={v => c.set('LoginDisclaimer', v)} />
          <LongTextRow title="Custom CSS (web theme)" value={c.str('CustomCss')} mono onChange={v => c.set('CustomCss', v)} />
        </>
      )} />
    </Section>
  );
}

// ---------------------------------------------------------------- Networking

function NetworkSection() {
  return (
    <Section title="Networking" sub="Ports, addresses and remote access">
      <ConfigPanel name="network" title="Network" sub="Changes take effect after a restart." note="Careful: wrong values here can make the server unreachable." rows={c => (
        <>
          <ToggleRow title="Remote access" desc="Allow connections from outside your home network" checked={c.bool('EnableRemoteAccess')} onChange={v => c.set('EnableRemoteAccess', v)} />
          <TextRow title="Base URL" value={c.str('BaseUrl')} placeholder="(none)" onChange={v => c.set('BaseUrl', v.trim())} />
          <PortRow title="HTTP port (local)" value={c.int('InternalHttpPort', 8096)} onChange={v => c.set('InternalHttpPort', v)} />
          <PortRow title="HTTP port (public)" value={c.int('PublicHttpPort', 8096)} onChange={v => c.set('PublicHttpPort', v)} />
          <ToggleRow title="HTTPS" desc="Needs a certificate set on the server" checked={c.bool('EnableHttps')} onChange={v => c.set('EnableHttps', v)} />
          <ToggleRow title="Require HTTPS" desc="Refuse plain HTTP from outside" checked={c.bool('RequireHttps')} onChange={v => c.set('RequireHttps', v)} />
          <PortRow title="HTTPS port (local)" value={c.int('InternalHttpsPort', 8920)} onChange={v => c.set('InternalHttpsPort', v)} />
          <PortRow title="HTTPS port (public)" value={c.int('PublicHttpsPort', 8920)} onChange={v => c.set('PublicHttpsPort', v)} />
          <ToggleRow title="IPv6" checked={c.bool('EnableIPv6')} onChange={v => c.set('EnableIPv6', v)} />
          <TextRow title="Local networks (comma separated)" value={c.list('LocalNetworkSubnets')} placeholder="192.168.1.0/24" onChange={v => c.setList('LocalNetworkSubnets', v)} />
          <TextRow title="Known proxies (comma separated)" value={c.list('KnownProxies')} placeholder="127.0.0.1" onChange={v => c.setList('KnownProxies', v)} />
        </>
      )} />
    </Section>
  );
}

// ---------------------------------------------------------------- API keys

function ApiKeysSection() {
  const P = usePalette();
  const st = useStatus();
  const { data: keys, error, reload } = useLoad(() => full.apiKeys(), []);
  const [adding, setAdding] = useState(false);
  const [revoking, setRevoking] = useState<ApiKey | null>(null);
  // A TV can't copy: the whole key is shown when asked for
  const [shownKey, setShownKey] = useState<string | null>(null);
  return (
    <View style={{ flex: 1 }}>
      <Section title="API keys" sub="Keys for other programs (bots, Sonarr, Radarr…) to use the server"
        actions={<NovaButton text="New key" icon="add" primary onPress={() => setAdding(true)} />}>
        <StatusLine st={st} />
        {!keys ? (error ? <Note notice={{ text: error, ok: false }} /> : <Loading />)
          : !keys.length ? <Note notice={{ text: 'No API keys yet.', ok: true }} />
          : keys.map(k => (
            <View key={k.token} style={{ flexDirection: 'row', alignItems: 'center', borderRadius: dp(14), backgroundColor: '#FFFFFF14', paddingLeft: dp(14), paddingRight: dp(6), paddingVertical: dp(10) }}>
              <Icon name="key" size={22} color={P.accent} />
              <View style={{ width: dp(12) }} />
              <View style={{ flex: 1 }}>
                <Text style={[NovaType.Button, { color: P.text }]}>{k.app || 'Key'}</Text>
                <Text style={[NovaType.Label, { fontSize: sp(12), color: shownKey === k.token ? P.text : P.textDim }]}>
                  {(shownKey === k.token ? k.token : k.token.slice(0, 6) + '••••••••' + k.token.slice(-4)) + '  ·  ' + exact(k.created)}
                </Text>
              </View>
              <NovaButton text={shownKey === k.token ? 'Hide' : 'Show'} icon="key" compact onPress={() => setShownKey(s => (s === k.token ? null : k.token))} />
              <SmallIconButton icon="delete_outline" onPress={() => setRevoking(k)} />
            </View>
          ))}
      </Section>
      {adding ? (
        <RenameDialog current="" title="New API key" hint="Name the program that will use it (for example: Telegram bot)." onDismiss={() => setAdding(false)}
          onSave={name => {
            setAdding(false);
            if (name.trim()) st.act(`Key made for ${name}. Show it in the list.`, () => full.createApiKey(name), reload);
          }} />
      ) : null}
      {revoking ? (
        <Ask title={`Revoke the key for ${revoking.app}?`} body="Programs using this key stop working." confirmText="Revoke"
          onConfirm={() => { const k = revoking; setRevoking(null); st.act('Key revoked.', () => full.revokeApiKey(k.token), reload); }}
          onDismiss={() => setRevoking(null)} />
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------- Logs

function LogsSection() {
  const P = usePalette();
  const { data: logs, error } = useLoad(() => full.logs(), []);
  const [open, setOpen] = useState<string | null>(null);
  const [last, setLast] = useState<string | null>(null);
  if (open) return <LogView name={open} onClose={() => setOpen(null)} />;
  return (
    <Section title="Logs" sub="The server's log files, newest first">
      {!logs ? (error ? <Note notice={{ text: error, ok: false }} /> : <Loading />) : logs.map((l: LogFile) => (
        <FocusSurface key={l.name} onPress={() => { setOpen(l.name); setLast(l.name); }} radius={14} focusedScale={1.01} glow={false} hasTVPreferredFocus={l.name === last}>
          {f => (
            <View style={{ flexDirection: 'row', alignItems: 'center', padding: dp(12), backgroundColor: f ? '#FFFFFF26' : '#FFFFFF14' }}>
              <Icon name="description" size={22} color={P.textDim} />
              <View style={{ width: dp(12) }} />
              <View style={{ flex: 1 }}>
                <Text style={[NovaType.Button, { color: P.text }]}>{l.name}</Text>
                <Text style={[NovaType.Label, { fontSize: sp(12), color: P.textDim }]}>{formatSize(l.size) + '  ·  ' + exact(l.modified)}</Text>
              </View>
              <Icon name="chevron_right" size={22} color={P.textDim} />
            </View>
          )}
        </FocusSurface>
      ))}
    </Section>
  );
}

/** One log file: ▲ ▼ scroll it; at the top ▲ goes back to the buttons */
function LogView({ name, onClose }: { name: string; onClose: () => void }) {
  const P = usePalette();
  const [text, setText] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const scroll = useRef<ScrollView>(null);
  const y = useRef(0);
  const [atTop, setAtTop] = useState(false);
  // A short log doesn't scroll at all: then ▲ goes straight back to the buttons
  const boxH = useRef(0);
  const contentH = useRef(0);
  const checkFits = () => {
    if (boxH.current > 0 && contentH.current > 0 && contentH.current <= boxH.current + 2) setAtTop(true);
  };
  const boxRef = useRef<any>(null);
  const [self, setSelf] = useState<number | undefined>(undefined);
  useBack(true, onClose);
  useEffect(() => {
    full.logTail(name).then(setText).catch(e => setText(`Couldn't read it: ${errText(e)}`));
  }, [name]);
  useEffect(() => {
    if (text === null) return;
    // The newest lines are at the bottom
    const t = setTimeout(() => scroll.current?.scrollToEnd({ animated: false }), 120);
    return () => clearTimeout(t);
  }, [text]);
  useEffect(() => {
    try {
      setSelf(findNodeHandle(boxRef.current) ?? undefined);
    } catch {
      // ignore
    }
  }, [text]);
  useTVEventHandler((e: HWEvent) => {
    if (!focused || e.eventKeyAction !== 0) return;
    if (e.eventType === 'down') scroll.current?.scrollTo({ y: y.current + dp(320), animated: true });
    else if (e.eventType === 'up' && !atTop) scroll.current?.scrollTo({ y: Math.max(0, y.current - dp(320)), animated: true });
  });
  const chunks: string[] = [];
  if (text !== null) {
    const lines = text.trimEnd().split('\n');
    for (let i = 0; i < lines.length; i += 150) chunks.push(lines.slice(i, i + 150).join('\n'));
  }
  return (
    <View style={{ flex: 1 }}>
      <SectionTop title={name} sub="The newest lines are at the bottom · ▲ ▼ scroll">
        <NovaButton text="Back to logs" icon="arrow_back" onPress={onClose} />
      </SectionTop>
      {text === null ? <Loading /> : (
        <Pressable
          ref={boxRef}
          hasTVPreferredFocus
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          nextFocusDown={self}
          nextFocusUp={atTop ? undefined : self}
          style={{
            flex: 1, marginLeft: dp(4), marginRight: dp(SIDE), marginBottom: dp(20), borderRadius: dp(14), overflow: 'hidden',
            backgroundColor: '#00000033', borderWidth: dp(focused ? 2 : 1), borderColor: focused ? P.accent : Fixed.stroke,
          }}
        >
          <ScrollView ref={scroll} focusable={false} contentContainerStyle={{ padding: dp(14) }}
            onLayout={e => {
              boxH.current = e.nativeEvent.layout.height;
              checkFits();
            }}
            onContentSizeChange={(_w, h) => {
              contentH.current = h;
              checkFits();
            }}
            onScroll={e => {
              y.current = e.nativeEvent.contentOffset.y;
              setAtTop(y.current <= 2);
            }} scrollEventThrottle={100}>
            {chunks.map((c, i) => <Text key={i} style={[NovaType.Label, { fontSize: sp(11), lineHeight: sp(15), color: P.text }]}>{c}</Text>)}
          </ScrollView>
        </Pressable>
      )}
    </View>
  );
}

// ---------------------------------------------------------------- Backups

function BackupsSection() {
  const P = usePalette();
  const st = useStatus();
  const { data: list, reload } = useLoad(async () => (await full.backups()) ?? [], []);
  return (
    <Section title="Backups" sub="A copy of the server's database and settings"
      actions={<NovaButton text="Make a backup" icon="backup" primary onPress={() => st.act('Backup made.', () => full.createBackup(), reload)} />}>
      <StatusLine st={st} />
      {!list ? <Loading /> : !list.length ? <Note notice={{ text: 'No backups yet.', ok: true }} /> : list.map(([path, date]) => (
        <FocusCard key={path}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Icon name="backup" size={22} color={P.accent} />
            <View style={{ width: dp(12) }} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={[NovaType.Button, { color: P.text }]}>{path.split(/[\\/]/).pop() || path}</Text>
              <Text numberOfLines={1} style={[NovaType.Label, { fontSize: sp(12), color: P.textDim }]}>{exact(date) + '  ·  ' + path}</Text>
            </View>
          </View>
        </FocusCard>
      ))}
      <Hint faint text="To bring a backup back, use the Jellyfin web page on a computer (it restarts the server)." />
    </Section>
  );
}

// ---------------------------------------------------------------- Torvia

/** Torvia's settings while you change them: what the server has, and what you changed */
function useTorviaEdit() {
  const [cfg, setCfg] = useState<any>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [changes, setChanges] = useState<Record<string, unknown>>({});
  const [saved, setSaved] = useState(0);
  const status = useStatus();
  const load = () =>
    torviaSettings.config()
      .then(c => {
        setCfg(c);
        setLoadError(null);
      })
      .catch(e => setLoadError(errText(e, "Couldn't read Torvia's settings.")));
  useEffect(() => {
    load();
  }, []);
  const has = (k: string) => Object.prototype.hasOwnProperty.call(changes, k);
  const raw = (k: string): unknown => (has(k) ? changes[k] : cfg?.[k] ?? undefined);
  const s = (k: string) => {
    const v = raw(k);
    return v === undefined || v === null ? '' : String(v);
  };
  const b = (k: string) => raw(k) === true;
  const i = (k: string, def: number) => {
    const n = Number(raw(k));
    return raw(k) === undefined || raw(k) === null || raw(k) === '' || !isFinite(n) ? def : Math.trunc(n);
  };
  const ids = (k: string): string[] => {
    const v = raw(k);
    return Array.isArray(v) ? v.map(String) : [];
  };
  const set = (k: string, v: unknown) => {
    const orig = cfg?.[k];
    setChanges(c => {
      const n = { ...c };
      if (JSON.stringify(orig ?? null) === JSON.stringify(v) || ((orig === undefined || orig === null) && v === '')) delete n[k];
      else n[k] = v;
      return n;
    });
  };
  const dirty = Object.keys(changes).length > 0;
  const save = () => {
    if (!dirty) return;
    const send = { ...changes };
    status.act('Saved. Torvia uses the new settings right away.', () => torviaSettings.save(send), () => {
      setChanges({});
      load();
      setSaved(x => x + 1);
    });
  };
  const undo = () => setChanges({});
  return { cfg, loadError, changes, has, raw, s, b, i, ids, set, dirty, save, undo, saved, status };
}
type TorviaEdit = ReturnType<typeof useTorviaEdit>;

function TorviaTab({ t, part, reload }: { t: TorviaAdminInfo; part: number; reload: () => void }) {
  // The same four parts as Torvia's own settings page on the server, plus its version and updates
  const st = useTorviaEdit();
  return (
    <View style={{ flex: 1 }}>
      <SectionTop title={part === 0 ? 'Torvia' : `Torvia · ${TORVIA_PARTS[part]}`} sub={`Version ${t.installedVersion ?? '?'} · every Torvia setting, in one place`}>
        {st.dirty ? (
          <>
            <Text style={[NovaType.Label, { color: Fixed.gold }]}>Unsaved changes</Text>
            <NovaButton text="Save settings" icon="save" primary onPress={st.save} />
          </>
        ) : null}
      </SectionTop>
      <View style={{ paddingLeft: dp(4) }}><StatusLine st={st.status} /></View>
      {!st.cfg ? (
        st.loadError ? <View style={{ paddingLeft: dp(4) }}><Note notice={{ text: st.loadError, ok: false }} /></View> : <Loading />
      ) : part === 0 ? <TorviaOverview st={st} />
        : part === 1 ? <TorviaLibrary st={st} />
        : part === 2 ? <TorviaSearchPart st={st} />
        : part === 3 ? <TorviaPushPart st={st} t={t} />
        : part === 4 ? <TorviaLivePart st={st} />
        : <SectionBody><TorviaVersion t={t} reload={reload} /></SectionBody>}
    </View>
  );
}

function SaveBar({ st }: { st: TorviaEdit }) {
  if (!st.dirty) return null;
  return (
    <Buttons gap={12}>
      <NovaButton text="Save settings" icon="save" primary onPress={st.save} />
      <NovaButton text="Undo changes" icon="undo" onPress={st.undo} />
    </Buttons>
  );
}

/** A folder or link written out (a TV can't copy, so it's there to read) */
function Mono({ text }: { text: string }) {
  const P = usePalette();
  return <Text selectable style={[NovaType.Label, { fontSize: sp(12), color: P.textDim }]}>{text}</Text>;
}

/** This TV's time zone, for Torvia's daily limit and monthly counter */
function myTimeZone(): string {
  try {
    const z = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (z && z !== 'UTC' && z.includes('/')) return z;
  } catch {
    // no time zone names here
  }
  const off = -new Date().getTimezoneOffset();
  const h = Math.floor(Math.abs(off) / 60);
  const m = Math.abs(off) % 60;
  return `${off < 0 ? '-' : '+'}${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

// ---------- Overview: sync, numbers, folders, bandwidth saved ----------

function TorviaOverview({ st }: { st: TorviaEdit }) {
  const P = usePalette();
  const syncSt = useStatus();
  const [syncing, setSyncing] = useState(0);
  const [showLink, setShowLink] = useState(false);
  const [openSkipped, setOpenSkipped] = useState(false);
  // After "Sync now": look again every 5 seconds for a minute, like Torvia's page
  const started = useRef(0);
  const { data: s, error: err, reload } = useLoad(() => torviaSettings.status(), [syncing],
    () => (syncing > 0 && Date.now() - started.current < 60000 ? 5000 : null));
  const last = objOf(s, 'last');
  const finished = str(last, 'FinishedUtc') || null;
  const ok = bool(last, 'Ok');
  const msg = str(last, 'Message');
  const stt = objOf(s, 'stats');
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const byTag = bool(s, 'byTag');
  const rows: Array<[string, string, string]> = [];
  if (s) {
    if (byTag) objects(arrOf(last, 'Tags')).forEach(tg => rows.push(['Tag', `${str(tg, 'Tag')} · ${int(tg, 'Titles') ?? 0} titles`, str(tg, 'Path')]));
    rows.push(['Movies', byTag ? 'Untagged movies' : 'Movies', str(s, 'moviesPath')]);
    rows.push(['Shows', byTag ? 'Untagged shows' : 'Shows', str(s, 'showsPath')]);
  }
  const skipped = arrOf(last, 'Skipped').map(String);
  const key = str(s, 'refreshKey');
  return (
    <SectionBody>
      {err ? <Note notice={{ text: `Couldn't read Torvia's status: ${err}`, ok: false }} /> : null}
      <View style={{ flexDirection: 'row', columnGap: dp(12) }}>
        {['Movies', 'Shows', 'Episodes'].map(k => (
          <Panel key={k} style={{ flex: 1 }}>
            <Text numberOfLines={1} style={[NovaType.Title, { fontSize: sp(26), color: P.text }]}>{finished ? grouped(int(last, k) ?? 0) : '—'}</Text>
            <Text style={[NovaType.Label, { color: P.textDim }]}>{k === 'Shows' ? 'Series' : k}</Text>
          </Panel>
        ))}
      </View>
      <Label text="Sync with TorBox" />
      <Panel>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Icon name="sync" size={26} color={P.accent} />
          <View style={{ width: dp(12) }} />
          <View style={{ flex: 1 }}>
            <Text style={[NovaType.Section, { color: finished && !ok ? Fixed.rose : P.text }]}>
              {!finished ? 'Not synced yet' : (ok ? '● ' : '✕ ') + 'Last sync ' + ago(finished)}
            </Text>
            {msg ? <Text style={[NovaType.Label, { color: finished && !ok ? Fixed.rose : P.textDim }]}>{msg}</Text> : null}
          </View>
        </View>
        <View style={{ height: dp(12) }} />
        <Buttons gap={12}>
          <NovaButton text="Sync now" icon="sync" primary onPress={() => syncSt.act("Sync started. New titles show up when it's done.", () => torviaSettings.sync(), () => {
            started.current = Date.now();
            setSyncing(x => x + 1);
          })} />
          {key ? <NovaButton text={showLink ? 'Hide refresh link' : 'Show refresh link'} icon="link" onPress={() => setShowLink(v => !v)} /> : null}
        </Buttons>
        {showLink && key ? <View style={{ marginTop: dp(8) }}><Mono text={torviaSettings.base(st.s('PublicServerUrl')) + '/PhoenicxTorBox/Refresh?key=' + key} /></View> : null}
        <View style={{ height: dp(6) }} />
        <Text style={[NovaType.Label, { fontSize: sp(12), color: P.textFaint }]}>
          The refresh link starts a sync when it's opened in any browser, without signing in. Keep it private.
        </Text>
        <StatusLine st={syncSt} />
      </Panel>

      {stt ? (
        <>
          <Label text={`Bandwidth saved · ${MONTHS[now.getMonth()]} ${now.getFullYear()}`} />
          <FocusCard>
            <Text style={[NovaType.Title, { fontSize: sp(32), color: P.accent }]}>{formatSize(long(stt, 'MonthBytes') * 2)}</Text>
            <Text style={[NovaType.Label, { color: P.textDim }]}>Server traffic avoided by streaming straight from TorBox</Text>
            <View style={{ height: dp(10) }} />
            <KeyValue k="TorBox → server (download)" v={formatSize(long(stt, 'MonthBytes'))} />
            <KeyValue k="Server → apps (upload)" v={formatSize(long(stt, 'MonthBytes'))} />
            <KeyValue k="Total" v={formatSize(long(stt, 'MonthBytes') * 2)} color={P.accent} />
            <View style={{ height: dp(6) }} />
            <Text style={[NovaType.Label, { fontSize: sp(12), color: P.textFaint }]}>
              {`${int(stt, 'MonthPlays') ?? 0} plays · ${Math.round(long(stt, 'MonthSeconds') / 360) / 10} h watched · starts from zero on ${next.getDate()} ${MONTHS[next.getMonth()]}`}
            </Text>
          </FocusCard>
        </>
      ) : null}

      {s ? (
        <>
          <Label text="Library folders" />
          <Panel>
            <Text style={[NovaType.Label, { color: P.textDim }]}>
              Add each folder as its own library (Dashboard → Libraries → Add): type Movies for movie folders and Shows for series. Don't add the parent folder.
            </Text>
            <View style={{ height: dp(10) }} />
            {byTag && rows.length === 2 ? <Text style={[NovaType.Label, { color: P.textFaint }]}>Tag folders appear here after a sync, once downloads on TorBox have tags.</Text> : null}
            {rows.map(([type, nm, path]) => (
              <View key={type + nm + path} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: dp(5) }}>
                <Badge text={type} color={P.accent} />
                <View style={{ width: dp(10) }} />
                <View style={{ flex: 1 }}>
                  <Text style={[NovaType.Button, { color: P.text }]}>{nm}</Text>
                  <Mono text={path} />
                </View>
              </View>
            ))}
            {skipped.length ? (
              <>
                <View style={{ height: dp(8) }} />
                <Text style={[NovaType.Label, { color: Fixed.gold }]}>
                  {(openSkipped ? '▾ ' : '▸ ') + `${skipped.length} file name(s) could not be read. Fix them with Name fixes (Library & playback).`}
                </Text>
                <Buttons><NovaButton text={openSkipped ? 'Hide' : 'Show them'} compact onPress={() => setOpenSkipped(v => !v)} /></Buttons>
                {openSkipped ? <Mono text={skipped.join('\n')} /> : null}
              </>
            ) : null}
          </Panel>
        </>
      ) : null}
      <Buttons><NovaButton text="Refresh" icon="refresh" onPress={reload} /></Buttons>
    </SectionBody>
  );
}

// ---------- Library & playback ----------

function TorviaLibrary({ st }: { st: TorviaEdit }) {
  const P = usePalette();
  const keySt = useStatus();
  const checkSt = useStatus();
  const missSt = useStatus();
  const [plan, setPlan] = useState<any>(null);
  const [steps, setSteps] = useState<any[]>([]);
  useEffect(() => {
    torviaSettings.testKey().then(setPlan).catch(() => {});
  }, [st.saved]);
  const intervals: Array<[number, string]> = [[30, 'Every 30 minutes'], [60, 'Every hour'], [120, 'Every 2 hours'], [180, 'Every 3 hours'], [360, 'Every 6 hours'],
    [720, 'Every 12 hours'], [1440, 'Once a day'], [0, 'Only at startup and with Sync now']];
  const cur = st.i('SyncIntervalMinutes', 180);
  if (!intervals.some(x => x[0] === cur)) intervals.push([cur, `Every ${cur} minutes`]);

  let planRows: ReactNode = null;
  if (plan && bool(plan, 'ok') && str(plan, 'plan')) {
    const exp = str(plan, 'expiresUtc') || null;
    let expRow: ReactNode = null;
    if (exp && str(plan, 'plan') !== 'Free') {
      const ms = parseUtc(exp);
      if (ms !== null) {
        const days = Math.ceil((ms - Date.now()) / 86400000);
        const left = days < 0 ? '' : days === 0 ? ' (today)' : days === 1 ? ' (1 day left)' : ` (${days} days left)`;
        const d = new Date(ms);
        expRow = <KeyValue k={days < 0 ? 'Expired' : bool(plan, 'autoRenews') ? 'Renews' : 'Expires'}
          v={`${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getFullYear()}${left}`}
          color={days < 0 ? Fixed.rose : days <= 7 ? Fixed.gold : P.text} />;
      }
    }
    planRows = <View style={{ marginTop: dp(10) }}><KeyValue k="Plan" v={str(plan, 'plan')} />{expRow}</View>;
  }

  return (
    <SectionBody>
      <Label text="TorBox connection" />
      <Panel>
        <Text style={[NovaType.Label, { color: P.textDim }]}>The key stays on the server. Apps never see it. Find it at torbox.app → Settings → API key.</Text>
        <View style={{ height: dp(10) }} />
        <TextRow title="TorBox API key" value={st.s('TorBoxApiKey')} password onChange={v => st.set('TorBoxApiKey', v.trim())} />
        {planRows}
        <View style={{ height: dp(10) }} />
        <Buttons>
          <NovaButton text="Test key" icon="key" compact onPress={() => {
            if (st.has('TorBoxApiKey')) {
              keySt.setNote({ text: 'Save the new key first, then test it.', ok: false });
              return;
            }
            keySt.setBusy(true);
            torviaSettings.testKey()
              .then(r => {
                keySt.setNote({ text: (bool(r, 'ok') ? '✓ ' : '✕ ') + str(r, 'message'), ok: bool(r, 'ok') });
                setPlan(r);
              })
              .catch(() => keySt.setNote({ text: "Couldn't check the key.", ok: false }))
              .finally(() => keySt.setBusy(false));
          }} />
        </Buttons>
        <StatusLine st={keySt} />
      </Panel>

      <Label text="Sync" />
      <Panel>
        <ChoiceRow title="How often Torvia checks TorBox" desc="For new and removed titles." options={intervals.map(([k, l]) => [String(k), l] as [string, string])}
          value={String(cur)} onChange={v => st.set('SyncIntervalMinutes', Number(v))} />
        <View style={{ height: dp(10) }} />
        <TextRow title="Time zone" value={st.s('TimeZone')} placeholder="e.g. Asia/Kolkata or +05:30 (empty = the server's clock)" onChange={v => st.set('TimeZone', v.trim())} />
        <View style={{ height: dp(6) }} />
        <Text style={[NovaType.Label, { fontSize: sp(12), color: P.textFaint }]}>Used for the daily add limit and the monthly counter.</Text>
        <View style={{ height: dp(8) }} />
        <Buttons><NovaButton text={`Use my time zone (${myTimeZone()})`} compact onPress={() => st.set('TimeZone', myTimeZone())} /></Buttons>
        <View style={{ height: dp(10) }} />
        <TextRow title="Library folder" value={st.s('LibraryPath')} placeholder="Empty = the default folder" onChange={v => st.set('LibraryPath', v.trim())} />
        <Text style={[NovaType.Label, { fontSize: sp(12), color: P.textFaint }]}>The folder on the server the titles are written to. Leave empty to use the default folder.</Text>
      </Panel>

      <Label text="Playback" />
      <Hint text="Video goes from TorBox to the app, not through the server." />
      <ToggleRow title="Play straight from TorBox" desc="Apps open the TorBox link themselves." checked={st.b('DirectToClients')} onChange={v => st.set('DirectToClients', v)} />
      <ToggleRow title="Convert when an app can't play the file"
        desc="If a browser or app can't play a file's format (for example HEVC or DTS in a browser), Jellyfin converts it, through the server, instead of the app loading forever. Off = always send the file straight from TorBox."
        checked={st.b('ConvertWhenNeeded')} onChange={v => st.set('ConvertWhenNeeded', v)} />
      <ToggleRow title="Nearest TorBox server for each viewer" desc="Your TorBox CDN setting must be on Auto." checked={st.b('NearestServerPerViewer')} onChange={v => st.set('NearestServerPerViewer', v)} />
      <TextRow title="Public server address" value={st.s('PublicServerUrl')}
        placeholder="e.g. https://jellyfin.example.com (leave empty unless videos don't start behind a reverse proxy)" onChange={v => st.set('PublicServerUrl', v.trim())} />
      <Panel>
        <Text style={[NovaType.Section, { color: P.text }]}>Check playback</Text>
        <Text style={[NovaType.Label, { color: P.textDim }]}>Tests each step with one title. Can take up to a minute.</Text>
        <View style={{ height: dp(10) }} />
        <Buttons>
          <NovaButton text="Check playback" icon="play_circle_outline" compact onPress={() => {
            setSteps([]);
            checkSt.act(null, async () => setSteps(objects(arrOf(await torviaSettings.checkPlayback(), 'steps'))));
          }} />
        </Buttons>
        <StatusLine st={checkSt} />
        {steps.map((x, i) => (
          <View key={i} style={{ flexDirection: 'row', marginTop: dp(6) }}>
            <Text style={[NovaType.Button, { color: bool(x, 'ok') ? P.accent : Fixed.rose }]}>{bool(x, 'ok') ? '✓ ' : '✕ '}</Text>
            <Text style={[NovaType.Label, { color: P.text, flex: 1 }]}>{str(x, 'name') + ': ' + str(x, 'detail')}</Text>
          </View>
        ))}
        {steps.length && steps.every(x => bool(x, 'ok')) ? (
          <Text style={[NovaType.Label, { fontSize: sp(12), color: P.textFaint, marginTop: dp(6) }]}>
            The server side works. If an app still loads forever, the app can't play that file's format or can't reach TorBox.
          </Text>
        ) : null}
      </Panel>

      <Label text="What to include" />
      <Hint text="Which TorBox downloads become library items." />
      <ToggleRow title="A folder for each TorBox tag" desc="Each tag (e.g. movies, cinema, tv-shows) can be its own library. Keep movies and series in different tags."
        checked={st.b('FoldersByTag')} onChange={v => st.set('FoldersByTag', v)} />
      <ToggleRow title="Usenet downloads" checked={st.b('IncludeUsenet')} onChange={v => st.set('IncludeUsenet', v)} />
      <ToggleRow title="Web downloads" checked={st.b('IncludeWebDownloads')} onChange={v => st.set('IncludeWebDownloads', v)} />

      {/* (Torvia 3.0.0 and later) */}
      {st.cfg && Object.prototype.hasOwnProperty.call(st.cfg, 'FillTrailers') ? (
        <>
          <Label text="Missing details" />
          <Hint text="When Jellyfin finds none, Torvia looks on TMDB in the title's own language, English and other languages. For all your movie and TV libraries." />
          <ToggleRow title="Trailers" checked={st.b('FillTrailers')} onChange={v => st.set('FillTrailers', v)} />
          <ToggleRow title="Posters" checked={st.b('FillPosters')} onChange={v => st.set('FillPosters', v)} />
          <ToggleRow title="Backdrops" checked={st.b('FillBackdrops')} onChange={v => st.set('FillBackdrops', v)} />
          <ToggleRow title="Logos" checked={st.b('FillLogos')} onChange={v => st.set('FillLogos', v)} />
          {/* (Torvia 3.0.1 and later) */}
          {Object.prototype.hasOwnProperty.call(st.cfg, 'FillBestRated') ? (
            <ToggleRow
              title="Indian movies and series: best rated picture in any language"
              desc={tr('For movies and series made in Malayalam, Tamil, Hindi, Telugu or Kannada, and the pictures switched on above. Other titles use English. New titles get it by themselves; for the ones you have, use Dashboard → Libraries → {0}.', tr('Refresh all details & pictures'))}
              checked={st.b('FillBestRated')}
              onChange={v => st.set('FillBestRated', v)}
            />
          ) : null}
          {!st.s('TmdbApiKey').trim() ? <Note notice={{ text: tr('Needs the TMDB API key under Search & Add.'), ok: false }} /> : null}
          <Text style={[NovaType.Label, { fontSize: sp(12), color: P.textFaint, paddingLeft: dp(4) }]}>Nothing you already have is replaced. New titles are done by themselves.</Text>
          {/* (Above the button, where the answer is always seen) */}
          <StatusLine st={missSt} />
          <Buttons>
            <NovaButton text="Look for the titles you have" icon="search" compact onPress={() => {
              const mine = ['FillTrailers', 'FillPosters', 'FillBackdrops', 'FillLogos', 'FillBestRated', 'TmdbApiKey'];
              if (mine.some(k => st.has(k))) {
                missSt.setNote({ text: tr('Save your changes first.'), ok: false });
                return;
              }
              missSt.act(tr('Started. With many titles it can take a while.'), async () => {
                const libs = await full.libraries();
                for (const l of libs.filter(x => x.type == null || ['movies', 'tvshows', 'mixed'].includes(x.type))) await full.findMissing(l.itemId);
              });
            }} />
          </Buttons>
        </>
      ) : null}

      <Label text="Name fixes" />
      <Hint text="Only needed when a title comes out wrong. One per line:  text in the TorBox name = Title (Year)" />
      <LongTextRow title="Name fixes" value={st.s('NameFixes')} mono onChange={v => st.set('NameFixes', v)} />

      <SaveBar st={st} />
    </SectionBody>
  );
}

// ---------- Search & Add ----------

function TorviaSearchPart({ st }: { st: TorviaEdit }) {
  const P = usePalette();
  const addSt = useStatus();
  const [status, setStatus] = useState<any>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [addsTick, setAddsTick] = useState(0);
  const [adds, setAdds] = useState<any[]>([]);
  const [removeAsk, setRemoveAsk] = useState<any>(null);
  useEffect(() => {
    torviaSettings.searchStatus().then(setStatus).catch(() => setStatus(null));
    full.users().then(setUsers).catch(() => {});
  }, [st.saved]);
  useEffect(() => {
    torviaSettings.adds(30).then(a => setAdds(objects(arrOf(a, 'items')))).catch(() => setAdds([]));
  }, [addsTick]);
  const ready = bool(status, 'ready');
  const web = torviaSettings.base(st.s('PublicServerUrl')) + '/TorviaSearch/Web';
  const tagList = st.s('Tags').split(',').map(x => x.trim()).filter(x => x);
  const tagOptions = (cur: string): Array<[string, string]> => {
    const l = tagList.map(x => [x, x] as [string, string]);
    return tagList.includes(cur) || !cur ? l : [...l, [cur, cur]];
  };
  const allowed = st.ids('AllowedUserIds');
  return (
    <View style={{ flex: 1 }}>
      <SectionBody>
        <Panel>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Icon name="search" size={26} color={P.accent} />
            <View style={{ width: dp(12) }} />
            <View style={{ flex: 1 }}>
              <Text style={[NovaType.Section, { color: status && !ready ? Fixed.rose : P.text }]}>
                {!status ? 'Search & Add' : ready ? '● Ready' : 'Needs a TMDB key below and the TorBox key (Library & playback)'}
              </Text>
              <Text style={[NovaType.Label, { color: P.textDim }]}>
                Allowed users search a title, pick a release TorBox already has, and it's added to TorBox with a tag. Torvia then brings it into the library.
              </Text>
            </View>
          </View>
          <View style={{ height: dp(10) }} />
          <Text style={[NovaType.Label, { color: P.textDim }]}>Web page for phones and computers:</Text>
          <Mono text={web} />
        </Panel>

        <Label text="Keys & sources" />
        <TextRow title="TMDB API key" value={st.s('TmdbApiKey')} password placeholder="themoviedb.org → Settings → API (v3 key or v4 token)" onChange={v => st.set('TmdbApiKey', v.trim())} />
        <TextRow title="Torrentio address" value={st.s('TorrentioUrl')} placeholder="https://torrentio.strem.fun" onChange={v => st.set('TorrentioUrl', v.trim())} />
        <Hint faint text="Default https://torrentio.strem.fun. A configured Torrentio link works too." />
        <TextRow title="Second source (optional)" value={st.s('TorrentioUrl2')} placeholder="Install or manifest link" onChange={v => st.set('TorrentioUrl2', v.trim())} />
        <Hint faint text="Searched together with the first, and the results are joined. Use it for a Torrentio link set up for other languages or sites, or another Torrentio-style source." />

        <Label text="Tags" />
        <Hint text="Use the same tags as your library folders." />
        <TextRow title="Tags users can pick" value={st.s('Tags')} placeholder="Comma separated, e.g. movies, tv-shows, cinema" onChange={v => st.set('Tags', v)} />
        {tagList.length ? (
          <>
            <ChoiceRow title="Default tag for movies" options={tagOptions(st.s('MovieTag'))} value={st.s('MovieTag')} onChange={v => st.set('MovieTag', v)} />
            <ChoiceRow title="Default tag for TV shows" options={tagOptions(st.s('TvTag'))} value={st.s('TvTag')} onChange={v => st.set('TvTag', v)} />
          </>
        ) : null}

        <Label text="Who can use it" />
        <Hint text="Admins can always use it, with no daily limit." />
        <ToggleRow title="Every user on this server" checked={st.b('AllowAllUsers')} onChange={v => st.set('AllowAllUsers', v)} />
        {!st.b('AllowAllUsers') ? (
          <Buttons gap={8}>
            {users.map(u => {
              const on = u.isAdmin || allowed.some(x => sameId(x, u.id));
              return (
                <SortChip key={u.id} text={(on ? '✓ ' : '') + u.name + (u.isAdmin ? ' · admin' : '')} selected={on} onPress={() => {
                  if (u.isAdmin) return;
                  const rest = allowed.filter(x => !sameId(x, u.id));
                  st.set('AllowedUserIds', on ? rest : [...rest, u.id]);
                }} />
              );
            })}
          </Buttons>
        ) : null}
        <NumberRow title="Daily limit per user" desc="Titles one user may add per day. Resets at midnight in the time zone set in Library & playback."
          value={st.i('DailyLimitPerUser', 10)} step={1} min={0} max={500} show={v => (v === 0 ? 'No limit' : String(v))} onChange={v => st.set('DailyLimitPerUser', v)} />

        <Label text="Options" />
        <ToggleRow title="Users can add their own magnet link or torrent file"
          desc="They pick the movie or show and a tag for it. If TorBox doesn't have it cached, TorBox downloads it, which uses one of your download slots. Admins can always do this."
          checked={st.b('AllowOwnTorrents')} onChange={v => st.set('AllowOwnTorrents', v)} />
        <ToggleRow title="Show CAM/TS releases" desc="Marked ⚠️ and always listed last." checked={st.b('ShowCam')} onChange={v => st.set('ShowCam', v)} />
        <ToggleRow title="Stream link for apps after adding" desc='Apps can offer "Play now" before the library has the title.' checked={st.b('ReturnStreamLink')} onChange={v => st.set('ReturnStreamLink', v)} />
        <SaveBar st={st} />

        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1 }}><Label text="Recent adds" /></View>
          <NovaButton text="Refresh" icon="refresh" compact onPress={() => setAddsTick(x => x + 1)} />
        </View>
        <StatusLine st={addSt} />
        <Panel>
          {!adds.length ? <Text style={[NovaType.Label, { color: P.textDim }]}>Nothing added yet.</Text> : null}
          {adds.map((a, idx) => {
            const pct = int(a, 'downloadPercent');
            return (
              <View key={str(a, 'id') || idx} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: dp(6) }}>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text numberOfLines={1} style={[NovaType.Button, { color: P.text, flexShrink: 1 }]}>{str(a, 'name') || str(a, 'title')}</Text>
                    {str(a, 'tag') ? <View style={{ marginLeft: dp(8) }}><Badge text={str(a, 'tag')} color={P.accent} /></View> : null}
                  </View>
                  <Text style={[NovaType.Label, { fontSize: sp(12), color: P.textDim }]}>
                    {[
                      str(a, 'userName') || null,
                      str(a, 'when') ? ago(str(a, 'when')) : null,
                      str(a, 'quality') || null,
                      long(a, 'size') > 0 ? formatSize(long(a, 'size')) : null,
                      pct !== null && pct >= 0 && pct <= 99 ? `downloading ${pct}%` : null,
                      str(a, 'jellyfinItemId') ? 'in the library' : null,
                    ].filter(x => x).join(' · ')}
                  </Text>
                </View>
                {bool(a, 'canRemove') ? <SmallIconButton icon="delete_outline" onPress={() => setRemoveAsk(a)} /> : null}
              </View>
            );
          })}
        </Panel>
      </SectionBody>
      {removeAsk ? (
        <Ask title="Remove this add?" body={`"${str(removeAsk, 'name') || str(removeAsk, 'title')}" is removed, and deleted from TorBox when nobody else needs it.`} confirmText="Remove"
          onConfirm={() => {
            const a = removeAsk;
            setRemoveAsk(null);
            addSt.setBusy(true);
            torviaSettings.removeAdd(str(a, 'id'))
              .then(m => addSt.setNote({ text: m, ok: true }))
              .catch(e => addSt.setNote({ text: errText(e, "Couldn't remove it."), ok: false }))
              .finally(() => {
                addSt.setBusy(false);
                setAddsTick(x => x + 1);
              });
          }}
          onDismiss={() => setRemoveAsk(null)} />
      ) : null}
    </View>
  );
}

// ---------- Notifications (push) and messages ----------

// ---------- Live TV: up to five playlists, and who gets them (Android 2.7.x) ----------

function TorviaLivePart({ st }: { st: TorviaEdit }) {
  const P = usePalette();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const c0 = useStatus();
  const c1 = useStatus();
  const c2 = useStatus();
  const c3 = useStatus();
  const c4 = useStatus();
  const checks = [c0, c1, c2, c3, c4];
  useEffect(() => {
    full.users().then(setUsers).catch(() => {});
  }, []);
  // Saved: your own Live TV shows it right away
  useEffect(() => {
    if (st.saved > 0) LiveTv.askServer();
  }, [st.saved]);
  if (!st.cfg || !Object.prototype.hasOwnProperty.call(st.cfg, 'LivePlaylists')) {
    return <SectionBody><Note notice={{ text: tr('Live TV playlists need Torvia 2.0.0.6 or newer. Update Torvia first.'), ok: false }} /></SectionBody>;
  }
  // Each playlist keeps its place: an empty one in the middle stays empty
  const parsed = st.ids('LivePlaylists').map(x => {
    try {
      return typeof x === 'string' ? JSON.parse(x) : x;
    } catch {
      return {};
    }
  });
  const rawList = st.raw('LivePlaylists');
  const objs: any[] = Array.isArray(rawList) ? rawList.map((o: any, i: number) => (o && typeof o === 'object' ? o : parsed[i] ?? {})) : [];
  const slots = Array.from({ length: 5 }, (_, i) => objs[i] ?? {});
  const set = (i: number, name?: string, url?: string, on?: boolean) => {
    const l = slots.map((o, n) => {
      const me = n === i;
      return { Name: me && name !== undefined ? name : String(o.Name ?? ''), Url: me && url !== undefined ? url : String(o.Url ?? ''), Enabled: me && on !== undefined ? on : o.Enabled === true };
    });
    while (l.length && !l[l.length - 1].Name && !l[l.length - 1].Url && !l[l.length - 1].Enabled) l.pop();
    st.set('LivePlaylists', l);
  };
  const allowed = st.ids('LiveAllowedUserIds');
  return (
    <SectionBody>
      <Hint text={tr('M3U playlists you add here show as Live TV for the people you choose, on all their devices. The links stay on the server.')} />
      {slots.map((o, i) => {
        const url = String(o.Url ?? '');
        const nm = String(o.Name ?? '').trim();
        return (
          <View key={i}>
            <Label text={tr('Playlist {0}', i + 1) + (nm ? ` · ${nm}` : '')} />
            <Panel>
              <TextRow title={tr('Name')} value={String(o.Name ?? '')} onChange={v => set(i, v)} />
              <View style={{ height: dp(8) }} />
              {/* A new link is meant to be used: switched on with it */}
              <TextRow title={tr('M3U link')} value={url} placeholder="https://…" onChange={v => {
                const u = v.trim();
                set(i, undefined, u, !url && u ? true : !u ? false : undefined);
              }} />
              {url ? (
                <>
                  <View style={{ height: dp(8) }} />
                  <ToggleRow title={tr('Switched on')} checked={o.Enabled === true} onChange={v => set(i, undefined, undefined, v)} />
                  <View style={{ height: dp(10) }} />
                  <Buttons gap={10}>
                    <NovaButton text={tr('Check')} icon="search" compact onPress={() => {
                      const s = checks[i];
                      s.setNote(null);
                      s.setBusy(true);
                      torviaSettings.checkPlaylist(url)
                        .then(r => s.setNote(r?.ok ? { text: '✓ ' + channelCount(Number(r.channels ?? 0)), ok: true } : { text: '✕ ' + String(r?.error ?? ''), ok: false }))
                        .catch(e => s.setNote({ text: '✕ ' + errText(e, ''), ok: false }))
                        .finally(() => s.setBusy(false));
                    }} />
                    <NovaButton text={tr('Remove')} icon="delete_outline" compact onPress={() => {
                      checks[i].setNote(null);
                      set(i, '', '', false);
                    }} />
                  </Buttons>
                  <StatusLine st={checks[i]} />
                </>
              ) : null}
            </Panel>
          </View>
        );
      })}
      <Label text={tr('Who gets them')} />
      <ToggleRow title={tr('Every user on this server')} checked={st.b('LiveAllowAllUsers')} onChange={v => st.set('LiveAllowAllUsers', v)} />
      {!st.b('LiveAllowAllUsers') ? (
        <>
          <Text style={[NovaType.Label, { color: P.textDim, paddingLeft: dp(4) }]}>{tr("Admins aren't included by themselves: choose them too.")}</Text>
          <Buttons gap={8}>
            {users.map(u => {
              const on = allowed.some(x => sameId(x, u.id));
              return (
                <SortChip key={u.id} text={(on ? '✓ ' : '') + u.name + (u.isAdmin ? ' ' + tr('· admin') : '')} selected={on} onPress={() => {
                  const rest = allowed.filter(x => !sameId(x, u.id));
                  st.set('LiveAllowedUserIds', on ? rest : [...rest, u.id]);
                }} />
              );
            })}
          </Buttons>
        </>
      ) : null}
      <SaveBar st={st} />
    </SectionBody>
  );
}

function TorviaPushPart({ st, t }: { st: TorviaEdit; t: TorviaAdminInfo }) {
  const P = usePalette();
  const [ps, setPs] = useState<any>(null);
  const [tick, setTick] = useState(0);
  const [sent, setSent] = useState<any[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [gs, setGs] = useState('');
  const [sa, setSa] = useState('');
  const [gsReplace, setGsReplace] = useState(false);
  const [saReplace, setSaReplace] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const testSt = useStatus();
  const fileSt = useStatus();
  const sentSt = useStatus();
  useEffect(() => {
    torviaSettings.pushStatus().then(setPs).catch(() => setPs(null));
    torviaSettings.messages().then(setSent).catch(() => setSent([]));
    if (!users.length) full.users().then(setUsers).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, st.saved]);
  const p = ps;
  const devices = int(p, 'users');
  const stepsText = [
    'Create a Firebase project. Open console.firebase.google.com and sign in. Press Create a project (or Add project). Any name works, e.g. PHOENIXA. Switch Google Analytics off, then press Create project.',
    'Add the Android app. On the project page press the Android icon (or Add app → Android). Package name: org.phoenicx.nova. Leave the SHA-1 empty. Press Register app.',
    'Download google-services.json. Skip the code screens with Next and finish with Continue to console.',
    'Download the service account key: ⚙️ next to Project Overview → Project settings → Service accounts → Generate new private key → Generate key. Keep this file private.',
    'Add both files below: open the Dashboard on your phone and use Choose file…, or paste their text here.',
    'Switch on "Send push notifications to PHOENIXA" above and press Save settings. The status at the top turns On. You can then delete the downloaded key file.',
    'Test it: open PHOENIXA on your phone and allow notifications. "Yours" shows 1 or more; press Send test to my devices.',
  ];
  return (
    <SectionBody>
      <Panel>
        <Text style={[NovaType.Section, { color: !p ? P.text : bool(p, 'ready') ? P.accent : bool(p, 'enabled') ? Fixed.rose : P.textDim }]}>
          {!p ? 'Push notifications' : bool(p, 'ready') ? '● On' : bool(p, 'enabled') ? '● Switched on, but not set up yet: add both files below' : '○ Off'}
        </Text>
        <Text style={[NovaType.Label, { color: P.textDim }]}>
          PHOENIXA shows "New on PHOENIXA" on your users' phones as soon as a new movie, series or episode is added. Each user only hears about titles they can see. Sent through Firebase Cloud Messaging (free).
        </Text>
        {p ? (
          <>
            <View style={{ height: dp(8) }} />
            <KeyValue k="Registered devices" v={String(int(p, 'devices') ?? 0) + (devices && devices > 0 ? ` (${devices} user${devices === 1 ? '' : 's'})` : '')} />
            <KeyValue k="Yours" v={String(int(p, 'myDevices') ?? 0)} />
            {str(p, 'warning') ? <Note notice={{ text: str(p, 'warning'), ok: false }} /> : null}
          </>
        ) : null}
        <View style={{ height: dp(10) }} />
        <Buttons>
          <NovaButton text="Send test to my devices" icon="send" compact onPress={() => {
            testSt.setBusy(true);
            torviaSettings.pushTest()
              .then(r => testSt.setNote(r
                ? { text: '✓ Sent. It should arrive on your phone in a few seconds.', ok: true }
                : { text: 'None of your phones are registered yet: open PHOENIXA on your phone and allow notifications.', ok: false }))
              .catch(e => testSt.setNote({ text: errText(e, "Couldn't send the test."), ok: false }))
              .finally(() => testSt.setBusy(false));
          }} />
        </Buttons>
        <StatusLine st={testSt} />
      </Panel>

      <Label text="Send a message to your users" />
      <MessageComposer t={t} />

      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1 }}><Label text="Sent messages" /></View>
        <NovaButton text="Refresh" icon="refresh" compact onPress={() => setTick(x => x + 1)} />
      </View>
      <StatusLine st={sentSt} />
      <Panel>
        {!sent.length ? <Text style={[NovaType.Label, { color: P.textDim }]}>No messages sent yet.</Text> : null}
        {sent.map((m, idx) => {
          const ids = arrOf(m, 'userIds').map(String);
          const who = !ids.length ? 'Everyone' : ids.map(id => users.find(u => sameId(u.id, id))?.name ?? 'removed user').join(', ');
          return (
            <View key={str(m, 'id') || idx} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: dp(6) }}>
              <View style={{ flex: 1 }}>
                <Text style={[NovaType.Button, { color: P.text }]}>{str(m, 'title') || 'PHOENIXA'}</Text>
                <Text numberOfLines={2} style={[NovaType.Label, { color: P.textDim }]}>{str(m, 'body')}</Text>
                <Text style={[NovaType.Label, { fontSize: sp(12), color: P.textFaint }]}>
                  {[str(m, 'sentAt') ? exact(str(m, 'sentAt')) : null, `To: ${who}`].filter(x => x).join(' · ')}
                </Text>
              </View>
              <SmallIconButton icon="delete_outline" onPress={() => sentSt.act("Deleted. TVs won't show it any more.", () => torviaSettings.deleteMessage(str(m, 'id')), () => setTick(x => x + 1))} />
            </View>
          );
        })}
      </Panel>

      <Label text="Notifications" />
      <Hint text="Phones sign up by themselves when PHOENIXA is opened." />
      <ToggleRow title="Send push notifications to PHOENIXA"
        desc="Several titles added together arrive as one notification. A full library scan (more than 50 new items at once) sends nothing."
        checked={st.b('PushEnabled')} onChange={v => st.set('PushEnabled', v)} />
      <ToggleRow title="Also when a movie or series is removed"
        desc={'"Removed a movie / Removed a show: Name (Year) removed". Not sent when Torvia only renames or moves a title, or another copy is still there.'}
        checked={st.raw('PushRemovals') !== false} onChange={v => st.set('PushRemovals', v)} />
      <SaveBar st={st} />

      <Label text="Setup (once, about 10 minutes, free)" />
      <Panel>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={[NovaType.Label, { color: P.textDim, flex: 1 }]}>You only need a Google account. No coding.</Text>
          <NovaButton text={showSetup ? 'Hide the steps' : 'Show the steps'} compact onPress={() => setShowSetup(v => !v)} />
        </View>
        {showSetup ? (
          <>
            <View style={{ height: dp(8) }} />
            {stepsText.map((x, i) => (
              <View key={i} style={{ flexDirection: 'row', paddingVertical: dp(4) }}>
                <Text style={[NovaType.Button, { color: P.accent, width: dp(24) }]}>{i + 1}</Text>
                <Text style={[NovaType.Label, { color: P.text, flex: 1 }]}>{x}</Text>
              </View>
            ))}
            <Text style={[NovaType.Label, { fontSize: sp(12), color: P.textFaint, marginTop: dp(6) }]}>
              Each server owner makes their own free Firebase project; PHOENIXA picks up the settings from the server it's signed in to. Phones need Google Play services (Fire TV doesn't have them).
            </Text>
          </>
        ) : null}
      </Panel>

      <FileBox title="google-services.json" desc="The Firebase settings of the PHOENIXA app. Not secret."
        saved={bool(p, 'hasGoogleServices') ? `Saved (project ${str(p, 'projectId')})` : null}
        replace={gsReplace} onReplace={() => setGsReplace(true)} text={gs} onText={setGs} />
      <FileBox title="Service account key" desc="Lets the server send the messages. Kept secret on the server and never shown again."
        saved={str(p, 'serviceAccountEmail') ? `Service account saved (${str(p, 'serviceAccountEmail')})` : null}
        replace={saReplace} onReplace={() => setSaReplace(true)} text={sa} onText={setSa} />
      {gs.trim() || sa.trim() ? (
        <Buttons>
          <NovaButton text="Save files" icon="save" primary onPress={() => fileSt.act('Saved.', async () => {
            if (gs.trim()) await torviaSettings.saveGoogleServices(gs.trim());
            if (sa.trim()) await torviaSettings.saveServiceAccount(sa.trim());
          }, () => {
            setGs('');
            setSa('');
            setGsReplace(false);
            setSaReplace(false);
            setTick(x => x + 1);
          })} />
        </Buttons>
      ) : null}
      <StatusLine st={fileSt} />
    </SectionBody>
  );
}

/** One of the two Firebase files: saved, or paste it */
function FileBox({ title, desc, saved, replace, onReplace, text, onText }: {
  title: string; desc: string; saved: string | null; replace: boolean; onReplace: () => void; text: string; onText: (v: string) => void;
}) {
  const P = usePalette();
  return (
    <Panel>
      <Text style={[NovaType.Section, { color: P.text }]}>{title}</Text>
      <Text style={[NovaType.Label, { color: P.textDim }]}>{desc}</Text>
      <View style={{ height: dp(10) }} />
      {saved && !replace ? (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={[NovaType.Label, { color: P.accent, flex: 1 }]}>{`✓ ${saved}`}</Text>
          <NovaButton text="Replace" compact onPress={onReplace} />
        </View>
      ) : (
        <LongTextRow title="Paste it here" value={text} mono onChange={onText} />
      )}
    </Panel>
  );
}

// ---------- Version and updates ----------

function TorviaVersion({ t, reload }: { t: TorviaAdminInfo; reload: () => void }) {
  const P = usePalette();
  const st = useStatus();
  const [needsRestart, setNeedsRestart] = useState(false);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const newer = !!t.latestVersion && !!t.installedVersion && compareVersions(t.latestVersion, t.installedVersion) > 0;
  return (
    <>
      <Panel>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Icon name="system_update" size={26} color={P.accent} />
          <View style={{ width: dp(12) }} />
          <View style={{ flex: 1 }}>
            <Text style={[NovaType.Section, { color: P.text }]}>Version {t.installedVersion ?? '?'}</Text>
            <Text style={[NovaType.Label, { color: newer || needsRestart ? Fixed.gold : P.textDim }]}>
              {needsRestart ? 'Update installed. Restart the server to finish.'
                : newer ? `Version ${t.latestVersion} is available`
                : t.latestVersion ? 'Up to date'
                : "Couldn't check for updates (is the Torvia repository added in Plugins → Repositories?)"}
            </Text>
          </View>
        </View>
        <View style={{ height: dp(12) }} />
        <Buttons gap={12}>
          {needsRestart ? (
            <NovaButton text="Restart server" icon="restart_alt" primary onPress={() => setConfirmRestart(true)} />
          ) : newer ? (
            <NovaButton text={`Update to ${t.latestVersion}`} icon="system_update" primary
              onPress={() => st.act(`Torvia ${t.latestVersion} is installed. Restart the server to finish.`,
                () => admin.updateTorvia(t.latestVersion!, t.updateFrom, t.packageName), () => setNeedsRestart(true))} />
          ) : (
            <NovaButton text="Check again" icon="refresh" onPress={() => { st.setNote(null); reload(); }} />
          )}
        </Buttons>
      </Panel>
      <StatusLine st={st} />
      <Text style={[NovaType.Label, { fontSize: sp(12), color: P.textFaint, marginLeft: dp(4) }]}>Torvia: made by Hanson D · phoenicx.org</Text>
      {confirmRestart ? (
        <Ask title="Restart the server?" body="Playback stops for everyone for about a minute while the server restarts." confirmText="Restart" icon="restart_alt"
          onConfirm={() => {
            setConfirmRestart(false);
            st.act("The server is restarting. It's back in about a minute.", () => admin.restart(), () => setNeedsRestart(false));
          }}
          onDismiss={() => setConfirmRestart(false)} />
      ) : null}
    </>
  );
}

/** The owner's own message to everyone (or to some users): a phone notification, and a banner on TVs */
function MessageComposer({ t }: { t: TorviaAdminInfo }) {
  const P = usePalette();
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [users, setUsers] = useState<ServerUser[]>([]);
  const [to, setTo] = useState<string[]>([]); // empty = everyone
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<Notice>(null);
  useEffect(() => {
    admin.users().then(setUsers).catch(() => setUsers([]));
  }, []);

  const send = () => {
    if (sending) return;
    if (!message.trim()) {
      setResult({ text: 'Write a message first.', ok: false });
      return;
    }
    setSending(true);
    setResult(null);
    admin.sendMessage(title, message, to)
      .then(r => {
        setResult({ text: r, ok: true });
        setTitle('');
        setMessage('');
      })
      .catch(e => setResult({ text: errText(e, "Couldn't send it."), ok: false }))
      .finally(() => setSending(false));
  };

  return (
    <Panel>
      <Text style={[NovaType.Label, { color: P.textDim }]}>
        {t.pushReady
          ? `Phones get a notification (${t.pushDevices} registered). TVs show it the next time PHOENIXA is open.`
          : "Phone notifications aren't set up in Torvia yet, so only TVs will show it."}
      </Text>
      <View style={{ height: dp(12) }} />
      <NovaTextField value={title} onChangeText={v => setTitle(v.slice(0, 80))} label="Title" placeholder="PHOENIXA" icon="campaign" />
      <View style={{ height: dp(10) }} />
      <NovaTextField value={message} onChangeText={v => setMessage(v.slice(0, 500))} label="Message" placeholder="Write your message" icon="send" returnKeyType="done" />
      <View style={{ height: dp(12) }} />
      <Text style={[NovaType.Caption, { color: P.textFaint }]}>SEND TO</Text>
      <View style={{ height: dp(6) }} />
      <Buttons gap={8}>
        <SortChip text="Everyone" selected={to.length === 0} onPress={() => setTo([])} />
        {/* Pick as many people as you like; press a name again to take it off */}
        {users.map(u => (
          <SortChip key={u.id} text={(to.includes(u.id) ? '✓ ' : '') + u.name} selected={to.includes(u.id)}
            onPress={() => setTo(cur => (cur.includes(u.id) ? cur.filter(x => x !== u.id) : [...cur, u.id]))} />
        ))}
      </Buttons>
      <View style={{ height: dp(6) }} />
      <Text style={[NovaType.Label, { color: P.textDim }]}>
        {to.length === 0 ? 'Goes to everyone' : 'Goes to ' + users.filter(u => to.includes(u.id)).map(u => u.name).join(', ')}
      </Text>
      <View style={{ height: dp(14) }} />
      {sending ? (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <NovaLoader size={40} />
          <View style={{ width: dp(10) }} />
          <Text style={[NovaType.Label, { color: P.textDim }]}>Sending…</Text>
        </View>
      ) : (
        <Buttons><NovaButton text="Send" icon="send" primary onPress={send} /></Buttons>
      )}
      {result ? <Text style={[NovaType.Body, { color: result.ok ? P.accent : Fixed.rose, marginTop: dp(8) }]}>{result.text}</Text> : null}
    </Panel>
  );
}
