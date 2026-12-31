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
HIP=$(hostname -I | awk '{print $1}'); echo "host ip $HIP"
raw() { cmd "{\"do\":\"raw\",\"name\":\"$1\",\"url\":\"$2\",\"hdr\":$3,\"twice\":$4}" 16; }
B=distribution.bbb3d.renderfarming.net/video/mp4/bbb_sunflower_1080p_30fps_normal.mp4
curl -sIL http://$B | head -4; curl -sI http://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4 | head -3; curl -sI http://media.w3.org/2010/05/sintel/trailer.mp4 | head -5
raw public-http-bbb http://$B true true
raw public-http-w3 http://media.w3.org/2010/05/sintel/trailer.mp4 true true
raw public-https-w3 https://media.w3.org/2010/05/sintel/trailer.mp4 true true
sudo python3 -c "
import re;s=open('tools/host.py').read().replace('8900','80');exec(compile(s,'h','exec'))" >/dev/null 2>&1 &
sleep 2; raw hostip-port80 http://$HIP/fast.mp4 true true
IP6=1; raw nip-http http://$(echo $HIP | tr . -).nip.io:8900/fast.mp4 true true
timeout 20 vega exec vda shell "curl -sI http://10.0.2.2:8900/fast.mp4; id; ip addr | grep inet" 2>&1 | head
G=https://raw.githubusercontent.com/ietf-wg-cellar/matroska-test-files/master/test_files
cp /tmp/www/list.m3u /tmp/x; cat > /tmp/www/l2.m3u <<M
#EXTM3U
#EXTINF:-1 group-title="Films",MKV five
$G/test5.mkv
#EXTINF:-1 group-title="Films",Host mp4
http://$HIP:8900/fast.mp4
M
cmd '{"do":"m3u","url":"http://10.0.2.2:8900/l2.m3u","name":"T2"}' 4
cmd '{"do":"nav","s":{"kind":"LiveGroup","name":"Films"}}' 3; btn ok 14; shot 20-live-mkv; echo "=====SECTION medialog"; grep -iE "mediaserver|media.server|denied|avc:|netpol|cleartext|not permitted" /tmp/stream.txt | grep -viE "servicergrd|lcm_service|pkgmgrd|stemd" | cut -c1-300 | tail -80
timeout 20 vega device is-app-running --appName $APP
echo "=====SECTION applog"; cut -c1-900 /tmp/applog.txt
echo "=====SECTION crash"; grep -E "ACR_BEGIN COMM:JS|JavaScript stack|	    at " /tmp/stream.txt | cut -c1-500 | head -40
echo "=====SECTION jflog"; docker logs jf 2>&1 | grep -E "\[(ERR|WRN)\]" | cut -c1-260 | sort | uniq -c | tail -25
echo "=====SECTION end"; exit 0
