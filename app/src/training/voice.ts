// Stimme und Vibration. Am Handy über das Betriebssystem, im Browser über dessen Sprachausgabe.
import { TextToSpeech } from '@capacitor-community/text-to-speech';
import { Capacitor } from '@capacitor/core';
import { Haptics } from '@capacitor/haptics';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { Cue } from './coach.ts';
import { choose, german, type Voice } from './voices.ts';

export type Talk = 'all' | 'changes' | 'off';
const TALK = 'bascule.ansagen', BUZZ = 'bascule.vibration', native = () => Capacitor.isNativePlatform();
export const talk = () => (localStorage.getItem(TALK) ?? 'all') as Talk, setTalk = (t: Talk) => localStorage.setItem(TALK, t);
export const buzzes = () => localStorage.getItem(BUZZ) !== 'aus', setBuzzes = (on: boolean) => localStorage.setItem(BUZZ, on ? 'an' : 'aus');

/** Längen in ms, abwechselnd Vibration und Pause. Jede Art ist ohne Hinsehen zu unterscheiden. */
const PATTERN: Record<Cue['kind'], number[]> = { change: [600, 200, 600], soon: [150], nudge: [150, 120, 150, 120, 150], done: [900] };

export function buzz(kind: Cue['kind']) {
  if (!buzzes()) return;
  if (!native()) { navigator.vibrate?.(PATTERN[kind]); return; }
  let at = 0;
  PATTERN[kind].forEach((ms, i) => { if (i % 2 === 0) setTimeout(() => void Haptics.vibrate({ duration: ms }).catch(() => {}), at); at += ms; });
}

const VOICE = 'bascule.stimme';
export const voiceId = () => localStorage.getItem(VOICE), setVoice = (id: string) => localStorage.setItem(VOICE, id);
/** Deutsche Stimmen des iPhones, sonst null: Android und Browser wählen selbst */
export async function voices(): Promise<Voice[] | null> {
  if (Capacitor.getPlatform() !== 'ios') return null;
  return TextToSpeech.getSupportedVoices().then((v) => german(v.voices), () => null);
}

/** Meldet, ob gesprochen wurde: Ohne deutsche Stimme soll der Mensch das vor dem Ritt erfahren. */
export async function speak(text: string): Promise<boolean> {
  try {
    if (native()) { if (!(await TextToSpeech.isLanguageSupported({ lang: 'de-DE' }).catch(() => ({ supported: true }))).supported) return false; const v = choose((await voices()) ?? [], voiceId()); await TextToSpeech.stop().catch(() => {}); await TextToSpeech.speak({ ...(v ? { voice: v.index } : {}), text, lang: 'de-DE', rate: 1, category: 'playback' }); return true; }
    if (!('speechSynthesis' in window)) return false;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'de-DE';
    speechSynthesis.speak(u);
    return true;
  } catch { return false; }
}

export function give(cues: Cue[]) {
  const c = cues.at(-1);
  if (!c) return;
  buzz(c.kind);
  const t = talk();
  if (t === 'all' || (t === 'changes' && (c.kind === 'change' || c.kind === 'done'))) void speak(c.text);
}

// Bei gesperrtem Bildschirm hält das Betriebssystem die App an. Die Wechsel kommen dann als
// Mitteilungen mit Ton; eine Apple Watch zeigt sie von selbst am Handgelenk.
const FIRST = 7000, MOST = 40, CHANNEL = 'training', android = () => Capacitor.getPlatform() === 'android';
export async function askNotifications() {
  if (!native()) return;
  await LocalNotifications.requestPermissions().catch(() => {});
  if (android()) await LocalNotifications.createChannel({ id: CHANNEL, name: 'Wechsel im Training', importance: 5, vibration: true }).catch(() => {});
}
export async function planNotifications(list: { at: number; text: string }[]) {
  if (!native()) return;
  await LocalNotifications.cancel({ notifications: Array.from({ length: MOST }, (_, i) => ({ id: FIRST + i })) }).catch(() => {});
  const soon = list.filter((x) => x.at > Date.now() + 1000).slice(0, MOST);
  if (soon.length) await LocalNotifications.schedule({ notifications: soon.map((x, i) => ({ id: FIRST + i, title: 'Training', body: x.text, schedule: { at: new Date(x.at), allowWhileIdle: true },
    // Ohne diese Angabe bliebe die Mitteilung am iPhone stumm. Den Namen gibt es nicht, dann nimmt iOS den üblichen Ton.
    ...(android() ? { channelId: CHANNEL } : { sound: 'default' }) })) }).catch(() => {});
}
