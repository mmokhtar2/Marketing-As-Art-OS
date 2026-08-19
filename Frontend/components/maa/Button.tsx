import * as React from 'react';
import Link from 'next/link';

/**
 * MaaButton — the `.maa-cta` (primary) and `.maa-ghost` (secondary) controls.
 *
 * The prototype rendered these as styled <div>s with no role, no keyboard
 * handling and no focus state (SCREEN_EXTRACTION.md §11). This renders a real
 * <button>, or a real Next.js <Link> when `href` is supplied — so a control
 * that navigates is an anchor (middle-clickable, focusable, announced as a
 * link) and a control that acts is a button. Do not carry the <div> pattern
 * forward.
 *
 * The 44px minimum touch target under the mobile breakpoint is enforced in
 * globals.css rather than here, so it applies to every consumer.
 */
type Variant = 'cta' | 'ghost';
type Size = 'sm' | 'md';

const SIZES: Record<Size, string> = {
  sm: 'px-3.5 py-2 text-[11px]',
  md: 'px-5 py-3 text-xs',
};

function classesFor(variant: Variant, size: Size, className: string) {
  return [
    variant === 'cta' ? 'maa-cta' : 'maa-ghost',
    SIZES[size],
    'inline-flex items-center justify-center gap-2',
    'font-mono uppercase tracking-[0.14em] font-medium',
    'cursor-pointer select-none',
    className,
  ]
    .filter(Boolean)
    .join(' ');
}

type BaseProps = {
  variant?: Variant;
  size?: Size;
  className?: string;
  children: React.ReactNode;
};

export type MaaButtonProps = BaseProps &
  Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'children'> & {
    href?: never;
  };

export type MaaLinkButtonProps = BaseProps &
  Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'className' | 'children' | 'href'> & {
    /** When present the control renders as a real link, not a button. */
    href: string;
  };

export function MaaButton(props: MaaButtonProps | MaaLinkButtonProps) {
  const { variant = 'cta', size = 'md', className = '', children } = props;
  const cls = classesFor(variant, size, className);

  if ('href' in props && props.href) {
    const { href, variant: _v, size: _s, className: _c, children: _ch, ...rest } = props;
    return (
      <Link href={href} className={cls} {...rest}>
        {children}
      </Link>
    );
  }

  const {
    variant: _v,
    size: _s,
    className: _c,
    children: _ch,
    type,
    ...rest
  } = props as MaaButtonProps;
  return (
    <button type={type ?? 'button'} className={cls} {...rest}>
      {children}
    </button>
  );
}
