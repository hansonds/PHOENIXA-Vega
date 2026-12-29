import AsyncStorage from '@amazon-devices/react-native-async-storage__async-storage';

/**
 * App settings, same keys and defaults as Android PHOENIXA's Prefs.
 * Loaded once at start (loadPrefs) and then read synchronously; every change is saved right away.
 */
interface Values {
  server: string;
  userId: string | null;
  userName: string | null;
  token: string | null;
  /** Max streaming bitrate in Mbps. 0 = unlimited */
  maxBitrate: number;
  autoPlayNext: boolean;
  /** Switch the TV to the film's own rate while it plays */
  matchFrameRate: boolean;
  heroAutoRotate: boolean;
  /** Only ever direct play (no server transcoding) */
  directOnly: boolean;
  /** Last audio language you picked (e.g. "tam"), used for every title */
  audioLang: string | null;
  /** Last subtitle language you picked, or "off" */
  subLang: string | null;
  /** 0 = Small, 1 = Medium, 2 = Large */
  cardSize: number;
  /** Player picture size: 0 = Fit, 1 = Zoom, 2 = Stretch */
  videoFit: number;
  /** 1 = Phoenix Ember */
  theme: number;
  deviceId: string | null;
  /** Reason for the last crash, shown in Settings (helps fixing it) */
  lastCrash: string | null;
  /** App version the last crash happened in (a crash from before an update is already fixed) */
  lastCrashVersion: string | null;
  /** Was the signed-in user a server admin the last time we asked (shows Dashboard straight away) */
  lastAdmin: boolean;
  /** Profile picture tag of the signed-in person */
  userImageTag: string | null;
  /** Audio / subtitle language picked for one series (so every episode of it starts the same way) */
  seriesAudio: Record<string, string>;
  seriesSub: Record<string, string>;
  /** Every saved sign-in ("Who's watching?"); null = not set up yet */
  profiles: Profile[] | null;
  /** Server messages already shown, per profile */
  seenMessages: Record<string, string[]>;
  /** The address of a server older than Jellyfin 10.9, when the signed-in one is */
  oldServer: string | null;
  /** Size, place and colour of the subtitles on this TV (JSON) */
  subLook: string | null;
  /** A second subtitle language to show with every title (null = none), e.g. "ger" */
  secondSubLang: string | null;
  /** The second subtitle picked for one film or series: its language, or "off" */
  secondSubFor: Record<string, string>;
  /** How many seconds each screensaver picture stays */
  saverSeconds: number;
  /** Language of the app ('' = the TV's own) */
  language: string;
  /** Whose festivals Home dresses up for ('' = off, 'auto' = not chosen yet) */
  seasonRegion: string;
  /** Festivals already greeted ("fest-year") and whether decorations were offered */
  seasonSeen: string[];
  seasonOffered: boolean;
}

/** One saved sign-in ("Who's watching?") */
export interface Profile {
  server: string;
  userId: string;
  userName: string;
  token: string;
  deviceId: string;
  imageTag: string | null;
}

export const profileKey = (p: { server: string; userId: string }) => `${p.server}|${p.userId}`;

const defaults: Values = {
  server: '',
  userId: null,
  userName: null,
  token: null,
  maxBitrate: 0,
  autoPlayNext: true,
  matchFrameRate: true,
  heroAutoRotate: true,
  directOnly: true,
  audioLang: null,
  subLang: null,
  cardSize: 1,
  videoFit: 0,
  theme: 1,
  deviceId: null,
  lastCrash: null,
  lastCrashVersion: null,
  lastAdmin: false,
  userImageTag: null,
  seriesAudio: {},
  seriesSub: {},
  profiles: null,
  seenMessages: {},
  oldServer: null,
  subLook: null,
  secondSubLang: null,
  secondSubFor: {},
  saverSeconds: 5,
  language: '',
  seasonRegion: 'auto',
  seasonSeen: [],
  seasonOffered: false,
};

