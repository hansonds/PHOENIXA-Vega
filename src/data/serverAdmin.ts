/*
 * The full Jellyfin admin side, for the Dashboard (Android PHOENIXA 2.5.0, data/ServerAdmin.kt):
 * server info and settings, users and their rights, libraries and their folders, playback and
 * transcoding, scheduled tasks, plugins and catalogue, repositories, networking, API keys, logs
 * and backups. Settings are always read whole, changed, and sent back whole (nothing else on the
 * server is touched).
 */
import { api, findOutIfOld } from './jellyfin';
import { compareVersions } from './admin';

export interface ServerInfo {
  name: string; version: string; os: string; id: string;
  pendingRestart: boolean; canRestart: boolean; localAddress: string;
  programData: string; cachePath: string; logPath: string;
}

export interface AdminUser {
  id: string; name: string; imageTag: string | null; lastActive: string;
  isAdmin: boolean; isDisabled: boolean; hasPassword: boolean; raw: any;
}

export interface VirtualFolder {
  name: string; itemId: string; type: string | null; paths: string[]; refreshing: boolean; progress: number; options: any;
}

export interface ServerLanguage { name: string; two: string; three: string }

export interface SchedTask {
  id: string; name: string; category: string; description: string; state: string;
  progress: number; lastStatus: string | null; lastEnd: string | null;
}

export interface InstalledPlugin { id: string; name: string; version: string; status: string; description: string; canUninstall: boolean }
export interface CatalogPackage { name: string; guid: string; description: string; category: string; latest: string | null; repoUrl: string | null }
export interface PluginRepo { name: string; url: string; enabled: boolean }
export interface ApiKey { token: string; app: string; created: string }
export interface LogFile { name: string; size: number; modified: string }
export interface DirEntry { name: string; path: string }

const s = (o: any, k: string): string => (o && o[k] !== null && o[k] !== undefined ? String(o[k]) : '');
const enc = encodeURIComponent;
const arr = (v: any): any[] => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : []);
const strings = (v: any): string[] => (Array.isArray(v) ? v.map(x => String(x ?? '')).filter(x => x.trim()) : []);
const num = (v: any) => {
  const n = Number(v);
  return isFinite(n) ? n : 0;
};

function parse(t: string): any {
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
}

function fail(code: number, body: string): never {
  const o = parse(body);
  const msg = (o && (s(o, 'message') || s(o, 'title'))) ||
    ((b => (b && b.length < 200 && !b.startsWith('<') ? b : ''))(body.trim().replace(/^"|"$/g, '')));
  throw new Error(
    msg.trim() ||
      (code === 401 || code === 403
        ? 'Only server admins can do this.'
        : code === 404
          ? "Your server doesn't have this (it may be an older Jellyfin)."
          : `The server answered with error ${code}.`),
  );
}

async function getText(path: string): Promise<string> {
  const [code, body] = await api.raw('GET', path);
  if (code < 200 || code > 299) fail(code, body);
  return body;
}
async function get(path: string): Promise<any> {
  return parse(await getText(path));
}
async function send(method: string, path: string, body?: unknown): Promise<string> {
  const [code, text] = await api.raw(method, path, body, 30000);
  if (code < 200 || code > 299) fail(code, text);
  return text;
}
/** A change to a user, at the address since Jellyfin 10.9 or else the one before */
async function sendUser(path: string, oldPath: string, body: unknown) {
  await send('POST', (await findOutIfOld().catch(() => false)) ? oldPath : path, body);
}

