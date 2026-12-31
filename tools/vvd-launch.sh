#!/bin/bash
# Starts the virtual device, installs the package, opens it and prints pictures and logs
PKG=${1:-PHOENIXA_x86_64.vpkg}; APP=org.phoenicx.nova.main
mkdir -p vvd-out
Xvfb :99 -screen 0 1920x1200x24 >/dev/null 2>&1 & export DISPLAY=:99
sleep 2
(timeout 2200 vega virtual-device start -t 300 > vvd-out/start.txt 2>&1 &)
for i in $(seq 1 40); do sleep 8; timeout 20 vega device list 2>&1 | grep -q VirtualDevice && break; done
sleep 45
shot() { import -window root /tmp/s.png; convert /tmp/s.png -resize 900x -quality 55 /tmp/s.jpg; echo "SHOT $1 $(base64 -w0 /tmp/s.jpg)"; }
sec() { echo "=====SECTION $1"; }
sec info; cat vvd-out/start.txt; timeout 20 vega device info
shot booted
(timeout 1700 vega exec vda shell "loggingctl log --follow" > vvd-out/stream.txt 2>&1 &)
sleep 3
sec loghelp; timeout 20 vega exec vda shell "loggingctl log --help" 2>&1 | head -40
sec install; timeout 240 vega device install-app --packagePath $PKG 2>&1 | tail -5
timeout 60 vega device launch-app --appName $APP 2>&1 | tail -5
sleep 6; shot app-6; timeout 20 vega device is-app-running --appName $APP
sleep 20; shot app-26; timeout 20 vega device is-app-running --appName $APP
sec help; timeout 20 vega exec vda shell "loggingctl --help" 2>&1 | head -40; timeout 20 vega exec vda shell "ls /tmp /data /var/log /home 2>&1" | head -60
sec vault; timeout 20 vega exec vda shell "loggingctl vault --help; loggingctl vault list --help; loggingctl vault query --help" 2>&1 | head -90
timeout 30 vega exec vda shell "loggingctl vault list" 2>&1 | tail -30
timeout 30 vega device get-log-info 2>&1 | head -60
mkdir -p /tmp/cl; for a in system/acr system/acr-reports SYSTEM_TOMBSTONE/acr system/tombstones; do timeout 60 vega device copy-logs -a $a --directory /tmp/cl 2>&1 | tail -3; done; find /tmp/cl -type f | head
sec applog0; grep "org.phoenicx.nova\|JSThread\|acr_core_dump" vvd-out/stream.txt | grep -A60 "ACR_BEGIN COMM:JSThread" | cut -c1-600 | head -80
try() { # name
  sec "TRY $1"; (npx react-native build-vega --build-type Release --build-version "1.0.$2" --build-number "$2" > vvd-out/build-$1.txt 2>&1 || tail -40 vvd-out/build-$1.txt)
  timeout 60 vega device terminate-app --appName $APP >/dev/null 2>&1
  timeout 240 vega device install-app --packagePath $(ls build/x86_64-release/*.vpkg | head -1) 2>&1 | tail -2
  wc -l < vvd-out/stream.txt > /tmp/from
  timeout 60 vega device launch-app --appName $APP 2>&1 | tail -2
  sleep 14; shot try-$1; timeout 20 vega device is-app-running --appName $APP
  tail -n +$(cat /tmp/from) vvd-out/stream.txt > /tmp/part.txt
  grep -E "ACR_BEGIN COMM:JS|not authorized|PHOENIXA|ReactNativeJS|JavaScript|Hermes|TypeError|ReferenceError|Invariant" /tmp/part.txt | cut -c1-700 | head -40
}
npm ci > /tmp/npm.log 2>&1; tail -3 /tmp/npm.log
cp index.js /tmp/index.orig.js; cp manifest.toml /tmp/manifest.orig
cat > index.js <<'X'
import { AppRegistry } from 'react-native';
import React from 'react';
import { ScrollView, Text, View } from 'react-native';
let shown = ''; let tell = () => {};
const note = (w, e) => { shown += w + ': ' + String(e?.message ?? e) + '\n' + String(e?.stack ?? '').slice(0, 1800) + '\n\n'; console.error('PHOENIXA ' + w + ' ' + String(e?.message ?? e) + ' ' + String(e?.stack ?? '').slice(0, 900)); tell(); };
globalThis.ErrorUtils?.setGlobalHandler?.((e, f) => note(f ? 'FATAL' : 'ERROR', e));
let App = null;
try { App = require('./src/App').App; note('imported', 'ok'); } catch (e) { note('IMPORT', e); }
function Root() {
  const [, set] = React.useState(0); tell = () => setTimeout(() => set(x => x + 1), 0);
  return <View style={{ flex: 1, backgroundColor: '#223' }}>{App ? <App /> : null}<View style={{ position: 'absolute', left: 20, top: 20, right: 20 }}><Text style={{ color: '#ff0', fontSize: 14 }}>{shown}</Text></View></View>;
}
AppRegistry.registerComponent('org.phoenicx.nova.main', () => Root);
X
try catch 101
cat > index.js <<'X'
import { AppRegistry } from 'react-native';
import React from 'react';
import { Text, View } from 'react-native';
AppRegistry.registerComponent('org.phoenicx.nova.main', () => () => <View style={{ flex: 1, backgroundColor: '#225' }}><Text style={{ color: '#ff0', fontSize: 50 }}>PLAIN APP WORKS</Text></View>);
X
try plain 102
python3 - <<'P'
t=open('manifest.toml').read()
a=t.index('# Voice search:');b=t.index('[offers]');t=t[:a]+t[b:]
c=t.index('# Lets Fire TV (Alexa');t=t[:c]
open('manifest.toml','w').write(t)
P
try plain-nocl 103
cp /tmp/index.orig.js index.js
try app-nocl 104
sec end
exit 0
