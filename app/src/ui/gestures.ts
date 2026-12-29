// Wischen wie in anderen iPhone-Apps: vom linken Rand zurück, quer durch die Teile
// eines Ritts, Blätter nach unten weg. Android meldet seine Zurück-Geste selbst.
import { App as Native } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { cameBack, goUp, parts, scrollOf } from './route.ts';

/** Pixel und Pixel je Millisekunde. Ein kurzer schneller Wisch zählt wie ein langer langsamer. */
const EDGE = 28, FLICK = 0.45, SLIDE_MS = 230;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const page = () => document.querySelector<HTMLElement>('.app > main');
const blocked = () => !!document.querySelector('dialog[open], .lock');

/** Folgt einem Finger. take entscheidet beim ersten Ruck, ob die Geste gemeint ist. */
function track(el: HTMLElement | Document, on: { start: (t: Touch, target: Element) => boolean; take: (dx: number, dy: number) => boolean | null; move: (dx: number, dy: number) => void; end: (dx: number, dy: number, vx: number, vy: number) => void }) {
  let from: Touch | null = null, taken = false, last: { x: number; y: number; t: number }[] = [];
  const start = (e: Event) => { const { touches, target } = e as TouchEvent; from = touches.length === 1 && on.start(touches[0], target as Element) ? touches[0] : null; if (taken) on.end(0, 0, 0, 0); taken = false; last = []; };
  const move = (e: Event) => {
    if (!from) return;
    const t = (e as TouchEvent).touches[0], dx = t.clientX - from.clientX, dy = t.clientY - from.clientY;
    if (!taken) { const w = on.take(dx, dy); if (w === null) return; if (!w) { from = null; return; } taken = true; }
    if (e.cancelable) e.preventDefault();
    last = [...last.slice(-4), { x: dx, y: dy, t: e.timeStamp }];
    on.move(dx, dy);
  };
  const end = (e: Event) => {
    if (!taken) { from = null; return; }
    const a = last[0], b = last.at(-1)!, fresh = e.timeStamp - b.t < 80, ms = Math.max(1, b.t - a.t);
    from = null; taken = false;
    if (e.type === 'touchcancel') on.end(0, 0, 0, 0); else on.end(b.x, b.y, fresh ? (b.x - a.x) / ms : 0, fresh ? (b.y - a.y) / ms : 0);
  };
  el.addEventListener('touchstart', start, { passive: true }); el.addEventListener('touchmove', move, { passive: false }); el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);
  return () => { el.removeEventListener('touchstart', start); el.removeEventListener('touchmove', move); el.removeEventListener('touchend', end); el.removeEventListener('touchcancel', end); };
}

