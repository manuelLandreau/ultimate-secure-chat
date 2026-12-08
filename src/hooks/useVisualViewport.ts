import { RefObject, useEffect } from 'react';

// h-dvh is not enough: mobile browsers open the keyboard over the layout
// (iOS always, Android Chrome by default) and scroll the page to the input.
export function usePinToVisualViewport(ref: RefObject<HTMLElement | null>, onResize?: () => void): void {
  useEffect(() => {
    const vv = window.visualViewport;
    const el = ref.current;
    if (!vv || !el) return;
    const pin = () => {
      el.style.height = `${vv.height}px`;
      el.style.transform = `translateY(${vv.offsetTop}px)`;
    };
    const resize = () => {
      pin();
      onResize?.();
    };
    pin();
    vv.addEventListener('resize', resize);
    vv.addEventListener('scroll', pin);
    return () => {
      vv.removeEventListener('resize', resize);
      vv.removeEventListener('scroll', pin);
    };
  }, [ref, onResize]);
}
