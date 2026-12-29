#!/usr/bin/env bash
# Nimmt im Emulator einen künstlichen Ritt auf, liest den Speicher zurück und
# prüft ihn. Braucht eine eingerichtete ESP-IDF-Umgebung und qemu-xtensa.
set -euo pipefail
cd "$(dirname "$0")"
idf.py -B build-sim -D SDKCONFIG=build-sim/sdkconfig -D "SDKCONFIG_DEFAULTS=sdkconfig.defaults;sdkconfig.sim" build > build-sim.log 2>&1 || { tail -30 build-sim.log; exit 1; }
rm build-sim.log
cd build-sim
python -m esptool --chip esp32s3 merge-bin --pad-to-size 8MB -o flash.bin @flash_args > /dev/null
qemu-system-xtensa -nographic -M esp32s3 -drive file=flash.bin,if=mtd,format=raw \
    -global driver=timer.esp32s3.timg,property=wdt_disable,value=true < /dev/null > lauf.log 2>&1 &
qemu=$!
trap 'kill $qemu 2>/dev/null || true' EXIT
for _ in $(seq "${1:-90}"); do
    sleep 1
    grep -aqE 'beendet|Guru|abort\(\)|assert failed' lauf.log && break
done
sleep 1
kill $qemu
wait $qemu 2>/dev/null || true
grep -aE 'speicher|aufnahme|Guru|abort|assert|panic|rst:' lauf.log || true
dd if=flash.bin of=rides.bin bs=4096 skip=$((0x320000 / 4096)) status=none
node ../../tools/ritt.mjs rides.bin --schritt 4096
node ../test/pruefe_simulation.mjs rides.bin
