/*
 * Settings → Dashboard (server admins only): who's watching, activity, devices,
 * library scan, restart / shut down, and Torvia when the server has it.
 * Ported 1:1 from Android PHOENIXA (ui/screens/DashboardScreen.kt).
 */
import React, { ReactNode, useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { prefs } from '../data/prefs';
import {
  ActivityEntry, DeviceEntry, NowPlaying, ServerUser, TorviaAdminInfo, admin, compareVersions, exact,
} from '../data/admin';
import { ConfirmDialog, DialogFrame } from '../components/Dialogs';
import { FocusSurface } from '../components/FocusSurface';
import { Icon, IconName } from '../components/Icon';
import { NovaTextField } from '../components/NovaTextField';
import { PageHeader, SortChip } from '../components/PageHeader';
import { TopNav } from '../components/TopNav';
import { CenterMessage, NovaButton, NovaLoader, ProgressBar, formatTime } from '../components/Widgets';
import { dp, sp } from '../theme/scale';
import { Fixed, NovaType, alpha, usePalette } from '../theme/theme';
import { SIDE } from '../theme/uiScale';

/** Which part of the dashboard was open, kept while you visit other pages */
const DashMemory = { tab: 0 };

type Notice = { text: string; ok: boolean } | null;
const errText = (e: any, fallback: string) => e?.message || fallback;

export function DashboardScreen({ active }: { active: boolean }) {
  const [tab, setTab] = useState(DashMemory.tab);
  useEffect(() => {
    DashMemory.tab = tab;
  }, [tab]);
  // Torvia tab only when the server has the plugin
  const [torvia, setTorvia] = useState<TorviaAdminInfo | null>(null);
  const [torviaChecked, setTorviaChecked] = useState(false);
  const [torviaReload, setTorviaReload] = useState(0);
  useEffect(() => {
    let live = true;
    admin.torvia()
      .catch(() => null)
      .then(t => {
        if (!live) return;
        setTorvia(t);
        setTorviaChecked(true);
      });
    return () => {
      live = false;
    };
  }, [torviaReload]);
  const shown = tab === 4 && torviaChecked && !torvia ? 0 : tab;

  return (
    <View style={{ flex: 1 }}>
      <TopNav selected={{ kind: 'Settings' }} />
      <PageHeader title="Dashboard" subtitle="Server admin">
        <SortChip text="Now playing" selected={shown === 0} onPress={() => setTab(0)} />
        <SortChip text="Activity" selected={shown === 1} onPress={() => setTab(1)} />
        <SortChip text="Devices" selected={shown === 2} onPress={() => setTab(2)} />
        <SortChip text="Server" selected={shown === 3} onPress={() => setTab(3)} />
        {torvia ? <SortChip text="Torvia" selected={shown === 4} onPress={() => setTab(4)} /> : null}
      </PageHeader>
      <View style={{ height: dp(8) }} />
      <View style={{ flex: 1 }}>
        {shown === 1 ? <ActivityTab active={active} />
          : shown === 2 ? <DevicesTab active={active} />
          : shown === 3 ? <ServerTab active={active} />
          : shown === 4 && torvia ? <TorviaTab t={torvia} active={active} reload={() => setTorviaReload(r => r + 1)} />
          : <NowPlayingTab active={active} />}
      </View>
    </View>
  );
}

// ---------- Shared bits ----------

function Panel({ children }: { children: ReactNode }) {
  return (
    <View style={{ borderRadius: dp(18), backgroundColor: Fixed.white10, borderWidth: dp(1), borderColor: Fixed.stroke, padding: dp(16) }}>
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

function List({ gap, children }: { gap: number; children: ReactNode }) {
  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: dp(SIDE), paddingTop: dp(6), paddingBottom: dp(80), rowGap: dp(gap) }}>
      {children}
    </ScrollView>
  );
}

function Page({ children }: { children: ReactNode }) {
  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: dp(SIDE), paddingBottom: dp(60) }}>
      <View style={{ maxWidth: dp(760), rowGap: dp(12) }}>{children}</View>
    </ScrollView>
  );
}