/** Vom linken Rand zurück. true, solange die Seite darunter zu sehen ist. now: Kennung der Seite, up: wohin zurück */
export function useSwipeBack(now: string, up: string | null): boolean {
  const [peek, setPeek] = useState(false), to = useRef(up), swiped = useRef(false), was = useRef<{ now: string; up: string | null } | null>(null);
  to.current = up;
  useEffect(() => {
    let busy = false;
    const place = (x: number, slide: boolean) => {
      const m = page(), u = document.querySelector<HTMLElement>('.under'), t = slide ? `transform ${SLIDE_MS}ms cubic-bezier(.2, .8, .3, 1)` : 'none';
      if (m) { m.style.transition = t; m.style.transform = `translateX(${x}px)`; }
      if (u) { u.style.transition = t; u.style.transform = `translateX(${(x / innerWidth - 1) * 25}%)`; }
    };
    const clear = () => { const m = page(); if (m) { m.style.transition = ''; m.style.transform = ''; m.classList.remove('dragged'); } setPeek(false); busy = false; };
    return track(document, {
      start: (t) => !busy && to.current !== null && t.clientX <= EDGE && !blocked(),
      take: (dx, dy) => (Math.abs(dy) > 10 && Math.abs(dy) > dx ? false : dx > 8 ? (setPeek(true), page()?.classList.add('dragged'), true) : null),
      move: (dx) => place(Math.max(0, dx), false),
      end: (dx, _, vx) => {
        const go = to.current !== null && (vx > FLICK || (dx > innerWidth * 0.35 && vx > -FLICK));
        busy = true;
        place(go ? innerWidth : 0, true);
        setTimeout(() => { if (go && to.current !== null) { swiped.current = true; busy = false; goUp(to.current); } else clear(); }, calm() ? 0 : SLIDE_MS);
      },
    });
  }, []);
  // Neue Seite: vorwärts von rechts, zurück von links herein. Nach dem Wischen steht sie schon da.
  useLayoutEffect(() => {
    const old = was.current, same = (path: string | null | undefined, at: string) => path != null && parts(path).join('/') === parts(at).join('/');
    was.current = { now, up: to.current };
    if (!old || old.now === now) return;
    const m = page(), back = cameBack(), out = same(old.up, now), into = same(to.current, old.now);
    if (m) {
      m.style.transition = ''; m.style.transform = ''; m.classList.remove('dragged');
      if (!swiped.current && !calm() && (out || into)) m.animate([{ transform: `translateX(${out ? -36 : 48}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.2, .8, .3, 1)' });
    }
    swiped.current = false;
    setPeek(false);
    scrollTo(0, back ? scrollOf(location.hash) : 0);
  }, [now]);
  // Android: erst ein offenes Blatt schließen, dann eine Ebene hoch, zuletzt die App verlassen.
  useEffect(() => {
    if (Capacitor.getPlatform() !== 'android') return;
    const l = Native.addListener('backButton', () => {
      const d = document.querySelector<HTMLDialogElement>('dialog[open]');
      if (d) d.close(); else if (blocked()) return; else if (to.current !== null) goUp(to.current); else if (parts(location.hash).length) goUp('/'); else void Native.minimizeApp();
    });
    return () => { void l.then((x) => x.remove()); };
  }, []);
  return peek && up !== null;
}

/** Quer wischen blättert zum nächsten Teil. Diagramme, in denen man selbst schiebt, bleiben ausgenommen. */
export function useSwipeParts(ref: RefObject<HTMLElement | null>, turn: { prev?: () => void; next?: () => void }) {
  const at = useRef(turn);
  at.current = turn;
  useEffect(() => {
    const el = ref.current!;
    return track(el, {
      start: (t, target) => t.clientX > EDGE && !blocked() && !target.closest('.scrub, .strip, .track-map, input, select'),
      take: (dx, dy) => (Math.abs(dy) > 10 && Math.abs(dy) * 1.5 > Math.abs(dx) ? false : Math.abs(dx) > 12 ? true : null),
      move: (dx) => { el.style.transition = 'none'; el.style.transform = `translateX(${dx * ((dx < 0 ? at.current.next : at.current.prev) ? 0.6 : 0.15)}px)`; },
      end: (dx, _, vx) => {
        const go = dx < -70 || (dx < -20 && vx < -FLICK) ? at.current.next : dx > 70 || (dx > 20 && vx > FLICK) ? at.current.prev : undefined;
        el.style.transition = go ? 'none' : 'transform .2s'; el.style.transform = '';
        if (!go) return;
        go();
        if (!calm()) el.animate([{ transform: `translateX(${dx < 0 ? 60 : -60}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.2, .8, .3, 1)' });
      },
    });
  }, [ref]);
}

/** Blatt am Handy nach unten wegwischen */
export function useSwipeDown(ref: RefObject<HTMLDialogElement | null>) {
  useEffect(() => {
    const el = ref.current!;
    return track(el, {
      start: (_, target) => { const s = target.closest<HTMLElement>('.scroll'); return innerWidth < 760 && el.scrollTop <= 0 && !(s && s.scrollTop > 0) && !target.closest('input[type=range]'); },
      take: (dx, dy) => (dy < -6 || Math.abs(dx) > 12 ? false : dy > 8 ? true : null),
      move: (_, dy) => { el.style.transition = 'none'; el.style.transform = `translateY(${Math.max(0, dy)}px)`; },
      end: (_, dy, __, vy) => {
        const shut = vy > FLICK || (dy > el.offsetHeight * 0.35 && vy > -FLICK);
        el.style.transition = 'transform .2s'; el.style.transform = shut ? 'translateY(100%)' : '';
        if (shut) setTimeout(() => { el.style.transition = ''; el.style.transform = ''; el.close(); }, calm() ? 0 : 190);
      },
    });
  }, [ref]);
}
