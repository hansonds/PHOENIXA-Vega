#!/bin/bash
APP=org.phoenicx.nova.main
Xvfb :99 -screen 0 1920x1200x24 >/dev/null 2>&1 & export DISPLAY=:99
(bash tools/setup-jf.sh > /tmp/jf.txt 2>&1; echo ok > /tmp/jf.done) &
npm ci > /tmp/npm.log 2>&1
cp tools/tour.js index.js
npx react-native build-vega --build-type Release --build-version 1.0.1 --build-number 1 > /tmp/b.txt 2>&1 || tail -30 /tmp/b.txt
(timeout 2200 vega virtual-device start -t 300 > /tmp/start.txt 2>&1 &)
for i in $(seq 40); do sleep 6; timeout 20 vega device list 2>&1 | grep -q VirtualDevice && break; done
for i in $(seq 60); do [ -f /tmp/jf.done ] && break; sleep 3; done; echo "=====SECTION jf"; tail -40 /tmp/jf.txt | cut -c1-300
sleep 25; xdotool mousemove 770 274 click 1
(timeout 2000 vega exec vda shell "loggingctl log --follow" > /tmp/stream.txt 2>&1 &)
timeout 240 vega device install-app --packagePath $(ls build/x86_64-release/*.vpkg | head -1) 2>&1 | tail -1
timeout 60 vega device launch-app --appName $APP
J=http://127.0.0.1:8096; A=$(cat /tmp/auth); c() { curl -s -H "Authorization: $A" -H 'Content-Type: application/json' "$@"; }
shot() { import -window root /tmp/s.png; convert /tmp/s.png -crop 962x542+100+99 +repage -resize 640x -quality 42 /tmp/s.jpg; echo "SHOT $1 $(base64 -w0 /tmp/s.jpg)"; echo "== $1" >> /tmp/applog.txt; }
N=0; cmd() { N=$((N+1)); echo "$1" | jq -c ". + {n:$N}" > /tmp/www/c.tmp; mv /tmp/www/c.tmp /tmp/www/cmd.json; sleep ${2:-4}; }
S() { c $J/Sessions | jq -r '[.[]|select(.Client=="PHOENIXA")][0].Id'; }
ph() { for k in "$@"; do c -X POST $J/Sessions/$SID/Command/$k; sleep 0.9; done; }
btn() { case $1 in ok) p="1156 282";; left) p="1115 282";; right) p="1195 282";; up) p="1156 241";; down) p="1156 324";; back) p="1113 367";; menu) p="1195 367";; rew) p="1113 405";; play) p="1154 405";; ff) p="1195 405";; esac; xdotool mousemove $p mousedown 1; sleep 0.15; xdotool mouseup 1; sleep ${2:-0.9}; }
sleep 9; shot 01-signin
cmd '{"do":"login","base":"http://10.0.2.2:8096","user":"tester","pass":"tester1"}' 9; shot 02-home
SID=$(S); c $J/Sessions | jq -c '.[]|select(.Client=="PHOENIXA")|[.SupportsRemoteControl,.Capabilities.SupportedCommands,.ApplicationVersion]'
btn down; btn down; shot 03-btn-down2; btn right; shot 04-btn-right; btn ok 5; shot 05-btn-ok; btn back 2; shot 06-btn-back
cmd '{"do":"home"}' 3; ph MoveDown MoveDown; shot 07-ph-down2; ph MoveRight; shot 08-ph-right; ph Select; sleep 5; shot 09-ph-ok; ph Back; sleep 1; shot 10-ph-back
ph GoToSearch; sleep 2; shot 11-ph-search
c -X POST $J/Sessions/$SID/Command -d '{"Name":"SendString","Arguments":{"PhoenixaText":"sin"}}'; sleep 4; shot 12-ph-typed
c -X POST $J/Sessions/$SID/Command -d '{"Name":"SendString","Arguments":{"PhoenixaText":"sintel","PhoenixaDone":"true"}}'; sleep 3; ph MoveDown; shot 13-ph-result
M=$(grep Movie /tmp/items.txt | head -1 | jq -r '.[0]'); E=$(grep Episode /tmp/items.txt | head -1 | jq -r '.[0]')
cmd "{\"do\":\"nav\",\"reset\":true,\"s\":{\"kind\":\"Home\"}}" 2
c -X POST "$J/Sessions/$SID/Playing?playCommand=PlayNow&itemIds=$M"; sleep 14; shot 14-play; sleep 6; shot 15-play-hidden
btn right 3; shot 16-seek; btn play 2; shot 17-paused; btn play 2; btn up; btn ok 2; shot 18-panel; btn back 1; btn back 1; shot 19-back
c $J/Sessions | jq -c '.[]|select(.Client=="PHOENIXA")|[.NowPlayingItem.Name,.PlayState.PositionTicks,.PlayState.PlayMethod]'
cmd "{\"do\":\"nav\",\"reset\":true,\"s\":{\"kind\":\"Home\"}}" 2
cmd "{\"do\":\"nav\",\"s\":{\"kind\":\"Player\",\"itemId\":\"$E\",\"startTicks\":2250000000}}" 13; shot 20-ep-end; sleep 12; shot 21-ep-next
cmd '{"do":"where"}' 1
cmd "{\"do\":\"nav\",\"reset\":true,\"s\":{\"kind\":\"Home\"}}" 2
cmd '{"do":"m3u","url":"http://10.0.2.2:8900/list.m3u","name":"Test"}' 4; cmd '{"do":"nav","s":{"kind":"LiveTv"}}' 4; shot 22-live
cmd '{"do":"nav","s":{"kind":"LiveGroup","name":"Malayalam"}}' 3; shot 23-group; btn ok 12; shot 24-liveplay; sleep 25; shot 25-liveplay2; btn ok 1; shot 26-live-overlay
btn back 1; btn back 1; btn back 2; shot 27-live-back
cmd '{"do":"nav","s":{"kind":"LiveGroup","name":"News"}}' 3; btn ok 10; shot 28-broken; btn back 1; btn back 2
cmd '{"do":"nav","s":{"kind":"LiveGroup","name":"Sports"}}' 3; btn ok 12; shot 29-mp4; btn back 1; btn back 2
for t in 0 1 2 3 4 5 6 7 8 9 10 11 12 13; do cmd "{\"do\":\"dash\",\"tab\":$t}" 5; shot "3$t-dash" ; done
for p in 0 1 2 3 4 5; do cmd "{\"do\":\"dash\",\"tab\":14,\"part\":$p}" 5; shot "5$p-torvia"; done
cmd '{"do":"lang","code":"ml"}' 4; shot 60-ml-dash; cmd '{"do":"home"}' 5; shot 61-ml-home; cmd '{"do":"nav","s":{"kind":"Settings"}}' 4; shot 62-ml-settings
timeout 20 vega device is-app-running --appName $APP
echo "=====SECTION applog"; cut -c1-900 /tmp/applog.txt
echo "=====SECTION crash"; grep -E "ACR_BEGIN COMM:JS|JavaScript stack|	    at " /tmp/stream.txt | cut -c1-500 | head -40
echo "=====SECTION jflog"; docker logs jf 2>&1 | grep -E "\[(ERR|WRN)\]" | cut -c1-260 | sort | uniq -c | tail -25
echo "=====SECTION end"; exit 0
