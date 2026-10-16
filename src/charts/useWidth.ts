import { useLayoutEffect, useState } from 'react';
import type { RefObject } from 'react';

/**
 * The rendered width of an element, kept current (ZEEL, Thermal Network
 * Studio). **Zero means unknown, and unknown means desktop**: jsdom lays
 * nothing out, and an export's off-screen copy is drawn at the desk width.
 */
export function useWidth(ref: RefObject<Element | null>): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setWidth(Math.floor(element.getBoundingClientRect().width));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

/** Below this a chart draws its phone layout (fewer ticks, shorter labels). */
export const COMPACT_BELOW = 560;
/** What a chart is drawn at when its box has no width yet (jsdom, first frame). */
export const DESK_WIDTH = 820;
