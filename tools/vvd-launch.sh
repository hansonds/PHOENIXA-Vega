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
sec loghelp; timeout 20 vega exec vda shell "loggingctl log --help" 2>&1 | head -40
sec install; timeout 240 vega device install-app --packagePath $PKG 2>&1 | tail -5
timeout 60 vega device launch-app --appName $APP 2>&1 | tail -5
sleep 6; shot app-6; timeout 20 vega device is-app-running --appName $APP
sleep 20; shot app-26; timeout 20 vega device is-app-running --appName $APP
sec help; timeout 20 vega exec vda shell "loggingctl --help" 2>&1 | head -40; timeout 20 vega exec vda shell "ls /tmp /data /var/log /home 2>&1" | head -60
sec applog; grep -E "Launched in pid" vvd-out/stream.txt | grep phoenicx; for P in $(grep -oE "org.phoenicx.nova.main.*Launched in pid [0-9]+" vvd-out/stream.txt | grep -oE "[0-9]+$" | sort -u); do sec "pid $P"; grep -E "\[$P\]|PID[=:]$P|pid=$P" vvd-out/stream.txt | cut -c1-900 | head -200; done
sec acr; grep "acr_core_dump\[" vvd-out/stream.txt | grep -i phoenicx | cut -c1-500 | head -20
mkdir -p /tmp/doc; timeout 300 vega device doctor --directory /tmp/doc --appName $APP 2>&1 | tail -30; find /tmp/doc -type f | head -60
for z in $(find /tmp/doc -name '*.zip' -o -name '*.tar.gz' -o -name '*.tgz'); do (cd /tmp/doc; case $z in *.zip) unzip -qo $z;; *) tar xzf $z;; esac); done
find /tmp/doc -type f | grep -iE "acr|crash|tomb" | head -40
for f in $(find /tmp/doc -type f | grep -iE "phoenicx" | head -4); do sec "FILE $f"; file $f; (zcat $f 2>/dev/null || cat $f) | strings -n 4 | cut -c1-500 | head -400; done
sec end
exit 0
