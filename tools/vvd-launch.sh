#!/bin/bash
# Starts the virtual device, installs the package, opens it and keeps pictures and logs
mkdir -p vvd-out
Xvfb :99 -screen 0 1920x1200x24 & export DISPLAY=:99
sleep 2
vega virtual-device start --help
(timeout 300 vega virtual-device start > vvd-out/start.txt 2>&1 &) 
for i in $(seq 1 40); do sleep 8; s=$(timeout 20 vega virtual-device status 2>&1); echo "$i $s" | tail -3; echo "$s" | grep -qi '"running": *true\|is running\|ready' && break; done
cat vvd-out/start.txt | tail -40
sleep 40
timeout 30 vega device list
import -window root vvd-out/0-booted.png
timeout 240 vega device install-app --packagePath PHOENIXA_x86_64.vpkg 2>&1 | tail -20
timeout 60 vega device launch-app --appName org.phoenicx.nova.main 2>&1 | tail
for t in 10 20 30; do sleep 10; import -window root vvd-out/app-$t.png; done
timeout 30 vega device running-apps 2>&1 | tail
timeout 40 vega exec vda shell "journalctl --no-pager -n 3000" > vvd-out/journal.txt 2>&1
timeout 40 vega exec vda shell "loggingctl log -n 3000" > vvd-out/logging.txt 2>&1
timeout 20 vega exec vda shell "ls -la /tmp /var/crash /data/crash 2>&1" > vvd-out/ls.txt
wc -l vvd-out/*.txt
grep -hiE "phoenicx|keplerscript|JSError|ReactNativeJS|SIGABRT|fatal" vvd-out/journal.txt vvd-out/logging.txt | cut -c1-400 | tail -150
exit 0
