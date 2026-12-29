import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/** Breite des Kastens in Pixeln. So bleiben Punkte, Striche und Schrift auf jedem Gerät gleich groß. */
export function Chart({ height, label, children, className }: { height: number; label: string; className?: string; children: (width: number) => ReactNode }) {
  const ref = useRef<HTMLDivElement>(null), [w, setW] = useState(350);
  useLayoutEffect(() => {
    const el = ref.current!, measure = () => setW(Math.max(120, Math.round(el.clientWidth)));
    measure();
    const o = new ResizeObserver(measure);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return <div ref={ref} className={className} style={{ height }}><svg role="img" aria-label={label} width={w} height={height} viewBox={`0 0 ${w} ${height}`}>{children(w)}</svg></div>;
}