export const full = {
  // ---------------------------------------------------------------- server

  async info(): Promise<ServerInfo> {
    const o = (await get('/System/Info')) ?? {};
    return {
      name: s(o, 'ServerName'), version: s(o, 'Version'),
      os: s(o, 'OperatingSystemDisplayName') || s(o, 'OperatingSystem'),
      id: s(o, 'Id'), pendingRestart: !!o.HasPendingRestart, canRestart: o.CanSelfRestart !== false,
      localAddress: s(o, 'LocalAddress'), programData: s(o, 'ProgramDataPath'), cachePath: s(o, 'CachePath'), logPath: s(o, 'LogPath'),
    };
  },

  /** A settings page of the server: "" = main settings, or "encoding", "network", "branding" … */
  async config(name = ''): Promise<any> {
    return (await get(name ? `/System/Configuration/${name}` : '/System/Configuration')) ?? {};
  },
  async saveConfig(name: string, o: any) {
    await send('POST', name ? `/System/Configuration/${name}` : '/System/Configuration', o);
  },

  // ---------------------------------------------------------------- users

  async users(): Promise<AdminUser[]> {
    return arr(await get('/Users'))
      .map(u => {
        const p = u.Policy ?? {};
        return {
          id: s(u, 'Id'), name: s(u, 'Name'), imageTag: s(u, 'PrimaryImageTag') || null, lastActive: s(u, 'LastActivityDate'),
          isAdmin: !!p.IsAdministrator, isDisabled: !!p.IsDisabled, hasPassword: !!u.HasPassword, raw: u,
        };
      })
      .sort((a, b) => (a.isAdmin === b.isAdmin ? a.name.toLowerCase().localeCompare(b.name.toLowerCase()) : a.isAdmin ? -1 : 1));
  },
  async createUser(name: string, password: string): Promise<string> {
    return s(parse(await send('POST', '/Users/New', { Name: name.trim(), Password: password })), 'Id');
  },
  async deleteUser(id: string) {
    await send('DELETE', `/Users/${enc(id)}`);
  },
  async savePolicy(id: string, policy: any) {
    await send('POST', `/Users/${enc(id)}/Policy`, policy);
  },
  async renameUser(u: AdminUser, name: string) {
    await sendUser(`/Users?userId=${enc(u.id)}`, `/Users/${enc(u.id)}`, { ...u.raw, Name: name.trim() });
  },
  /**
   * New password ("" = no password; not possible for an admin). For your own account Jellyfin
   * wants the current one too, for other people's it doesn't (Android 2.5.5).
   */
  async setPassword(id: string, password: string, current = '') {
    await sendUser(`/Users/Password?userId=${enc(id)}`, `/Users/${enc(id)}/Password`,
      password ? { CurrentPw: current, NewPw: password, ResetPassword: false } : { ResetPassword: true });
  },
  async removeUserPicture(id: string) {
    let [code, text] = await api.raw('DELETE', `/UserImage?userId=${enc(id)}`);
    if (code === 404 || code === 405) [code, text] = await api.raw('DELETE', `/Users/${enc(id)}/Images/Primary`);
    if (code < 200 || code > 299) fail(code, text);
  },

  // ---------------------------------------------------------------- libraries

  /** Looks again for what titles don't have yet; what they have stays (Jellyfin's "Search for missing metadata") */
  async findMissing(itemId: string) {
    await send('POST', `/Items/${enc(itemId)}/Refresh?Recursive=true&MetadataRefreshMode=FullRefresh&ImageRefreshMode=FullRefresh&ReplaceAllMetadata=false&ReplaceAllImages=false`);
  },

  async libraries(): Promise<VirtualFolder[]> {
    return arr(await get('/Library/VirtualFolders'))
      .map(v => ({
        name: s(v, 'Name'), itemId: s(v, 'ItemId'), type: s(v, 'CollectionType') || null,
        paths: strings(v.Locations),
        refreshing: s(v, 'RefreshStatus').toLowerCase() === 'active', progress: num(v.RefreshProgress),
        options: v.LibraryOptions && typeof v.LibraryOptions === 'object' ? v.LibraryOptions : {},
      }))
      .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  },
  /** Adds a library with all its settings ([type] "" = mixed movies and shows) */
  async addLibrary(name: string, type: string, paths: string[], options: any) {
    const q = `/Library/VirtualFolders?name=${enc(name.trim())}&refreshLibrary=true` + (type.trim() ? `&collectionType=${enc(type)}` : '');
    const o = { ...JSON.parse(JSON.stringify(options)), PathInfos: paths.map(p => ({ Path: p })) };
    await send('POST', q, { LibraryOptions: o });
  },
  /** What the server offers for this kind of library: downloaders, readers, savers, picture kinds */
  async libraryChoices(type: string, isNew: boolean): Promise<any> {
    return (await get(`/Libraries/AvailableOptions?isNewLibrary=${isNew}` + (type.trim() ? `&libraryContentType=${enc(type)}` : ''))) ?? {};
  },
  /** Saves a library's settings. Its folders are taken from the server as they are right now. */
  async saveLibraryOptions(itemId: string, options: any) {
    const now = (await full.libraries()).find(l => l.itemId === itemId);
    if (!now) throw new Error("This library isn't on the server any more.");
    const o = { ...JSON.parse(JSON.stringify(options)), PathInfos: Array.isArray(now.options.PathInfos) ? now.options.PathInfos : now.paths.map(p => ({ Path: p })) };
    await send('POST', '/Library/VirtualFolders/LibraryOptions', { Id: itemId, LibraryOptions: o });
  },
  async languages(): Promise<ServerLanguage[]> {
    return arr(await get('/Localization/Cultures')).map(c => ({
      name: s(c, 'DisplayName'), two: s(c, 'TwoLetterISOLanguageName'), three: s(c, 'ThreeLetterISOLanguageName').toLowerCase(),
    }));
  },
  /** Country code and name */
  async countries(): Promise<Array<[string, string]>> {
    const seen = new Set<string>();
    const out: Array<[string, string]> = [];
    arr(await get('/Localization/Countries')).forEach(c => {
      const k = s(c, 'TwoLetterISORegionName');
      if (seen.has(k)) return;
      seen.add(k);
      out.push([k, s(c, 'DisplayName')]);
    });
    return out;
  },
  async removeLibrary(name: string) {
    await send('DELETE', `/Library/VirtualFolders?name=${enc(name)}&refreshLibrary=true`);
  },
  async renameLibrary(name: string, newName: string) {
    await send('POST', `/Library/VirtualFolders/Name?name=${enc(name)}&newName=${enc(newName.trim())}&refreshLibrary=true`);
  },
  async addLibraryPath(name: string, path: string) {
    await send('POST', '/Library/VirtualFolders/Paths?refreshLibrary=true', { Name: name, PathInfo: { Path: path } });
  },
  async removeLibraryPath(name: string, path: string) {
    await send('DELETE', `/Library/VirtualFolders/Paths?name=${enc(name)}&path=${enc(path)}&refreshLibrary=true`);
  },
  /** Scan one library (new and changed files) */
  async scanLibrary(itemId: string, fullMetadata = false) {
    const mode = fullMetadata ? 'FullRefresh' : 'Default';
    await send('POST', `/Items/${enc(itemId)}/Refresh?Recursive=true&MetadataRefreshMode=${mode}&ImageRefreshMode=${mode}` +
      `&ReplaceAllMetadata=${fullMetadata}&ReplaceAllImages=${fullMetadata}`);
  },
  async scanAll() {
    await send('POST', '/Library/Refresh');
  },
  /** Folders on the server's disk, to pick a library folder */
  async browse(path: string | null): Promise<DirEntry[]> {
    if (!path || !path.trim()) return arr(await get('/Environment/Drives')).map(d => ({ name: s(d, 'Name') || s(d, 'Path'), path: s(d, 'Path') }));
    return arr(await get(`/Environment/DirectoryContents?path=${enc(path)}&includeFiles=false&includeDirectories=true`))
      .map(d => ({ name: s(d, 'Name'), path: s(d, 'Path') }))
      .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  },
  async parentPath(path: string): Promise<string | null> {
    try {
      const t = (await getText(`/Environment/ParentPath?path=${enc(path)}`)).trim().replace(/^"|"$/g, '');
      return t || null;
    } catch {
      return null;
    }
  },

  // ---------------------------------------------------------------- tasks

  async tasks(): Promise<SchedTask[]> {
    return arr(await get('/ScheduledTasks?isHidden=false')).map(t => {
      const last = t.LastExecutionResult;
      return {
        id: s(t, 'Id'), name: s(t, 'Name'), category: s(t, 'Category') || 'Other', description: s(t, 'Description'),
        state: s(t, 'State'), progress: num(t.CurrentProgressPercentage),
        lastStatus: last ? s(last, 'Status') || null : null, lastEnd: last ? s(last, 'EndTimeUtc') || null : null,
      };
    });
  },
  async runTask(id: string) {
    await send('POST', `/ScheduledTasks/Running/${enc(id)}`);
  },
  async stopTask(id: string) {
    await send('DELETE', `/ScheduledTasks/Running/${enc(id)}`);
  },

  // ---------------------------------------------------------------- plugins

  async plugins(): Promise<InstalledPlugin[]> {
    return arr(await get('/Plugins'))
      .map(p => ({ id: s(p, 'Id'), name: s(p, 'Name'), version: s(p, 'Version'), status: s(p, 'Status'), description: s(p, 'Description'), canUninstall: p.CanUninstall !== false }))
      .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  },
  async setPluginEnabled(p: InstalledPlugin, on: boolean) {
    await send('POST', `/Plugins/${enc(p.id)}/${enc(p.version)}/${on ? 'Enable' : 'Disable'}`);
  },
  async uninstallPlugin(p: InstalledPlugin) {
    await send('DELETE', `/Plugins/${enc(p.id)}/${enc(p.version)}`);
  },
  async catalog(): Promise<CatalogPackage[]> {
    return arr(await get('/Packages'))
      .map(p => {
        const newest = arr(p.versions).sort((a, b) => compareVersions(s(b, 'version'), s(a, 'version')))[0];
        return {
          name: s(p, 'name'), guid: s(p, 'guid'), description: s(p, 'description') || s(p, 'overview'),
          category: s(p, 'category') || 'Other', latest: newest ? s(newest, 'version') || null : null, repoUrl: newest ? s(newest, 'repositoryUrl') || null : null,
        };
      })
      .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  },
  async install(p: CatalogPackage) {
    let q = `/Packages/Installed/${enc(p.name)}?assemblyGuid=${enc(p.guid)}`;
    if (p.latest) q += `&version=${enc(p.latest)}`;
    if (p.repoUrl) q += `&repositoryUrl=${enc(p.repoUrl)}`;
    await send('POST', q);
  },
  async repositories(): Promise<PluginRepo[]> {
    return arr(await get('/Repositories')).map(r => ({ name: s(r, 'Name'), url: s(r, 'Url'), enabled: r.Enabled !== false }));
  },
  async saveRepositories(list: PluginRepo[]) {
    await send('POST', '/Repositories', list.map(r => ({ Name: r.name, Url: r.url, Enabled: r.enabled })));
  },

  // ---------------------------------------------------------------- API keys

  async apiKeys(): Promise<ApiKey[]> {
    return arr((await get('/Auth/Keys'))?.Items).map(k => ({ token: s(k, 'AccessToken'), app: s(k, 'AppName'), created: s(k, 'DateCreated') }));
  },
  async createApiKey(app: string) {
    await send('POST', `/Auth/Keys?app=${enc(app.trim())}`);
  },
  async revokeApiKey(token: string) {
    await send('DELETE', `/Auth/Keys/${enc(token)}`);
  },

  // ---------------------------------------------------------------- logs

  async logs(): Promise<LogFile[]> {
    return arr(await get('/System/Logs'))
      .map(l => ({ name: s(l, 'Name'), size: num(l.Size), modified: s(l, 'DateModified') }))
      .sort((a, b) => b.modified.localeCompare(a.modified));
  },
  /** The end of a log file (the newest lines) */
  async logTail(name: string, maxChars = 60000): Promise<string> {
    const t = await getText(`/System/Logs/Log?name=${enc(name)}`);
    return t.length > maxChars ? '…\n' + t.slice(-maxChars) : t;
  },

  // ---------------------------------------------------------------- backups (Jellyfin 10.11+)

  async backups(): Promise<Array<[string, string]> | null> {
    try {
      return arr(await get('/Backup'))
        .map(b => [s(b, 'Path'), s(b, 'DateCreated')] as [string, string])
        .sort((a, b) => b[1].localeCompare(a[1]));
    } catch {
      return null;
    }
  },
  async createBackup() {
    await send('POST', '/Backup/Create', { Metadata: false, Trickplay: false, Subtitles: true, Database: true });
  },

  /** Lets another device sign in with the code it shows (Quick Connect) */
  async authorizeQuickConnect(code: string, userId: string | null) {
    const q = `/QuickConnect/Authorize?code=${enc(code)}` + (userId ? `&userId=${enc(userId)}` : '');
    const [c, body] = await api.raw('POST', q);
    if (c >= 200 && c <= 299 && body.trim() !== 'false') return;
    if ((c >= 200 && c <= 299) || c === 404 || c === 400) throw new Error("That code wasn't found or has expired. Check the code on the other device and try again.");
    if (c === 401) throw new Error('Quick Connect is turned off on the server (Dashboard → Server → Quick Connect).');
    if (c === 403) throw new Error("You can't sign in as that user.");
    fail(c, body);
  },
};

/** "1.4 GB" */
export function formatSize(bytes: number): string {
  let b = bytes;
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (b >= 1024 && i < u.length - 1) {
    b /= 1024;
    i++;
  }
  return (i >= 3 ? b.toFixed(1) : String(Math.round(b))) + ' ' + u[i];
}
