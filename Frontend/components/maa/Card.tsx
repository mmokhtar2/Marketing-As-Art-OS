import * as React from 'react';
import Link from 'next/link';

/**
 * MaaCard — the universal `.maa-lift` card surface.
 *
 * Source spec (§02): padding 20–26px, radius 13–16px, translucent background,
 * hover lift of -3px with an accent border. The lift itself lives in
 * globals.css so it is disabled once, globally, under both the mobile
 * breakpoint and prefers-reduced-motion.
 *
 * `href` makes the whole card a real link rather than attaching onClick to a
 * <div> — several screens (opportunity rows, campaign rows) are entire
 * clickable cards in the design, and those need to be keyboard reachable.
 */
export interface MaaCardProps {
  children: React.ReactNode;
  /** Renders the card as a link to this route. */
  href?: string;
  /** Amber highlight for "recommended"/primary cards. */
  highlighted?: boolean;
  /** Dimmed treatment for rejected/completed items shown for transparency. */
  muted?: boolean;
  className?: string;
  as?: 'div' | 'article' | 'li' | 'section';
  /** ARIA role override — e.g. "alert" for an honest-failure card so a
   *  screen reader announces it (Part C4: errors must not rely on color alone). */
  role?: string;
  /** Forwarded verbatim — e.g. "assertive"/"polite" alongside role="alert". */
  'aria-live'?: 'off' | 'polite' | 'assertive';
}

export function MaaCard({
  children,
  href,
  highlighted = false,
  muted = false,
  className = '',
  as = 'div',
  role,
  'aria-live': ariaLive,
}: MaaCardProps) {
  const cls = [
    'maa-lift block rounded-maa-card border p-5 md:p-6',
    'bg-[rgba(255,255,255,0.02)] backdrop-blur-[2px]',
    highlighted ? 'border-maa-accent-strong' : 'border-maa',
    muted ? 'opacity-55' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  if (href) {
    return (
      <Link href={href} className={cls} role={role} aria-live={ariaLive}>
        {children}
      </Link>
    );
  }

  const Tag = as;
  return <Tag className={cls} role={role} aria-live={ariaLive}>{children}</Tag>;
}
