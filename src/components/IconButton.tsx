import type { ButtonHTMLAttributes } from 'react';
import { Icon, type AnyIcon } from './Icon';

/** A round button with only a drawing. The label is its name; `pressed` makes it a switch and fills the drawing. */
export function IconButton({
  icon,
  label,
  pressed,
  size = 22,
  className = '',
  ...rest
}: { icon: AnyIcon; label: string; pressed?: boolean; size?: number } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'aria-pressed' | 'children'>) {
  return (
    <button type="button" {...rest} className={`ib ${className}`} aria-label={label} aria-pressed={pressed}>
      <Icon of={icon} size={size} filled={pressed} />
    </button>
  );
}
