#!/bin/bash
# Erzeugt und prüft alle Fertigungsdaten. Aufruf: quelle/bauen.sh [--neu-verlegen]
# Für --neu-verlegen: FREEROUTING=/pfad/freerouting-2.6.0.jar
set -euo pipefail
cd "$(dirname "$0")/.."; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; mkdir -p fertigung
ki() { docker run --rm -u 0 -v "$PWD:/p" -v "$T:/t" -w /p/kicad kicad/kicad:9.0.9 "$@" 2> >(grep -v -i "assert\|debug" >&2); }
python3 quelle/footprints.py; cp quelle/projekt.json kicad/bascule.kicad_pro; python3 quelle/schaltplan.py
ki kicad-cli sch erc --severity-all --exit-code-violations -o /t/erc.rpt bascule.kicad_sch
ki kicad-cli sch export netlist -o /t/b.net bascule.kicad_sch
python3 quelle/pruefen.py "$T/b.net"
ki python3 ../quelle/layout.py /t/eins.kicad_pcb /t/b.net; ki python3 ../quelle/layout.py /t/nutzen.kicad_pcb /t/b.net --rahmen
cp quelle/projekt.json "$T/eins.kicad_pro"; cp quelle/projekt.json "$T/nutzen.kicad_pro"
if [ "${1:-}" = "--neu-verlegen" ]; then
  ki python3 ../quelle/dsn.py /t/eins.kicad_pcb /t/eins.dsn
  docker run --rm --network none -v "$T:/t" -v "$FREEROUTING:/fr.jar" eclipse-temurin:25-jre java -Djava.awt.headless=true -jar /fr.jar -de /t/eins.dsn -do /t/eins.ses -mp 25 --gui.enabled=false -da --router.autorouter.via_in_pad=false --router.optimizer.enabled=false | tail -3
  cp "$T/eins.ses" kicad/bascule.ses
fi
ki python3 ../quelle/fertig.py /t/eins.kicad_pcb bascule.ses /t/nutzen.kicad_pcb bascule.kicad_pcb
cp quelle/projekt.json kicad/bascule.kicad_pro
ki kicad-cli pcb drc --severity-error --schematic-parity --exit-code-violations -o ../fertigung/pruefbericht-drc.txt bascule.kicad_pcb
rm -rf "$T/g"; mkdir "$T/g"
ki kicad-cli pcb export gerbers --layers F.Cu,In1.Cu,In2.Cu,B.Cu,F.Paste,B.Paste,F.Silkscreen,B.Silkscreen,F.Mask,B.Mask,Edge.Cuts --subtract-soldermask --no-x2 -o /t/g/ bascule.kicad_pcb
ki kicad-cli pcb export drill --format excellon --excellon-separate-th --excellon-oval-format alternate -o /t/g/ bascule.kicad_pcb
ki sh -c 'chmod -R a+rwX /t /p/kicad /p/fertigung'
rm -f fertigung/bascule-gerber.zip; (cd "$T/g" && zip -qr -X - .) > fertigung/bascule-gerber.zip
ki python3 ../quelle/ausgabe.py bascule.kicad_pcb ../fertigung
ki kicad-cli sch export pdf -o ../fertigung/bascule-schaltplan.pdf bascule.kicad_sch
ki sh -c 'kicad-cli pcb render --side top -w 1600 -h 1500 --zoom 1.1 -o ../fertigung/bestueckung-oben.png bascule.kicad_pcb; kicad-cli pcb render --side bottom -w 1600 -h 1500 --zoom 1.1 -o ../fertigung/bestueckung-unten.png bascule.kicad_pcb' > /dev/null
ls -la fertigung
