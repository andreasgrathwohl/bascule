import { BleClient, ConnectionPriority } from '@capacitor-community/bluetooth-le';
import { Capacitor } from '@capacitor/core';
import type { Link } from './protocol.ts';

const uuid = (n: number) => `b15c000${n}-a257-4d3e-8f6c-912b5e0d7a41`;
const SERVICE = uuid(1), CONTROL = uuid(2), DATA = uuid(3), LIVE = uuid(4);
const bytes = (d: DataView) => new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Zuletzt gewählter Sensor, damit beim nächsten Mal ein Tipp reicht. */
const LAST = 'bascule.sensor';

/** Was Handy oder Browser melden, in Worten, mit denen man etwas anfangen kann. */
export function explain(e: unknown): Error {
  const m = e instanceof Error ? e.message : String(e), say = (t: string) => new Error(t, { cause: e });
  if (/not available|not supported|unavailable/i.test(m)) return say('Hier gibt es kein Bluetooth. Nimm die App auf dem Handy oder Tablet.');
  if (/cancel|no device selected|user gesture/i.test(m)) return say('Kein Sensor ausgewählt.');
  if (/no device found|not found/i.test(m)) return say('Kein Sensor gefunden. Bewege ihn kurz, damit er aufwacht, und halte das Handy daneben.');
  if (/denied|permission|unauthori[sz]ed/i.test(m)) return say('Bluetooth ist für diese App nicht erlaubt. Schalte es in den Einstellungen des Handys unter Bascule frei.');
  if (/not enabled|disabled|powered? ?off/i.test(m)) return say('Bluetooth ist aus. Schalte es ein und versuch es noch einmal.');
  if (/timeout|timed out/i.test(m)) return say('Der Sensor antwortet nicht. Bewege ihn kurz, damit er aufwacht, und halte das Handy daneben.');
  return e instanceof Error ? e : new Error(m);
}

export async function connectBluetooth(choose: boolean): Promise<Link> {
  try { return await open(choose); } catch (e) { throw explain(e); }
}
async function open(choose: boolean): Promise<Link> {
  await BleClient.initialize({ androidNeverForLocation: true });
  await BleClient.setDisplayStrings({ scanning: 'Suche Sensor …', cancel: 'Abbrechen', availableDevices: 'Sensor wählen', noDeviceFound: 'Kein Sensor gefunden' });
  const known = JSON.parse(localStorage.getItem(LAST) ?? 'null') as { id: string; name: string } | null;
  let device = known;
  if (!device || choose) { const d = await BleClient.requestDevice({ services: [SERVICE] }); device = { id: d.deviceId, name: d.name ?? 'Bascule' }; }
  else if (Capacitor.getPlatform() === 'ios') await BleClient.getDevices([device.id]); // sonst kennt iOS die Kennung nicht

  const { id, name } = device;
  const link: Link = {
    id, name, onControl: () => {}, onData: () => {}, onLive: () => {}, onClosed: () => {},
    write: (b) => BleClient.write(id, SERVICE, CONTROL, new DataView(b.buffer, b.byteOffset, b.byteLength)),
    close: () => BleClient.disconnect(id),
  };
  await BleClient.connect(id, () => link.onClosed());
  try {
    // Der Sensor verschlüsselt erst nach dem Koppeln; bis dahin lehnt er ab.
    for (let n = 0; ; n++) {
      try {
        await BleClient.startNotifications(id, SERVICE, CONTROL, (v) => link.onControl(bytes(v)));
        await BleClient.startNotifications(id, SERVICE, DATA, (v) => link.onData(bytes(v)));
        await BleClient.startNotifications(id, SERVICE, LIVE, (v) => link.onLive(bytes(v)));
        break;
      } catch (e) { if (n >= 9) throw e; await wait(1000); }
    }
    if (Capacitor.getPlatform() === 'android') await BleClient.requestConnectionPriority(id, ConnectionPriority.CONNECTION_PRIORITY_HIGH).catch(() => {});
  } catch (e) {
    await BleClient.disconnect(id).catch(() => {});
    throw new Error('Koppeln hat nicht geklappt. Stecke den Sensor neu ans USB-Kabel und verbinde innerhalb von zwei Minuten.', { cause: e });
  }
  localStorage.setItem(LAST, JSON.stringify({ id, name }));
  return link;
}
