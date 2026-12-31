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
ph MoveDown MoveDown; shot 03-ph-down2; ph MoveRight; shot 04-ph-right; ph Select; sleep 5; shot 05-ph-ok; ph MoveDown; ph MoveRight; shot 06-ph-detail; ph Back; sleep 2; shot 07-ph-back; ph MoveUp MoveUp MoveUp; shot 08-ph-up
ph GoToSearch; sleep 2; c -X POST $J/Sessions/$SID/Command -d '{"Name":"SendString","Arguments":{"PhoenixaText":"sintel","PhoenixaDone":"true"}}'; sleep 4; ph MoveDown; shot 09-ph-result
id() { grep Movie /tmp/items.txt | grep "$1" | jq -r '.[0]'; }
play() { cmd '{"do":"home"}' 3; wc -l < /tmp/stream.txt > /tmp/from; cmd "{\"do\":\"nav\",\"s\":{\"kind\":\"Player\",\"itemId\":\"$(id "$1")\",\"startTicks\":$3}}" 10; shot $2-a; sleep 12; shot $2-b; echo "=====SECTION media $2"; tail -n +$(cat /tmp/from) /tmp/stream.txt | grep -iE "gst|media|matroska|demux|decod|player" | grep -viE "servicergrd|lcm_service|splash|pkgmgrd" | cut -c1-330 | head -${4:-60}; }
play Tears 10-mp4 0
ph MoveRight; sleep 1; ph MoveUp; sleep 1; ph MoveUp; shot 11-ph-seekbar; ph MoveRight; sleep 1; shot 12-ph-scrub
play Sintel 13-mkv 0
play Bunny 14-mkvsubs 0
play Elephants 15-mkvext 0
play Tears 16-mp4resume 1200000000 20
cmd '{"do":"dash","tab":4}' 5; shot 17-dash; ph MoveRight MoveDown; shot 18-dash-ph
timeout 20 vega device is-app-running --appName $APP
echo "=====SECTION applog"; cut -c1-900 /tmp/applog.txt
echo "=====SECTION crash"; grep -E "ACR_BEGIN COMM:JS|JavaScript stack|	    at " /tmp/stream.txt | cut -c1-500 | head -40
echo "=====SECTION jflog"; docker logs jf 2>&1 | grep -E "\[(ERR|WRN)\]" | cut -c1-260 | sort | uniq -c | tail -25
echo "=====SECTION end"; exit 0
