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
import { VideoPlayer } from '@amazon-devices/react-native-w3cmedia';
import { FocusManager } from '@amazon-devices/react-native-kepler';
for (const m of ['play', 'pause', 'load', 'setSrcWithCustomHeaders', 'setSurfaceHandle', 'initialize']) {
  let o = VideoPlayer.prototype; while (o && !Object.prototype.hasOwnProperty.call(o, m)) o = Object.getPrototypeOf(o);
  if (!o) { post('MEDIA', 'no ' + m); continue; }
  const f = o[m]; o[m] = function (...a) { post('MEDIA', m + ' ' + str(a).slice(0, 160)); const r = f.apply(this, a); r?.then?.(() => post('MEDIA', m + ' ok'), e => post('MEDIA', m + ' FAILED ' + str([e]))); return r; };
  if (m === 'initialize') { const g = o[m]; o[m] = function (...a) { const v = this; const r = g.apply(this, a); r.then(() => ['loadstart','loadedmetadata','loadeddata','canplay','canplaythrough','playing','waiting','stalled','error','ended','pause','play','durationchange','emptied','suspend','timeupdate'].forEach(n => { let c = 0; v.addEventListener(n, () => { if (c++ < 3) post('MEDIA', 'event ' + n + ' t=' + v.currentTime + ' ready=' + v.readyState + ' ' + (n === 'error' ? str([v.error, v.mediaControlStateUtil?.mError]) : '')); }); })); return r; }; }
}
let crash = null;
const run = async c => {
  if (c.do === 'login') { await api.login(c.base, c.user, c.pass); nav.reset({ kind: 'Home' }); }
  if (c.do === 'nav') { c.reset ? nav.reset(c.s) : nav.push(c.s); }
  if (c.do === 'home') nav.reset({ kind: 'Home' });
  if (c.do === 'dash') { DashMemory.tab = c.tab; DashMemory.torviaPart = c.part ?? 0; nav.reset({ kind: 'Home' }); nav.push({ kind: 'Dashboard' }); }
  if (c.do === 'm3u') post('M3U', String(await LiveTv.add(c.url, c.name)));
  if (c.do === 'raw') { const v = new VideoPlayer(); await v.initialize(); post('RAW', c.name); v.autoplay = false; if (c.hdr) v.setSrcWithCustomHeaders(c.url, { 'User-Agent': 'PHOENIXA/1.0' }); else v.src = c.url; if (c.twice) v.load(); setTimeout(() => { post('RAWEND', c.name + ' ready=' + v.readyState + ' dur=' + v.duration + ' ' + v.videoWidth + ' ' + str([v.error])); try { v.deinitializeSync(1500); } catch {} }, 13000); }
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
