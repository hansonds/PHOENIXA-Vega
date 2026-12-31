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
G=https://raw.githubusercontent.com/ietf-wg-cellar/matroska-test-files/master/test_files
(ffmpeg -loglevel error -re -stream_loop -1 -i /tmp/base.mp4 -c copy -f mpegts -listen 1 http://0.0.0.0:8901/ts &)
cat > /tmp/www/l2.m3u <<M
#EXTM3U
#EXTINF:-1 group-title="Films",MKV five
$G/test5.mkv
#EXTINF:-1 group-title="Films",HLS local
http://10.0.2.2:8900/live/a.m3u8
#EXTINF:-1 group-title="Films",TS endless http
http://10.0.2.2:8901/ts
M
btn down; btn right; shot 03-btn; btn ok 5; shot 04-detail; btn back 2
id() { grep Movie /tmp/items.txt | grep "$1" | jq -r '.[0]'; }
cmd "{\"do\":\"nav\",\"s\":{\"kind\":\"Player\",\"itemId\":\"$(id Sintel)\",\"startTicks\":0}}" 30; shot 05-http-film; btn ok 2; shot 06-after-back
cmd '{"do":"m3u","url":"http://10.0.2.2:8900/l2.m3u","name":"T2"}' 4
cmd '{"do":"nav","s":{"kind":"LiveGroup","name":"Films"}}' 3; btn ok 12; shot 07-live-mkv
btn down 14; shot 08-live-next-hls; btn down 32; shot 09-live-ts; btn back 1; btn back 1; btn back 1; shot 10-live-left
cmd '{"do":"login","base":"https://demo.jellyfin.org/stable","user":"demo","pass":""}' 10; shot 11-demo-home
D=https://demo.jellyfin.org/stable; DT=$(curl -s -X POST -H 'Content-Type: application/json' -H 'Authorization: MediaBrowser Client="x", Device="h", DeviceId="h9", Version="1"' $D/Users/AuthenticateByName -d '{"Username":"demo","Pw":""}'); TK=$(echo $DT | jq -r .AccessToken); U=$(echo $DT | jq -r .User.Id)
curl -s "$D/Items?userId=$U&Recursive=true&IncludeItemTypes=Movie&Fields=MediaSources&Limit=30" -H "Authorization: MediaBrowser Token=\"$TK\"" | jq -c '.Items[]|[.Id,.Name,.MediaSources[0].Container,(.MediaSources[0].MediaStreams|map(.Codec)|join(","))]' | tee /tmp/demo.txt
MK=$(grep '"mkv' /tmp/demo.txt | head -1 | jq -r '.[0]'); MP=$(grep '"mov' /tmp/demo.txt | head -1 | jq -r '.[0]')
A="MediaBrowser Token=\"$TK\""; J=$D
for x in "mkv $MK" "mp4 $MP"; do set -- $x; [ -n "$2" ] || continue; cmd '{"do":"home"}' 3; cmd "{\"do\":\"nav\",\"s\":{\"kind\":\"Player\",\"itemId\":\"$2\",\"startTicks\":0}}" 25; shot 12-film-$1-a; btn right 1; btn right 8; shot 13-film-$1-seek; btn play 2; shot 14-film-$1-paused; btn play 6; shot 15-film-$1-on; done
cmd "{\"do\":\"nav\",\"reset\":true,\"s\":{\"kind\":\"Home\"}}" 6; shot 16-home
timeout 20 vega device is-app-running --appName $APP
echo "=====SECTION applog"; cut -c1-900 /tmp/applog.txt
echo "=====SECTION crash"; grep -E "ACR_BEGIN COMM:JS|JavaScript stack|	    at " /tmp/stream.txt | cut -c1-500 | head -40
echo "=====SECTION jflog"; docker logs jf 2>&1 | grep -E "\[(ERR|WRN)\]" | cut -c1-260 | sort | uniq -c | tail -25
echo "=====SECTION end"; exit 0
