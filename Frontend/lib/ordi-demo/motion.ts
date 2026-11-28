// The motion switch of the site's animated background, as the demo pages drive it.
//
// public/maa-cinema.html keeps the visitor's choice itself (full, calm or off) and, by its own design, does not follow
// the operating system's reduced-motion setting. The demo pages do: when the system asks for less motion they hold
// the picture still with the animation's own pause(), which changes no stored choice. Pressing the switch overrides
// that for the visit. Nothing here reads or writes storage.

export type Mode = 'full' | 'calm' | 'off';

/** The part of window.MAAcinema used here. */
export interface Cinema {
  getMotion(): Mode;
  setMotion(mode: Mode): void;
  pause(): void;
  resume(): void;
}

export const NEXT: Record<Mode, Mode> = { full: 'calm', calm: 'off', off: 'full' };

export interface Motion {
  /** The animation's own setting. */
  mode: Mode;
  /** Held still because the system asks for less motion. */
  held: boolean;
}

/** Off draws one still sky by itself; any other mode has to be held. */
export const initialMotion = (mode: Mode, reduced: boolean): Motion => ({ mode, held: reduced && mode !== 'off' });

/** A press. Held motion starts again in full; otherwise full, calm and off follow each other. */
export const pressed = (motion: Motion): Motion =>
  ({ mode: motion.held ? 'full' : NEXT[motion.mode], held: false });

export function motionLabel(motion: Motion): string {
  if (motion.held) return 'Motion: Paused (reduced motion)';
  return `Motion: ${motion.mode[0].toUpperCase()}${motion.mode.slice(1)}`;
}
