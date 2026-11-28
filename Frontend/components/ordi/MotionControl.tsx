'use client';
// The Motion switch for the animated background, on the demo pages. The animation has a switch of its own but hides it
// when it is mounted in a frame, as app/layout.tsx mounts it, so the pages drive it through window.MAAcinema.
// Leaving the demo lets the animation run again.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { initialMotion, motionLabel, pressed, type Cinema, type Motion } from '@/lib/ordi-demo/motion';

const LAYER = 'iframe[src="/maa-cinema.html"]';
const REDUCED = '(prefers-reduced-motion: reduce)';

type CinemaWindow = Window & { MAAcinema?: Cinema };

export default function MotionControl() {
  const [motion, setMotion] = useState<Motion | null>(null);
  const layer = useRef<HTMLIFrameElement | null>(null);
  const state = useRef<Motion | null>(null);
  /** The visitor has pressed the switch, so the system setting no longer decides. */
  const chosen = useRef(false);

  const cinema = useCallback(() => (layer.current?.contentWindow as CinemaWindow | null)?.MAAcinema, []);

  /** Pauses after the animation has drawn, so that what is held is a sky and not an empty frame. */
  const hold = useCallback(() => {
    const frame = layer.current?.contentWindow;
    frame?.requestAnimationFrame(() => frame.requestAnimationFrame(() => {
      if (state.current?.held) cinema()?.pause();
    }));
  }, [cinema]);

  const show = useCallback((next: Motion) => {
    state.current = next;
    setMotion(next);
  }, []);

  useEffect(() => {
    const reduced = window.matchMedia(REDUCED);
    let timer: number | undefined;
    let tries = 0;
    const start = () => {
      layer.current = document.querySelector<HTMLIFrameElement>(LAYER);
      const found = cinema();
      if (!found) {
        // The frame may still be loading. Without the animation there is no switch to show.
        if ((tries += 1) < 50) timer = window.setTimeout(start, 200);
        return;
      }
      const next = initialMotion(found.getMotion(), reduced.matches);
      show(next);
      if (next.held) hold();
    };
    const preference = () => {
      const found = cinema();
      if (!found || chosen.current) return;
      const next = initialMotion(found.getMotion(), reduced.matches);
      show(next);
      if (next.held) hold();
      else found.resume();
    };
    // A resize clears the picture: draw it again, then hold it again.
    let redraw: number | undefined;
    const resized = () => {
      if (!state.current?.held) return;
      cinema()?.resume();
      window.clearTimeout(redraw);
      redraw = window.setTimeout(hold, 400);
    };
    start();
    reduced.addEventListener('change', preference);
    window.addEventListener('resize', resized);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(redraw);
      reduced.removeEventListener('change', preference);
      window.removeEventListener('resize', resized);
      if (state.current?.held) cinema()?.resume();
      state.current = null;
    };
  }, [cinema, hold, show]);

  if (!motion) return null;
  return (
    <button type="button" data-motion={motion.held ? 'held' : motion.mode} className="ordi-motion"
      onClick={() => {
        const found = cinema();
        if (!found) return;
        chosen.current = true;
        const next = pressed(motion);
        found.setMotion(next.mode);
        found.resume();
        show(next);
      }}>
      <span aria-hidden="true">✦ </span>{motionLabel(motion)}
    </button>
  );
}