const KEY = 'phoenixa.prefs';
const values: Values = { ...defaults };

function save() {
  AsyncStorage.setItem(KEY, JSON.stringify(values)).catch(() => {});
}

function uuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export async function loadPrefs(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) Object.assign(values, JSON.parse(raw));
  } catch {
    // first run or unreadable: keep defaults
  }
  if (!values.deviceId) {
    values.deviceId = uuid();
    save();
  }
}

/** Called with a profile's key when it's signed out or removed here (what was kept for it goes too) */
export const profileGone = new Set<(key: string) => void>();

class PrefsImpl {
  get language() { return values.language || ''; }
  set language(v: string) { values.language = v; save(); }
  get seasonRegion() { return values.seasonRegion ?? 'auto'; }
  set seasonRegion(v: string) { values.seasonRegion = v; save(); }
  get seasonSeen() { return values.seasonSeen ?? []; }
  set seasonSeen(v: string[]) { values.seasonSeen = v.slice(-20); save(); }
  get seasonOffered() { return !!values.seasonOffered; }
  set seasonOffered(v: boolean) { values.seasonOffered = v; save(); }

  get server() { return values.server; }
  set server(v: string) { values.server = v; save(); }
  get userId() { return values.userId; }
  set userId(v: string | null) { values.userId = v; save(); }
  get userName() { return values.userName; }
  set userName(v: string | null) { values.userName = v; save(); }
  get token() { return values.token; }
  set token(v: string | null) { values.token = v; save(); }
  get maxBitrateMbps() { return values.maxBitrate; }
  set maxBitrateMbps(v: number) { values.maxBitrate = v; save(); }
  get autoPlayNext() { return values.autoPlayNext; }
  set autoPlayNext(v: boolean) { values.autoPlayNext = v; save(); }
  get matchFrameRate() { return values.matchFrameRate !== false; }
  set matchFrameRate(v: boolean) { values.matchFrameRate = v; save(); }
  get heroAutoRotate() { return values.heroAutoRotate; }
  set heroAutoRotate(v: boolean) { values.heroAutoRotate = v; save(); }
  get directPlayOnly() { return values.directOnly; }
  set directPlayOnly(v: boolean) { values.directOnly = v; save(); }
  get audioLang() { return values.audioLang; }
  set audioLang(v: string | null) { values.audioLang = v; save(); }
  get subLang() { return values.subLang; }
  set subLang(v: string | null) { values.subLang = v; save(); }
  get cardSize() { return values.cardSize; }
  set cardSize(v: number) { values.cardSize = v; save(); }
  get videoFit() { return values.videoFit; }
  set videoFit(v: number) { values.videoFit = v; save(); }
  get theme() { return values.theme; }
  set theme(v: number) { values.theme = v; save(); }
  get deviceId(): string { return values.deviceId ?? ''; }
  get lastCrash() { return values.lastCrash; }
  set lastCrash(v: string | null) { values.lastCrash = v; save(); }
  get lastCrashVersion() { return values.lastCrashVersion ?? null; }
  set lastCrashVersion(v: string | null) { values.lastCrashVersion = v; save(); }
  get lastAdmin() { return !!values.lastAdmin; }
  set lastAdmin(v: boolean) { values.lastAdmin = v; save(); }

  set deviceId(v: string) { values.deviceId = v; save(); }
  get userImageTag() { return values.userImageTag; }
  set userImageTag(v: string | null) { values.userImageTag = v; save(); }

  seriesAudio(seriesId: string): string | null { return values.seriesAudio[seriesId] ?? null; }
  seriesSub(seriesId: string): string | null { return values.seriesSub[seriesId] ?? null; }
  setSeriesAudio(seriesId: string, lang: string) { values.seriesAudio = { ...values.seriesAudio, [seriesId]: lang }; save(); }
  setSeriesSub(seriesId: string, lang: string) { values.seriesSub = { ...values.seriesSub, [seriesId]: lang }; save(); }