function deviceIcon(app: string, device: string): IconName {
  const t = `${app} ${device}`.toLowerCase();
  if (['tv', 'fire', 'shield', 'chromecast', 'roku', 'kodi', 'vega'].some(x => t.includes(x))) return 'tv';
  if (['android', 'ios', 'iphone', 'phone', 'mobile', 'sm-', 'pixel'].some(x => t.includes(x))) return 'phone_android';
  if (['web', 'chrome', 'firefox', 'edge', 'safari', 'windows', 'mac', 'desktop'].some(x => t.includes(x))) return 'computer';
  return 'devices';
}

/** Asks again every [everyMs] while the page is showing (the first answer as soon as it opens) */
function usePolling<T>(load: () => Promise<T>, everyMs: number, active: boolean): { data: T | null; error: string | null } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const has = useRef(false);
  useEffect(() => {
    if (!active) return;
    let live = true;
    const tick = () =>
      load()
        .then(d => {
          if (!live) return;
          has.current = true;
          setData(d);
          setError(null);
        })
        .catch(e => live && !has.current && setError(errText(e, "Couldn't load")));
    tick();
    const t = setInterval(tick, everyMs);
    return () => {
      live = false;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, everyMs]);
  return { data, error };
}

// ---------- Now playing ----------

function NowPlayingTab({ active }: { active: boolean }) {
  // Follows playback live: asks the server again every 5 seconds
  const { data: list, error } = usePolling(() => admin.nowPlaying(), 5000, active);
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
          <Text numberOfLines={1} style={[NovaType.Button, { color: P.accent }]}>{p.userName}</Text>
        </View>
      </View>
      <View style={{ height: dp(14) }} />
      {/* What's playing, and the time above the bar */}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={2} style={[NovaType.Section, { color: P.text }]}>{p.title}</Text>
          {p.subtitle ? <Text numberOfLines={1} style={[NovaType.Label, { color: P.textDim }]}>{p.subtitle}</Text> : null}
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

// ---------- Activity ----------

function ActivityTab({ active }: { active: boolean }) {
  const P = usePalette();
  const { data: list, error } = usePolling(() => admin.activity(), 30000, active);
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
              <Text numberOfLines={3} style={[NovaType.Body, { color: P.text }]}>{a.name}</Text>
              {a.overview ? <Text numberOfLines={2} style={[NovaType.Label, { color: P.textDim }]}>{a.overview}</Text> : null}
            </View>
            <View style={{ width: dp(10) }} />
            <Text numberOfLines={1} style={[NovaType.Label, { fontSize: sp(12), color: P.textFaint }]}>{exact(a.date)}</Text>
          </View>
        </FocusCard>
      ))}
    </List>
  );
}

// ---------- Devices ----------

