/*
 * Dashboard for server admins: who is watching now, recent activity, signed-in devices,
 * scanning libraries, restart / shut down, and (when the server has it) Torvia.
 * Uses the normal Jellyfin admin API plus Torvia's own admin calls.
 * Ported 1:1 from Android PHOENIXA (data/Admin.kt).
 */
import { api } from './jellyfin';

export interface NowPlaying {
  sessionId: string;
  userName: string;
  deviceName: string;
  client: string;
  version: string;
  title: string;
  subtitle: string;
  positionMs: number;
  durationMs: number;
  paused: boolean;
  method: string;
}

export interface ActivityEntry { name: string; overview: string; date: string; severity: string; type: string }

export interface DeviceEntry {
  id: string;
  name: string;
  customName: string;
  app: string;
  appVersion: string;
  userName: string;
  lastActive: string;
}

export interface ServerUser { id: string; name: string }

export interface TorviaAdminInfo {
  installedVersion: string | null;
  latestVersion: string | null;
  updateFrom: string | null;
  packageName: string;
  lastSync: string | null;
  pushEnabled: boolean;
  pushReady: boolean;
  pushDevices: number;
}

const s = (o: any, k: string): string => (o?.[k] === null || o?.[k] === undefined ? '' : String(o[k]));
const arr = (a: any): any[] => (Array.isArray(a) ? a.filter(x => x && typeof x === 'object') : []);
const enc = encodeURIComponent;
const parse = (t: string): any => {
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
};

function fail(code: number, body: string): never {
  const o = parse(body);
  const msg = o ? s(o, 'message') || s(o, 'error') : '';
  throw new Error(
    msg ||
      (code === 401 || code === 403
        ? 'Only server admins can do this.'
        : code === 404
          ? "The server doesn't have this."
          : `The server answered with error ${code}.`),
  );
}

async function get(path: string): Promise<any> {
  const [code, body] = await api.raw('GET', path);
  if (code < 200 || code > 299) fail(code, body);
  return parse(body);
}

async function send(method: string, path: string, body?: unknown): Promise<string> {
  const [code, text] = await api.raw(method, path, body);
  if (code < 200 || code > 299) fail(code, text);
  return text;
}

const TORVIA_ID = 'd793e3f9-364f-4640-9ebb-7c807bfcb90e';
const sameId = (a: string, b: string) => a.replace(/-/g, '').toLowerCase() === b.replace(/-/g, '').toLowerCase();

export function compareVersions(a: string, b: string): number {
  const x = a.split('.').map(v => parseInt(v, 10) || 0);
  const y = b.split('.').map(v => parseInt(v, 10) || 0);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const c = (x[i] ?? 0) - (y[i] ?? 0);
    if (c !== 0) return c;
  }
  return 0;
}

export function parseUtc(iso: string): number | null {
  if (!iso) return null;
  const base = iso.split('.')[0].split('Z')[0].split('+')[0].slice(0, 19);
  const t = Date.parse(base + 'Z');
  return isNaN(t) ? null : t;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayMonth = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]}`;

/** "5 min ago" from a server time (UTC, ISO 8601) */
export function ago(iso: string): string {
  const t = parseUtc(iso);
  if (t === null) return '';
  const sec = Math.floor((Date.now() - t) / 1000);
  if (sec < 60) return 'just now';
  if (sec < 3600) return `${Math.floor(sec / 60)} min ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)} h ago`;
  if (sec < 86400 * 30) return `${Math.floor(sec / 86400)} days ago`.replace(/^1 days/, '1 day');
  const d = new Date(t);
  return `${dayMonth(d)} ${d.getFullYear()}`;
}

/** The exact time in this TV's time zone: "Today, 10:42 AM", "Yesterday, 9:05 PM", "8 Dec, 7:30 PM" */
export function exact(iso: string): string {
  const t = parseUtc(iso);
  if (t === null) return '';
  const d = new Date(t);
  const h = d.getHours() % 12 || 12;
  const time = `${h}:${String(d.getMinutes()).padStart(2, '0')} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
  const dayStart = (ms: number) => {
    const x = new Date(ms);
    x.setHours(0, 0, 0, 0);
    return x.getTime();
  };
  const today = dayStart(Date.now());
  const day = dayStart(t);
  if (day === today) return `Today, ${time}`;
  if (today - day >= 1 && today - day <= 26 * 3600000) return `Yesterday, ${time}`;
  if (d.getFullYear() === new Date().getFullYear()) return `${dayMonth(d)}, ${time}`;
  return `${dayMonth(d)} ${d.getFullYear()}, ${time}`;
}

