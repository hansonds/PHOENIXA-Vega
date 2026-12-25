/*
 * New titles on Home and in the library by themselves (Android 2.6.0). TVs get no push messages: while
 * Home or a library is on the screen, PHOENIXA asks the server every minute whether a movie or episode
 * was added or removed, and the pages load what's new.
 */
import { AppState } from 'react-native';
import { api } from './jellyfin';
import { prefs } from './prefs';

let markFor: string | null = null;
let mark: string | null = null;
let version = 0;
const fns = new Set<() => void>();

export const News = {
  /** Goes up when titles were added or removed on the server */
  get version() {
    return version;
  },
  subscribe(f: () => void) {
    fns.add(f);
    return () => {
      fns.delete(f);
    };
  },

  /** Asks the server whether titles were added or removed since the last look */
  async look() {
    const who = prefs.activeKey;
    if (!who || !api.isLoggedIn) return;
    let now: string;
    try {
      const o = await api.getObj(`/Items?userId=${api.userId}&Recursive=true&IncludeItemTypes=Movie,Episode&SortBy=DateCreated,SortName` +
        '&SortOrder=Descending&Limit=1&EnableImages=false&EnableUserData=false');
      now = `${o?.TotalRecordCount ?? 0}/${o?.Items?.[0]?.Id ?? ''}`;
    } catch {
      return; // no answer: next time
    }
    if (who !== prefs.activeKey) return;
    const changed = who === markFor && now !== mark;
    markFor = who;
    mark = now;
    if (changed) {
      version++;
      fns.forEach(f => f());
    }
  },

  /** Looks every minute while [browsing] says Home or a library is on the screen (and the app is in front) */
  watch(browsing: () => boolean): () => void {
    const tick = () => {
      if (browsing() && AppState.currentState === 'active') News.look();
    };
    tick();
    const t = setInterval(tick, 60000);
    return () => clearInterval(t);
  },
};
