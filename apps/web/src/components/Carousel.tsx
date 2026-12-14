import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./Icon";

/**
 * A single horizontal row you scroll sideways through — the way Spotify and Apple
 * Music lay out shelves. Replaces a wrapping grid that only showed one row (and got
 * clipped) with one swipeable, snap-aligned track plus arrow buttons on wide screens.
 */
export function Carousel({ children, className = "", label }: { children: ReactNode; className?: string; label?: string }) {
  const track = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState<{ start: boolean; end: boolean }>({ start: true, end: true });

  const measure = useCallback(() => {
    const el = track.current;
    if (!el) return;
    const start = el.scrollLeft <= 2;
    const end = el.scrollLeft >= el.scrollWidth - el.clientWidth - 2;
    setEdge((p) => (p.start === start && p.end === end ? p : { start, end }));
  }, []);

  useEffect(() => {
    measure();
    const el = track.current;
    if (!el) return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure, children]);

  const nudge = (dir: 1 | -1) => {
    const el = track.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(240, el.clientWidth * 0.8), behavior: "smooth" });
  };

  return (
    <div className={`carousel ${edge.start ? "atStart" : ""} ${edge.end ? "atEnd" : ""}`}>
      <button type="button" className="carArrow prev" aria-label={`Scroll ${label ?? "list"} left`}
        tabIndex={-1} onClick={() => nudge(-1)}><Icon name="chev-left" /></button>
      <div ref={track} className={`carTrack ${className}`} onScroll={measure}
        role="group" aria-label={label}>
        {children}
      </div>
      <button type="button" className="carArrow next" aria-label={`Scroll ${label ?? "list"} right`}
        tabIndex={-1} onClick={() => nudge(1)}><Icon name="chev-right" /></button>
    </div>
  );
}
