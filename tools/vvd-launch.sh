#!/bin/bash
# Starts the virtual device, installs the package, opens it and prints pictures and logs
PKG=${1:-PHOENIXA_x86_64.vpkg}; APP=org.phoenicx.nova.main
mkdir -p vvd-out
Xvfb :99 -screen 0 1920x1200x24 >/dev/null 2>&1 & export DISPLAY=:99
sleep 2
(timeout 1500 vega virtual-device start -t 300 > vvd-out/start.txt 2>&1 &)
for i in $(seq 1 40); do sleep 8; timeout 20 vega device list 2>&1 | grep -q VirtualDevice && break; done
sleep 45
shot() { import -window root /tmp/s.png; convert /tmp/s.png -resize 900x -quality 55 /tmp/s.jpg; echo "SHOT $1 $(base64 -w0 /tmp/s.jpg)"; }
sec() { echo "=====SECTION $1"; }
sec info; cat vvd-out/start.txt; timeout 20 vega device info
shot booted
(timeout 200 vega exec vda shell "loggingctl log --follow" > vvd-out/stream.txt 2>&1 &)
(timeout 200 vega device start-log-stream > vvd-out/stream2.txt 2>&1 &)
sleep 3
sec install; timeout 240 vega device install-app --packagePath $PKG 2>&1 | tail -5
timeout 60 vega device launch-app --appName $APP 2>&1 | tail -5
sleep 6; shot app-6; timeout 20 vega device is-app-running --appName $APP
sleep 20; shot app-26; timeout 20 vega device is-app-running --appName $APP
sec help; timeout 20 vega exec vda shell "loggingctl --help" 2>&1 | head -40; timeout 20 vega exec vda shell "ls /tmp /data /var/log /home 2>&1" | head -60
sec stream; wc vvd-out/stream*.txt; head -c 300 vvd-out/stream.txt; head -c 300 vvd-out/stream2.txt
cat vvd-out/stream.txt vvd-out/stream2.txt | grep -iE "phoenicx|keplerscript|ReactNative|JSError|SIGABRT|SIGSEGV|fatal|crash|exception|splash" | cut -c1-600 | head -300
sec crash; mkdir -p vvd-out/doc; timeout 120 vega device copy-logs --help; timeout 180 vega device doctor --help | head -30
(cd vvd-out/doc && timeout 240 vega device doctor 2>&1 | tail -20); find vvd-out/doc -type f | head -50
for f in $(find vvd-out/doc -type f -size -3M | head -60); do if (file $f | grep -q text) && grep -qi phoenicx $f; then sec "FILE $f"; grep -iE -A25 "phoenicx" $f | cut -c1-400 | head -160; fi; done
sec end
exit 0
