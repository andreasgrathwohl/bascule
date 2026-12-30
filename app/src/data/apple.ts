// Anmelden mit Apple (ios/App/App/ApplePlugin.swift). Auf Android gibt es das nicht, dort gilt E-Mail.
import { Capacitor, registerPlugin } from '@capacitor/core';
interface ApplePlugin { signIn(o: { nonce: string }): Promise<{ token: string; /** nur beim allerersten Mal */ name: string }>;
  /** Womit sich dieses Gerät entsperren lässt, leer = gar nicht */
  lockKind(): Promise<{ kind: '' | 'Face ID' | 'Touch ID' | 'Code' }>;
  unlock(): Promise<void> }
/** Im Browser nur der Ersatz aus e2e/konto.mjs */
const replaced = () => (window as { basculeApple?: ApplePlugin }).basculeApple;
export const apple = registerPlugin<ApplePlugin>('BasculeApple', { web: () => replaced()! });
export const hasApple = () => Capacitor.getPlatform() === 'ios' || !!replaced();
export const appleProof = (nonce: string) => apple.signIn({ nonce });