export const admin = {
  /** True when the signed-in user is an administrator of this server; null when it couldn't be asked */
  async isAdmin(): Promise<boolean | null> {
    try {
      const o = await get('/Users/Me');
      return o?.Policy?.IsAdministrator === true;
    } catch {
      return null;
    }
  },

  // ---------- Now playing ----------

  async nowPlaying(): Promise<NowPlaying[]> {
    const list = arr(await get('/Sessions?activeWithinSeconds=960'));
    const out: NowPlaying[] = [];
    for (const x of list) {
      const item = x.NowPlayingItem;
      if (!item) continue;
      const ps = x.PlayState ?? {};
      const series = s(item, 'SeriesName');
      const title = series || s(item, 'Name');
      let sub = '';
      if (series) {
        const se = item.ParentIndexNumber != null && item.IndexNumber != null ? `S${item.ParentIndexNumber}:E${item.IndexNumber} · ` : '';
        sub = se + s(item, 'Name');
      } else if ((item.ProductionYear ?? 0) > 0) sub = String(item.ProductionYear);
      const pm = s(ps, 'PlayMethod');
      out.push({
        sessionId: s(x, 'Id'),
        userName: s(x, 'UserName') || 'Someone',
        deviceName: s(x, 'DeviceName'),
        client: s(x, 'Client'),
        version: s(x, 'ApplicationVersion'),
        title,
        subtitle: sub,
        positionMs: (ps.PositionTicks ?? 0) / 10000,
        durationMs: (item.RunTimeTicks ?? 0) / 10000,
        paused: !!ps.IsPaused,
        method: pm === 'DirectPlay' ? 'Direct play' : pm === 'DirectStream' ? 'Direct stream' : pm === 'Transcode' ? 'Transcoding' : '',
      });
    }
    return out;
  },

  // ---------- Activity ----------

  async activity(limit = 60): Promise<ActivityEntry[]> {
    const o = await get(`/System/ActivityLog/Entries?startIndex=0&limit=${limit}`);
    return arr(o?.Items).map(x => ({
      name: s(x, 'Name'), overview: s(x, 'ShortOverview') || s(x, 'Overview'), date: s(x, 'Date'), severity: s(x, 'Severity'), type: s(x, 'Type'),
    }));
  },

  // ---------- Devices ----------

  async devices(): Promise<DeviceEntry[]> {
    const o = await get('/Devices');
    return arr(o?.Items)
      .map(x => ({
        id: s(x, 'Id'), name: s(x, 'Name'), customName: s(x, 'CustomName'), app: s(x, 'AppName'), appVersion: s(x, 'AppVersion'),
        userName: s(x, 'LastUserName'), lastActive: s(x, 'DateLastActivity'),
      }))
      .sort((a, b) => (a.lastActive < b.lastActive ? 1 : a.lastActive > b.lastActive ? -1 : 0));
  },

  /** Signs that device out (it has to sign in again) */
  async deleteDevice(id: string): Promise<void> {
    await send('DELETE', `/Devices?id=${enc(id)}`);
  },

  /** Gives a device its own name on the server; blank = back to its own name */
  async renameDevice(id: string, name: string): Promise<void> {
    // (The body's "Id" is a number on the server, so only DeviceId and CustomName are sent)
    await send('POST', `/Devices/Options?id=${enc(id)}`, { DeviceId: id, CustomName: name.trim() });
  },

  // ---------- Server ----------

  async scanAllLibraries(): Promise<void> {
    await send('POST', '/Library/Refresh');
  },
  async restart(): Promise<void> {
    await send('POST', '/System/Restart');
  },
  async shutdown(): Promise<void> {
    await send('POST', '/System/Shutdown');
  },

  async users(): Promise<ServerUser[]> {
    return arr(await get('/Users'))
      .map(x => ({ id: s(x, 'Id'), name: s(x, 'Name') }))
      .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  },

  // ---------- Torvia ----------

  /** Is the Torvia plugin on the server? Its version when it is, "" when not; null = couldn't check */
  async torviaVersion(): Promise<string | null> {
    try {
      const p = arr(await get('/Plugins')).find(x => sameId(s(x, 'Id'), TORVIA_ID) || s(x, 'Name').toLowerCase() === 'torvia');
      return p ? s(p, 'Version') || '?' : '';
    } catch {
      return null;
    }
  },

  /** null when the server doesn't have Torvia */
  async torvia(): Promise<TorviaAdminInfo | null> {
    let plugins: any[];
    try {
      plugins = arr(await get('/Plugins'));
    } catch {
      return null;
    }
    const p = plugins.find(x => sameId(s(x, 'Id'), TORVIA_ID) || s(x, 'Name').toLowerCase() === 'torvia');
    if (!p) return null;
    const installed = s(p, 'Version') || null;

    // Newest version offered by the plugin repositories
    let latest: string | null = null;
    let repo: string | null = null;
    let pkgName = s(p, 'Name') || 'Torvia';
    try {
      const pkg = await get(`/Packages/${enc(pkgName)}?assemblyGuid=${TORVIA_ID}`);
      if (s(pkg, 'name')) pkgName = s(pkg, 'name');
      const best = arr(pkg?.versions).reduce<any>((m, v) => (m === null || compareVersions(s(v, 'version'), s(m, 'version')) > 0 ? v : m), null);
      if (best) {
        latest = s(best, 'version') || null;
        repo = s(best, 'repositoryUrl') || null;
      }
    } catch {
      // no repository: can't check for updates
    }

    let last: string | null = null;
    try {
      const st = await get('/PhoenicxTorBox/Status');
      const l = st?.last;
      if (l) {
        // The server may name these "message" or "Message"
        const k = (n: string) => s(l, n) || s(l, n[0].toUpperCase() + n.slice(1));
        const num = (n: string) => Number(l[n] ?? l[n[0].toUpperCase() + n.slice(1)] ?? 0) || 0;
        const has = 'movies' in l || 'Movies' in l;
        last = [
          k('message') || null,
          has ? `${num('movies')} movies · ${num('shows')} series` : null,
          k('finishedUtc') ? `finished ${ago(k('finishedUtc'))}` : null,
        ].filter(Boolean).join(' · ');
      }
    } catch {
      last = null;
    }

    let push: any = null;
    try {
      push = await get('/TorviaPush/Admin/Status');
    } catch {
      push = null;
    }
    return {
      installedVersion: installed,
      latestVersion: latest,
      updateFrom: repo,
      packageName: pkgName,
      lastSync: last,
      pushEnabled: push?.enabled === true,
      pushReady: push?.ready === true,
      pushDevices: Number(push?.devices ?? 0) || 0,
    };
  },

  /** Installs the newest Torvia; the server needs a restart afterwards */
  async updateTorvia(version: string, repositoryUrl: string | null, packageName = 'Torvia'): Promise<void> {
    let q = `/Packages/Installed/${enc(packageName)}?assemblyGuid=${TORVIA_ID}&version=${enc(version)}`;
    if (repositoryUrl) q += `&repositoryUrl=${enc(repositoryUrl)}`;
    await send('POST', q);
  },

  async syncTorvia(): Promise<void> {
    await send('POST', '/PhoenicxTorBox/Sync');
  },

  /** Sends the owner's message (everyone when userIds is empty). Returns what the server says happened. */
  async sendMessage(title: string, message: string, userIds: string[]): Promise<string> {
    const body: Record<string, unknown> = { title: title.trim(), message: message.trim() };
    if (userIds.length) body.userIds = userIds;
    const [code, text] = await api.raw('POST', '/TorviaPush/Admin/Send', body);
    const o = parse(text);
    if (code < 200 || code > 299) throw new Error(s(o, 'message') || `Couldn't send it (error ${code}).`);
    if (o?.pushed === true) {
      const failed = Number(o.failed ?? 0) || 0;
      return `Sent to ${Number(o.ok ?? 0) || 0} phone(s)` + (failed > 0 ? `, ${failed} failed` : '') + '. TVs show it when PHOENIXA is open.';
    }
    return "Saved. TVs show it when PHOENIXA is open (phone notifications aren't set up in Torvia).";
  },
};