function DevicesTab({ active }: { active: boolean }) {
  const myId = prefs.deviceId;
  const [list, setList] = useState<DeviceEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [reload, setReload] = useState(0);
  const [removing, setRemoving] = useState<DeviceEntry | null>(null);
  const [renaming, setRenaming] = useState<DeviceEntry | null>(null);
  useEffect(() => {
    let live = true;
    admin.devices()
      .then(d => {
        if (!live) return;
        setList(d);
        setError(null);
      })
      .catch(e => live && setError(errText(e, "Couldn't load")));
    return () => {
      live = false;
    };
  }, [reload]);

  const nameOf = (d: DeviceEntry) => d.customName || d.name;
  return (
    <View style={{ flex: 1 }}>
      {error && !list ? <CenterMessage title="Couldn't load" subtitle={error} />
        : !list ? <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><NovaLoader /></View>
        : (
          <List gap={6}>
            <Note notice={notice} />
            {list.map(d => (
              <DeviceRow key={d.id} d={d} mine={d.id === myId} onRename={() => setRenaming(d)} onRemove={() => setRemoving(d)} />
            ))}
          </List>
        )}

      {removing && active ? (
        <ConfirmDialog
          title={`Remove ${nameOf(removing)}?`}
          body={`This signs ${removing.userName || 'the user'} out on that device. They can sign in again later.`}
          confirmText="Remove"
          onConfirm={() => {
            const d = removing;
            setRemoving(null);
            admin.deleteDevice(d.id)
              .then(() => setNotice({ text: `Removed ${nameOf(d)}.`, ok: true }))
              .catch(e => setNotice({ text: errText(e, "Couldn't remove it."), ok: false }))
              .finally(() => setReload(r => r + 1));
          }}
          onDismiss={() => setRemoving(null)}
        />
      ) : null}
      {renaming && active ? (
        <RenameDialog
          current={nameOf(renaming)}
          onDismiss={() => setRenaming(null)}
          onSave={name => {
            const d = renaming;
            setRenaming(null);
            admin.renameDevice(d.id, name)
              .then(() => setNotice({ text: `Renamed to ${name.trim() || d.name}.`, ok: true }))
              .catch(e => setNotice({ text: errText(e, "Couldn't rename it."), ok: false }))
              .finally(() => setReload(r => r + 1));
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

function RenameDialog({ current, onDismiss, onSave }: { current: string; onDismiss: () => void; onSave: (name: string) => void }) {
  const P = usePalette();
  const [name, setName] = useState(current);
  return (
    <DialogFrame onDismiss={onDismiss}>
      <Text style={[NovaType.Title, { color: P.text }]}>Rename device</Text>
      <View style={{ height: dp(6) }} />
      <Text style={[NovaType.Label, { color: P.textDim }]}>The name shown on the server's dashboard. Leave it empty to use the device's own name.</Text>
      <View style={{ height: dp(14) }} />
      <NovaTextField value={name} onChangeText={v => setName(v.slice(0, 60))} label="Name" icon="edit" returnKeyType="done" hasTVPreferredFocus onSubmit={() => onSave(name)} />
      <View style={{ height: dp(18) }} />
      <View style={{ flexDirection: 'row', columnGap: dp(12) }}>
        <NovaButton text="Save" icon="edit" primary onPress={() => onSave(name)} />
        <NovaButton text="Cancel" onPress={onDismiss} />
      </View>
    </DialogFrame>
  );
}

// ---------- Server ----------

/** Runs one admin action at a time and shows how it went */
function useAction() {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const busyRef = useRef(false);
  const run = (okText: string, block: () => Promise<void>, after?: () => void) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    block()
      .then(() => {
        setNotice({ text: okText, ok: true });
        after?.();
      })
      .catch(e => setNotice({ text: errText(e, "It didn't work."), ok: false }))
      .finally(() => {
        busyRef.current = false;
        setBusy(false);
      });
  };
  return { busy, notice, setNotice, run };
}

function ServerTab({ active }: { active: boolean }) {
  const P = usePalette();
  const { busy, notice, run } = useAction();
  const [confirm, setConfirm] = useState<'restart' | 'shutdown' | null>(null);
  return (
    <View style={{ flex: 1 }}>
      <Page>
        <Label text="Libraries" />
        <Panel>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Icon name="video_library" size={26} color={P.accent} />
            <View style={{ width: dp(12) }} />
            <View style={{ flex: 1 }}>
              <Text style={[NovaType.Section, { color: P.text }]}>Scan all libraries</Text>
              <Text style={[NovaType.Label, { color: P.textDim }]}>Finds new, changed and removed files in every library</Text>
            </View>
          </View>
          <View style={{ height: dp(12) }} />
          <View style={{ flexDirection: 'row' }}>
            <NovaButton text="Scan now" icon="refresh" primary onPress={() => run('Scanning started. New titles show up in a few minutes.', () => admin.scanAllLibraries())} />
          </View>
        </Panel>

        <Label text="Power" />
        <Panel>
          <Text style={[NovaType.Section, { color: P.text }]}>Restart or shut down the server</Text>
          <Text style={[NovaType.Label, { color: P.textDim }]}>
            Everyone watching right now is stopped. After shutting down, the server has to be started again on the machine it runs on.
          </Text>
          <View style={{ height: dp(12) }} />
          <View style={{ flexDirection: 'row', columnGap: dp(12) }}>
            <NovaButton text="Restart" icon="restart_alt" onPress={() => setConfirm('restart')} />
            <NovaButton text="Shut down" icon="power_settings_new" onPress={() => setConfirm('shutdown')} />
          </View>
        </Panel>
        {busy ? <NovaLoader size={56} /> : null}
        <Note notice={notice} />
      </Page>

      {confirm === 'restart' && active ? (
        <ConfirmDialog
          title="Restart the server?"
          body="Playback stops for everyone for about a minute while the server restarts."
          confirmText="Restart"
          icon="restart_alt"
          onConfirm={() => {
            setConfirm(null);
            run("The server is restarting. It's back in about a minute.", () => admin.restart());
          }}
          onDismiss={() => setConfirm(null)}
        />
      ) : null}
      {confirm === 'shutdown' && active ? (
        <ConfirmDialog
          title="Shut down the server?"
          body="Nobody can watch until the server is started again on the machine it runs on."
          confirmText="Shut down"
          icon="power_settings_new"
          onConfirm={() => {
            setConfirm(null);
            run('The server is shutting down.', () => admin.shutdown());
          }}
          onDismiss={() => setConfirm(null)}
        />
      ) : null}
    </View>
  );
}

// ---------- Torvia ----------

function TorviaTab({ t, active, reload }: { t: TorviaAdminInfo; active: boolean; reload: () => void }) {
  const P = usePalette();
  const { busy, notice, setNotice, run } = useAction();
  const [needsRestart, setNeedsRestart] = useState(false);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const newer = !!t.latestVersion && !!t.installedVersion && compareVersions(t.latestVersion, t.installedVersion) > 0;

  return (
    <View style={{ flex: 1 }}>
      <Page>
        <Label text="Torvia" />
        <Panel>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Icon name="sync" size={26} color={P.accent} />
            <View style={{ width: dp(12) }} />
            <View style={{ flex: 1 }}>
              <Text style={[NovaType.Section, { color: P.text }]}>Sync with TorBox</Text>
              <Text style={[NovaType.Label, { color: P.textDim }]}>{t.lastSync ? `Last sync: ${t.lastSync}` : "Brings in what's new in your TorBox"}</Text>
            </View>
          </View>
          <View style={{ height: dp(12) }} />
          <View style={{ flexDirection: 'row' }}>
            <NovaButton text="Sync now" icon="sync" primary
              onPress={() => run("Sync started. It runs on the server; new titles show up when it's done.", () => admin.syncTorvia())} />
          </View>
        </Panel>

        {busy ? <NovaLoader size={56} /> : null}
        <Note notice={notice} />

        {t.pushEnabled ? (
          <>
            <Label text="Send a message" />
            <MessageComposer t={t} />
          </>
        ) : null}

        <Label text="Version" />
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
          <View style={{ flexDirection: 'row' }}>
            {needsRestart ? (
              <NovaButton text="Restart server" icon="restart_alt" primary onPress={() => setConfirmRestart(true)} />
            ) : newer ? (
              <NovaButton text={`Update to ${t.latestVersion}`} icon="system_update" primary
                onPress={() => run(`Torvia ${t.latestVersion} is installed. Restart the server to finish.`,
                  () => admin.updateTorvia(t.latestVersion!, t.updateFrom, t.packageName), () => setNeedsRestart(true))} />
            ) : (
              <NovaButton text="Check again" icon="refresh" onPress={() => {
                setNotice(null);
                reload();
              }} />
            )}
          </View>
        </Panel>
      </Page>

      {confirmRestart && active ? (
        <ConfirmDialog
          title="Restart the server?"
          body="Playback stops for everyone for about a minute while the server restarts."
          confirmText="Restart"
          icon="restart_alt"
          onConfirm={() => {
            setConfirmRestart(false);
            run("The server is restarting. It's back in about a minute.", () => admin.restart(), () => setNeedsRestart(false));
          }}
          onDismiss={() => setConfirmRestart(false)}
        />
      ) : null}
    </View>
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
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -dp(6) }} contentContainerStyle={{ columnGap: dp(8), paddingVertical: dp(4), paddingHorizontal: dp(6) }}>
        <SortChip text="Everyone" selected={to.length === 0} onPress={() => setTo([])} />
        {/* Pick as many people as you like; press a name again to take it off */}
        {users.map(u => (
          <SortChip key={u.id} text={(to.includes(u.id) ? '✓ ' : '') + u.name} selected={to.includes(u.id)}
            onPress={() => setTo(cur => (cur.includes(u.id) ? cur.filter(x => x !== u.id) : [...cur, u.id]))} />
        ))}
      </ScrollView>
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
        <View style={{ flexDirection: 'row' }}>
          <NovaButton text="Send" icon="send" primary onPress={send} />
        </View>
      )}
      {result ? <Text style={[NovaType.Body, { color: result.ok ? P.accent : Fixed.rose, marginTop: dp(8) }]}>{result.text}</Text> : null}
    </Panel>
  );
}
