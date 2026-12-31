#!/bin/bash
# Starts the virtual device, installs the package, opens it and prints pictures and logs
PKG=${1:-PHOENIXA_x86_64.vpkg}; APP=org.phoenicx.nova.main
mkdir -p vvd-out
Xvfb :99 -screen 0 1920x1200x24 >/dev/null 2>&1 & export DISPLAY=:99
sleep 2
(timeout 2200 vega virtual-device start -t 300 > vvd-out/start.txt 2>&1 &)
for i in $(seq 1 40); do sleep 8; timeout 20 vega device list 2>&1 | grep -q VirtualDevice && break; done
sleep 45
shot() { import -window root /tmp/s.png; convert /tmp/s.png -crop 962x542+100+99 +repage -quality 45 /tmp/s.jpg; echo "SHOT $1 $(base64 -w0 /tmp/s.jpg)"; }
sec() { echo "=====SECTION $1"; }
sec info; cat vvd-out/start.txt; timeout 20 vega device info
shot booted
(timeout 1700 vega exec vda shell "loggingctl log --follow" > vvd-out/stream.txt 2>&1 &)
sleep 3
xdotool mousemove 770 274 click 1; sleep 2
npm ci > /tmp/npm.log 2>&1; tail -1 /tmp/npm.log
try() { # name number shots
  sec "TRY $1"; (npx react-native build-vega --build-type Release --build-version "1.0.$2" --build-number "$2" > vvd-out/build-$1.txt 2>&1 || tail -40 vvd-out/build-$1.txt)
  timeout 60 vega device terminate-app --appName $APP >/dev/null 2>&1
  timeout 240 vega device install-app --packagePath $(ls build/x86_64-release/*.vpkg | head -1) 2>&1 | tail -2
  wc -l < vvd-out/stream.txt > /tmp/from
  timeout 60 vega device launch-app --appName $APP 2>&1 | tail -2
  for n in $(seq 1 $3); do sleep 4; shot $1-$n; done; timeout 20 vega device is-app-running --appName $APP
  tail -n +$(cat /tmp/from) vvd-out/stream.txt > /tmp/part.txt
  grep -E "ACR_BEGIN COMM:JS|JavaScript stack|	    at |PHOENIXA|ReactNativeJS|TypeError|ReferenceError|Invariant" /tmp/part.txt | cut -c1-700 | head -60
}
try app 101 4
cp tools/tour.js index.js
try tour 102 32
sec end
exit 0
