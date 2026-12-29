// Brücke zur Apple Watch (ios/App/App/WatchPlugin.swift). Ohne Uhr geschieht nichts.
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { CoachState, Cue } from './coach.ts';

export type WatchCommand = 'pause' | 'resume' | 'skip';
interface WatchPlugin {
  /** Stand für die Uhr. Sie zählt danach selbst weiter, auch ohne Verbindung. */
  update(o: { state: string }): Promise<void>;
  buzz(o: { kind: string; text: string }): Promise<void>;
  status(): Promise<{ paired: boolean; installed: boolean }>;
  addListener(name: 'command', f: (e: { command: WatchCommand }) => void): Promise<PluginListenerHandle>;
}
const plugin = registerPlugin<WatchPlugin>('BasculeWatch'), here = () => Capacitor.getPlatform() === 'ios';

export function toWatch(s: CoachState | null) {
  if (!here()) return;
  const state = s && !s.over ? { phases: s.phases.map((p) => ({ gait: p.gait, kind: p.kind, seconds: p.seconds, pace: p.pace ?? 0, round: p.round, rounds: p.rounds })), index: s.index, since: s.since, pausedAt: s.pausedAt ?? 0 } : null;
  void plugin.update({ state: JSON.stringify(state) }).catch(() => {});
}
export function nudgeWatch(c: Cue) { if (here()) void plugin.buzz({ kind: c.kind, text: c.text }).catch(() => {}); }
export async function watchStatus() { try { return here() ? await plugin.status() : null; } catch { return null; } }
export function onWatch(f: (c: WatchCommand) => void) { if (here()) void plugin.addListener('command', (e) => f(e.command)).catch(() => {}); }
