// Das iPhone als Sensor, solange kein eigener da ist (ios/App/App/PhonePlugin.swift). Es schreibt
// die Datei selbst, damit die Aufnahme auch bei gesperrtem Bildschirm läuft.
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { PHONE_ROLE } from 'bascule-auswertung/recording';
import type { Place } from 'bascule-auswertung';
import type { Sport } from './protocol.ts';

export const PHONE_RATE = 240;
export interface Access { motion: boolean; /** Standort erlaubt */ place: boolean; /** genauer Standort */ precise: boolean }
export interface PhoneLive { first: number; step: number; values: number[][]; seconds: number; speed: number | null }
/** Eigener Server (docs/SERVER.md). address leer = aus; pending: Ritte, die noch nicht ganz dort sind */
export interface ServerState { address: string; pending: number; state: '' | 'ok' | 'error'; reason: string }
interface PhonePlugin {
  prepare(): Promise<Access>;
  start(o: { name: string; session: number; sport: number; role: number }): Promise<void>;
  stop(): Promise<{ pages: number; seconds: number; error: string }>;
  status(): Promise<Access & { recording: boolean; name: string; seconds: number }>;
  /** Mit address: speichern und ausprobieren, wirft mit dem Grund */
  server(o: { address?: string; key?: string }): Promise<ServerState>;
  addListener(name: 'live', f: (e: PhoneLive) => void): Promise<PluginListenerHandle>;
  addListener(name: 'ended', f: (e: { error: string }) => void): Promise<PluginListenerHandle>;
}
/** Im Browser gibt es keinen Rekorder, nur den Ersatz aus e2e/handy.mjs. */
const replaced = () => (window as { basculePhone?: PhonePlugin }).basculePhone;
export const phone = registerPlugin<PhonePlugin>('BasculePhone', { web: () => replaced()! });
export const hasPhone = () => Capacitor.getPlatform() === 'ios' || !!replaced();
export const startPhoneFile = (name: string, session: number, sport: Sport, place: Place) => phone.start({ name, session, sport, role: PHONE_ROLE[place] });
