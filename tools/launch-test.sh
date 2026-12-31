#!/bin/bash
# Opens the package on the Vega Virtual Device and fails when PHOENIXA doesn't stay open.
# Usage: tools/launch-test.sh PHOENIXA_x86_64.vpkg
APP=org.phoenicx.nova.main
Xvfb :99 -screen 0 1920x1200x24 >/dev/null 2>&1 &
export DISPLAY=:99
sleep 2
(timeout 900 vega virtual-device start -t 300 > /tmp/vvd-start.txt 2>&1 &)
for i in $(seq 1 40); do sleep 8; timeout 20 vega device list 2>&1 | grep -q VirtualDevice && break; done
sleep 45
(timeout 300 vega exec vda shell "loggingctl log --follow" > /tmp/vvd-log.txt 2>&1 &)
sleep 3
timeout 240 vega device install-app --packagePath "$1" || { cat /tmp/vvd-start.txt; echo "The virtual device or the installation failed"; exit 1; }
timeout 60 vega device launch-app --appName $APP
for t in 10 30; do
  [ $t = 10 ] && sleep 10 || sleep 20
  r=$(timeout 20 vega device is-app-running --appName $APP 2>&1)
  echo "After $t s: $r"
  if ! echo "$r" | grep -q "is running"; then
    echo "PHOENIXA closed after opening:"
    grep -E "ACR_BEGIN COMM|JavaScript stack|	    at " /tmp/vvd-log.txt | grep -v "stem{family" | cut -c1-400 | tail -30
    exit 1
  fi
done
echo "PHOENIXA opens and stays open"