  /** Server messages already shown to the active profile (null = never checked) */
  get subLook(): string | null { return values.subLook ?? null; }
  set subLook(v: string | null) { values.subLook = v; save(); }
  get secondSubLang(): string | null { return values.secondSubLang ?? null; }
  set secondSubLang(v: string | null) { values.secondSubLang = v; save(); }
  secondSubFor(id: string): string | null { return (values.secondSubFor ?? {})[id] ?? null; }
  setSecondSubFor(id: string, v: string) {
    const all = { ...(values.secondSubFor ?? {}), [id]: v };
    // (Only the newest few hundred are kept)
    const keys = Object.keys(all);
    if (keys.length > 300) delete all[keys[0]];
    values.secondSubFor = all;
    save();
  }
  /** The screensaver picture times offered; one saved from an earlier list becomes the nearest */
  readonly saverTimes = [3, 5, 7, 9, 11, 13, 15, 17, 19, 20];
  get saverSeconds(): number {
    const s = Number(values.saverSeconds) || 5;
    return this.saverTimes.reduce((a, b) => (Math.abs(b - s) < Math.abs(a - s) ? b : a));
  }
  set saverSeconds(v: number) { values.saverSeconds = v; save(); }
  get oldServer(): string | null { return values.oldServer ?? null; }
  set oldServer(v: string | null) { values.oldServer = v; save(); }
  seenMessages(): string[] | null { return values.seenMessages[this.activeKey ?? ''] ?? null; }
  saveSeenMessages(ids: string[]) { values.seenMessages = { ...values.seenMessages, [this.activeKey ?? '']: ids.slice(-60) }; save(); }

  // ---------- Profiles ----------

  private currentProfile(): Profile | null {
    if (!values.userId || !values.token) return null;
    return {
      server: values.server, userId: values.userId, userName: values.userName ?? 'User',
      token: values.token, deviceId: this.deviceId, imageTag: values.userImageTag,
    };
  }

  /** Every saved sign-in. The first time, the current sign-in becomes the first profile. */
  get profiles(): Profile[] {
    if (values.profiles === null) {
      const cur = this.currentProfile();
      if (!cur) return [];
      values.profiles = [cur];
      save();
    }
    return values.profiles.filter(p => p.token && p.userId);
  }

  get activeKey(): string | null {
    const c = this.currentProfile();
    return c ? profileKey(c) : null;
  }

  /** After a sign-in: add (or update) the signed-in person in the profile list */
  saveCurrentAsProfile() {
    const cur = this.currentProfile();
    if (!cur) return;
    values.profiles = [...this.profiles.filter(p => profileKey(p) !== profileKey(cur)), cur];
    save();
  }

  /** Makes a saved profile the active one */
  switchTo(p: Profile) {
    // Another person: whether they're a server admin is asked again (the same person keeps theirs)
    if (values.server !== p.server || values.userId !== p.userId) values.lastAdmin = false;
    values.server = p.server;
    values.userId = p.userId;
    values.userName = p.userName;
    values.token = p.token;
    values.deviceId = p.deviceId;
    values.userImageTag = p.imageTag;
    save();
  }

  /** Before signing in someone new: their own device id (the previous one is kept in its profile) */
  prepareNewSignIn() {
    void this.profiles; // makes sure the current sign-in is saved as a profile first
    values.deviceId = uuid();
    values.lastAdmin = false;
    save();
  }

  removeProfile(p: Profile) {
    const key = profileKey(p);
    if (this.activeKey !== key) profileGone.forEach(f => f(key)); // (signOut tells for the one in use)
    values.profiles = this.profiles.filter(x => profileKey(x) !== key);
    if (this.activeKey === key) this.signOut();
    else save();
  }

  signOut() {
    const was = this.activeKey;
    if (was) profileGone.forEach(f => f(was));
    values.userId = null;
    values.token = null;
    values.userName = null;
    values.userImageTag = null;
    values.lastAdmin = false;
    save();
  }
}

export const prefs = new PrefsImpl();
