import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent } from 'react';

// Keep these breakpoints in sync with the map and catalogue styles.
const upright = matchMedia('(max-width: 890px) and (min-height: 561px)');
const low = matchMedia('(max-height: 560px)');
const useMedia = (query: MediaQueryList) =>
  useSyncExternalStore(
    (changed) => {
      query.addEventListener('change', changed);
      return () => query.removeEventListener('change', changed);
    },
    () => query.matches,
  );

export function useSheet(close: () => void, catalog = false) {
  const box = useRef<HTMLElement>(null);
  const portrait = useMedia(upright);
  const landscape = useMedia(low);
  const side = landscape && !catalog;
  const [expanded, setExpanded] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const start = useRef<{ id: number; pos: number; size: number } | null>(null);
  const position = (e: PointerEvent) => (side ? e.clientX : e.clientY);
  const resizable = portrait || side;
  const open = resizable ? expanded : !collapsed;
  const toggle = () => (resizable ? setExpanded(!expanded) : setCollapsed(!collapsed));

  // A native fling on the handle can swallow the next tap even after pointer capture ends.
  useEffect(() => {
    const header = box.current?.querySelector('header');
    if (!header || (!resizable && !catalog)) return;
    const preventFling = (event: TouchEvent) => {
      if (start.current && event.cancelable) event.preventDefault();
    };
    header.addEventListener('touchmove', preventFling, { passive: false });
    return () => header.removeEventListener('touchmove', preventFling);
  }, [resizable, catalog]);

  const grip = {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if (!e.isPrimary || e.button !== 0 || (e.target as Element).closest('button')) return;
      const el = box.current!;
      start.current = { id: e.pointerId, pos: position(e), size: side ? el.offsetWidth : el.offsetHeight };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      const from = start.current;
      if (resizable && from?.id === e.pointerId) setDrag(Math.max(0, from.size + from.pos - position(e)));
    },
    onPointerUp(e: PointerEvent<HTMLElement>) {
      const from = start.current;
      if (from?.id !== e.pointerId) return;
      start.current = null;
      setDrag(null);
      const moved = position(e) - from.pos;
      if (Math.abs(moved) <= 28) return;
      if (!resizable) return setCollapsed(moved > 0);
      if (moved < 0) return setExpanded(true);
      const map = box.current!.parentElement!;
      const span = side ? map.clientWidth : map.clientHeight;
      if (expanded && from.size - moved > span * 0.3) setExpanded(false);
      else close();
    },
    onLostPointerCapture(e: PointerEvent<HTMLElement>) {
      if (start.current?.id !== e.pointerId) return;
      start.current = null;
      setDrag(null);
    },
  };
  return {
    portrait,
    landscape,
    open,
    toggle,
    grip,
    expanded,
    box,
    style: resizable && drag !== null ? { [side ? 'width' : 'height']: drag, transition: 'none' } : undefined,
  };
}
