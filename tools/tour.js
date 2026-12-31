import { AppRegistry } from 'react-native';
import { App } from './src/App';
import { api } from './src/data/jellyfin';
import { prefs } from './src/data/prefs';
import { nav } from './src/nav/navigator';
import { DashMemory } from './src/screens/DashboardScreen';
import { LiveTv } from './src/live/liveTv';
import { chooseLanguage } from './src/i18n';
const H = 'http://10.0.2.2:8900';
const post = (k, t) => fetch(H + '/log', { method: 'POST', body: k + ' ' + t }).catch(() => {});
const str = a => a.map(x => (x?.stack ? x.message + ' ' + String(x.stack).slice(0, 700) : typeof x === 'object' ? JSON.stringify(x)?.slice(0, 300) : String(x))).join(' ');
['error', 'warn', 'log'].forEach(k => { const o = console[k]; console[k] = (...a) => { post('CONSOLE.' + k, str(a)); o?.(...a); }; });
const set = () => globalThis.ErrorUtils?.setGlobalHandler?.((e, f) => post('GLOBALERR', (f ? 'FATAL ' : '') + str([e])));
set(); setTimeout(set, 4000);
globalThis.HermesInternal?.enablePromiseRejectionTracker?.({ allRejections: true, onUnhandled: (i, e) => post('UNHANDLED', str([e])) });
let crash = null;
const run = async c => {
  if (c.do === 'login') { await api.login(c.base, c.user, c.pass); nav.reset({ kind: 'Home' }); }
  if (c.do === 'nav') { c.reset ? nav.reset(c.s) : nav.push(c.s); }
  if (c.do === 'home') nav.reset({ kind: 'Home' });
  if (c.do === 'dash') { DashMemory.tab = c.tab; DashMemory.torviaPart = c.part ?? 0; nav.reset({ kind: 'Home' }); nav.push({ kind: 'Dashboard' }); }
  if (c.do === 'm3u') post('M3U', String(await LiveTv.add(c.url, c.name)));
  if (c.do === 'lang') chooseLanguage(c.code);
  if (c.do === 'where') post('WHERE', JSON.stringify(nav.stack.map(s => s.screen)));
};
let last = 0;
setInterval(async () => {
  try {
    const c = await (await fetch(H + '/cmd.json?' + Date.now())).json();
    if (c.n > last) { last = c.n; try { await run(c); post('DONE', c.n + ' ' + c.do); } catch (e) { post('STEPERR', JSON.stringify(c) + str([e])); } }
  } catch {}
  if (prefs.lastCrash && prefs.lastCrash !== crash) { crash = prefs.lastCrash; post('GUARD', crash); }
}, 700);
AppRegistry.registerComponent('org.phoenicx.nova.main', () => App);
