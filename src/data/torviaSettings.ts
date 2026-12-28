/*
 * Everything Torvia's own settings page on the server can read and change, for the Dashboard's
 * Torvia section (Android PHOENIXA 2.5.0, data/TorviaSettings.kt): its settings, the sync, the
 * TorBox key test, the playback check, library folders, bandwidth saved, Search & Add (status,
 * users, recent adds), and push notifications (setup files, test, sent messages).
 * Only uses Torvia's existing server API.
 */
import { api } from './jellyfin';

export const TORVIA_PLUGIN_ID = 'd793e3f9-364f-4640-9ebb-7c807bfcb90e';

function parse(t: string): any {
  try {
    const o = JSON.parse(t);
    return o && typeof o === 'object' ? o : {};
  } catch {
    return {};
  }
}

/** A value whatever way the server spells the name (Movies / movies) */
export function any(o: any, k: string): any {
  if (!o) return undefined;
  for (const n of [k, k.charAt(0).toLowerCase() + k.slice(1), k.charAt(0).toUpperCase() + k.slice(1)]) {
    if (o[n] !== undefined && o[n] !== null) return o[n];
  }
  return undefined;
}
export const str = (o: any, k: string): string => {
  const v = any(o, k);
  return v === undefined ? '' : String(v);
};
export const int = (o: any, k: string): number | null => {
  const v = Number(any(o, k));
  return any(o, k) === undefined || !isFinite(v) ? null : Math.trunc(v);
};
export const long = (o: any, k: string): number => Number(any(o, k)) || 0;
export const bool = (o: any, k: string): boolean => any(o, k) === true;
export const objOf = (o: any, k: string): any | null => {
  const v = any(o, k);
  return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
};
export const arrOf = (o: any, k: string): any[] => {
  const v = any(o, k);
  return Array.isArray(v) ? v : [];
};
export const objects = (v: any[]): any[] => v.filter(x => x && typeof x === 'object');
export const sameId = (a: string, b: string) => a.replace(/-/g, '').toLowerCase() === b.replace(/-/g, '').toLowerCase();

function fail(code: number, body: string): never {
  const msg = str(parse(body), 'message');
  throw new Error(
    msg.trim() ||
      (code === 401 || code === 403
        ? 'Only server admins can do this.'
        : code === 404
          ? "The server doesn't have this (is Torvia up to date?)."
          : `The server answered with error ${code}.`),
  );
}

async function get(path: string): Promise<any> {
  const [code, body] = await api.raw('GET', path);
  if (code < 200 || code > 299) fail(code, body);
  return parse(body);
}
async function send(method: string, path: string, body?: unknown): Promise<string> {
  const [code, text] = await api.raw(method, path, body, 30000);
  if (code < 200 || code > 299) fail(code, text);
  return text;
}

export const torviaSettings = {
  /** All of Torvia's settings, as the server keeps them (names like TorBoxApiKey) */
  config: () => get(`/Plugins/${TORVIA_PLUGIN_ID}/Configuration`),

  /** Saves the settings. Always starts from the server's latest copy, so nothing else is lost. */
  async save(changes: Record<string, unknown>) {
    const c = await torviaSettings.config();
    Object.entries(changes).forEach(([k, v]) => (c[k] = v ?? null));
    // Saving the whole settings again is harmless, so a dropped connection is tried once more
    try {
      await send('POST', `/Plugins/${TORVIA_PLUGIN_ID}/Configuration`, c);
    } catch (e: any) {
      if (/error \d+/.test(String(e?.message)) || /admins/.test(String(e?.message))) throw e;
      await send('POST', `/Plugins/${TORVIA_PLUGIN_ID}/Configuration`, c);
    }
  },

  status: () => get('/PhoenicxTorBox/Status'),
  sync: () => send('POST', '/PhoenicxTorBox/Sync'),
  testKey: () => get('/PhoenicxTorBox/Test'),
  checkPlayback: () => get('/PhoenicxTorBox/CheckPlayback'),

  searchStatus: () => get('/TorviaSearch/Status'),
  adds: (limit = 30) => get(`/TorviaSearch/Adds?all=true&limit=${limit}`),
  /** Removes an add; Torvia also deletes it from TorBox when nobody else needs it */
  async removeAdd(id: string): Promise<string> {
    const [code, text] = await api.raw('DELETE', `/TorviaSearch/Adds/${encodeURIComponent(id)}`);
    const o = parse(text);
    if (code < 200 || code > 299) throw new Error(str(o, 'message') || `Couldn't remove it (error ${code}).`);
    return str(o, 'message') || (bool(o, 'deletedFromTorBox') ? 'Removed, and deleted from TorBox.' : 'Removed.');
  },

  /** Can the server read this playlist? { ok, channels } or { ok: false, error } */
  checkPlaylist: async (url: string): Promise<any> => parse(await send('POST', '/TorviaLive/Admin/Check', { url })),

  pushStatus: () => get('/TorviaPush/Admin/Status'),
  /** true = sent to your devices; false = you have no registered devices */
  async pushTest(): Promise<boolean> {
    const [code, text] = await api.raw('POST', '/TorviaPush/Test');
    if (code === 404) return false;
    if (code < 200 || code > 299) fail(code, text);
    return true;
  },
  messages: async (): Promise<any[]> => objects(arrOf(await get('/TorviaPush/Admin/Messages'), 'messages')),
  deleteMessage: (id: string) => send('POST', '/TorviaPush/Admin/DeleteMessage', { id }),
  saveGoogleServices: (json: string) => send('POST', '/TorviaPush/Admin/GoogleServices', { json }),
  saveServiceAccount: (json: string) => send('POST', '/TorviaPush/Admin/ServiceAccount', { json }),

  /** The address links are made with: Torvia's public address when set, else this app's server address */
  base: (publicUrl: string) => publicUrl.trim().replace(/\/+$/, '') || api.server,
};
