import { AppRegistry, Text, View } from 'react-native';
import React from 'react';
import { App } from './src/App';
import { api } from './src/data/jellyfin';
import { nav } from './src/nav/navigator';
let label = 'start', errs = '', tell = () => {};
const prev = globalThis.ErrorUtils?.getGlobalHandler?.();
const set = () => globalThis.ErrorUtils?.setGlobalHandler?.((e, f) => { errs += `[${label}] ${f ? 'FATAL ' : ''}${e?.message ?? e} ${String(e?.stack ?? '').slice(0, 300)}\n`; console.error('PHOENIXA TOURERR ' + errs); tell(); });
set(); setTimeout(set, 4000);
const wait = ms => new Promise(r => setTimeout(r, ms));
const go = async (n, f) => { label = n; try { await f(); } catch (e) { errs += `[${n}] step: ${e?.message}\n`; } tell(); await wait(9000); };
(async () => {
  await wait(9000);
  await go('home', async () => { await api.login('https://demo.jellyfin.org/stable', 'demo', ''); nav.reset({ kind: 'Home' }); });
  let movies = [], libs = [];
  try { movies = await api.getItems(`/Items?userId=${api.userId}&Recursive=true&IncludeItemTypes=Movie&Limit=3&SortBy=SortName`); } catch (e) { errs += 'items ' + e.message; }
  await go('libraries', async () => { nav.push({ kind: 'Libraries' }); });
  libs = nav.libraries;
  if (libs[0]) await go('lib', async () => { nav.push({ kind: 'Lib', library: libs[0] }); });
  if (movies[0]) await go('detail', async () => { nav.push({ kind: 'Detail', itemId: movies[0].id }); });
  await go('search', async () => { nav.push({ kind: 'Search' }); });
  await go('favorites', async () => { nav.push({ kind: 'Favorites' }); });
  await go('livetv', async () => { nav.push({ kind: 'LiveTv' }); });
  await go('playlists', async () => { nav.push({ kind: 'Playlists' }); });
  await go('settings', async () => { nav.push({ kind: 'Settings' }); });
  await go('seasons', async () => { nav.push({ kind: 'Seasons' }); });
  await go('about', async () => { nav.push({ kind: 'About' }); });
  if (movies[0]) await go('player', async () => { nav.push({ kind: 'Player', itemId: movies[0].id, startTicks: 0 }); });
  await wait(6000);
  await go('homeagain', async () => { nav.reset({ kind: 'Home' }); });
  label = 'TOUR DONE'; tell();
})();
function Root() {
  const [, s] = React.useState(0); tell = () => s(x => x + 1);
  return <View style={{ flex: 1 }}><App /><View pointerEvents="none" style={{ position: 'absolute', left: 4, bottom: 2, right: 4 }}><Text style={{ color: '#0f0', backgroundColor: '#000', fontSize: 13 }}>{label + '\n' + errs.slice(-700)}</Text></View></View>;
}
AppRegistry.registerComponent('org.phoenicx.nova.main', () => Root);
