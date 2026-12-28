import type { LucideIcon } from 'lucide-react';

/** Meihua's own set of 24: a 24-unit grid, one path each. Drawn from art/icons, and icons.test.ts keeps the two the same. */
export const INK = {
  book: 'M2 5Q7 3 12 6Q17 3 22 5V19Q17 17 12 20Q7 17 2 19ZM12 6V20M10 10H14M10 14H14',
  music: 'M9 17V6L21 3V14M9 8L21 5M9 17a3.5 3 -25 1 1-7 2a3.5 3 -25 1 1 7 -2M21 14a3.5 3 -25 1 1-7 2a3.5 3 -25 1 1 7 -2',
  map: 'M2 6L8 3L15 6L22 3V18L15 21L8 18L2 21ZM8 3V18M15 14V21M18 8C18 10 15 13 15 13S12 10 12 8A3 3 0 0 1 18 8ZM15 8h.1',
  culture: 'M2 6Q6 8 12 2Q18 8 22 6Q21 10 18 10H6Q3 10 2 6ZM6 10V19M18 10V19M5 15H19M4 19H20L21 22H3Z',
  passport: 'M6 5L17 2V5M5 5H18Q20 5 20 7V20Q20 22 18 22H6Q4 22 4 20V7Q4 5 6 5ZM9 18H15M12 10C10 7 8 11 10 12C8 14 11 16 12 14C14 16 16 14 14 12C16 11 14 7 12 10Z',
  saved: 'M5 4Q5 3 7 3H17Q19 3 19 5V22L12 16L5 22ZM6 6H18',
  folders: 'M3 5H10L13 8H20Q22 8 22 10V19Q22 21 20 21H4Q2 21 2 19V7Q2 5 3 5ZM2 11H22',
  food: 'M2 12H22Q20 20 12 20Q4 20 2 12ZM9 22H15M12 12L20 3M16 12L23 5M6 9Q4 7 6 5M10 8Q8 6 10 3',
  nationality: 'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12ZM12 3C6 7 6 17 12 21C18 17 18 7 12 3ZM4 9H20M4 15H20',
  airport: 'M3 8L6 7L12 9L18 3Q23 1 21 6L15 12L17 19L15 21L10 15L6 19L3 18L7 13Z',
  rail: 'M2 17Q3 12 10 6Q12 4 16 5L22 7M2 17H22M3 14H9L14 8H9M16 10H17M20 11H21M4 21L20 20',
  hotel: 'M2 19V10M22 19V10M2 13H22V17H2ZM4 13V6H20V13M7 13V10H17V13',
  shops: 'M5 7H19L21 21H3ZM9 8V5A3 3 0 0 1 15 5V8M10 14L12 12L14 14L12 16Z',
  tea: 'M6 10Q1 5 2 14Q4 18 7 16M6 10H18L22 8L19 15Q18 20 12 20Q6 20 6 10ZM8 7H16M12 4V7',
  nature: 'M2 17L9 5L16 16M13 11L17 6L22 15M3 20Q18 18 21 21M7 9L9 11L11 9',
  plum: 'M12 6C9 -2 2 5 6 9C-2 9 1 18 7 15C4 22 13 24 12 17C15 24 23 19 17 15C24 17 25 8 18 9C22 3 14 0 12 6ZM14 12A2 2 0 1 1 10 12A2 2 0 1 1 14 12Z',
  social: 'M4 15L3 19L9 16C21 17 21 3 10 3C2 3 0 11 4 15ZM10 18Q13 21 17 19L22 21L21 17Q24 11 19 9M7 10H7.1M10 10H10.1M13 10H13.1',
  health: 'M4 7H20Q22 7 22 9V19Q22 21 20 21H4Q2 21 2 19V9Q2 7 4 7ZM9 7V4H15V7M9 14H15M12 11V17',
  calendar: 'M4 5H20Q22 5 22 7V19Q22 21 20 21H4Q2 21 2 19V7Q2 5 4 5ZM7 3V7M17 3V7M2 10H22M7 15H8M12 15H13M17 15H18',
  locate: 'M20 12A8 8 0 1 1 4 12A8 8 0 1 1 20 12ZM12 1V6M12 18V23M1 12H6M18 12H23M14 12A2 2 0 1 1 10 12A2 2 0 1 1 14 12Z',
  pin: 'M12 21S5 13 5 9A7 7 0 0 1 19 9Q19 13 12 21ZM15 9A3 3 0 1 1 9 9A3 3 0 1 1 15 9Z',
  audio: 'M2 9H6L12 4V20L6 15H2ZM16 8Q20 12 16 16M19 5Q25 12 19 19',
  expand: 'M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15',
  portal: 'M2 7Q5 9 9 5H15Q19 9 22 7L20 10H4ZM5 10V21M19 10V21M3 21H7M17 21H21M5 14H19M8 5L9 3H15L16 5',
} as const;

/** The same line, for what the set does not draw. */
const MORE = {
  gate: 'M3 21V4q0-1 1-1h16q1 0 1 1v17M3 7h18M6 21v-8h3v8M15 21v-8h3v8M2 21h6m8 0h6M9 10h6m-2-2 2 2-2 2',
  customs: 'M3 15h18v3H3zM5 18v3m14-3v3M6 15v-2q0-3 4-3t4 3v2M7 6a3 3 0 0 0 6 0M6 5l4-3 4 3H6M17 12l1.5 1.5L22 10',
  case: 'M7 6h10q2 0 2 2v10q0 2-2 2H7q-2 0-2-2V8q0-2 2-2ZM9 6V2h6v4M9 10v6m6-6v6M8 20v2m8-2v2',
  search: 'M18 10.5a7.5 7.5 0 1 0-15 0a7.5 7.5 0 1 0 15 0M16 16l5 5',
  back: 'M19 12H4m6-6-6 6 6 6',
  next: 'M9 6l6 6-6 6',
  prev: 'M15 6l-6 6 6 6',
  close: 'M6 6l12 12M6 18L18 6',
  controls: 'M3 7h3m6 0h9M3 17h9m6 0h3M6 7a3 3 0 1 0 6 0a3 3 0 1 0-6 0M12 17a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  check: 'M4 12l5 5L20 6',
  pocket: 'M5 4h14l1 12q-8 10-16 0ZM5 8h14M10 12h4',
  pause: 'M9 5v14m6-14v14',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1',
  chip: 'M6 6h12v12H6ZM10 10h4v4h-4ZM9 3v3m6-3v3M9 18v3m6-3v3M3 9h3m-3 6h3m12-6h3m-3 6h3',
  leaf: 'M4 20 15 9M6 17Q0 7 20 4 21 22 6 17Z',
  camera: 'M3 7h5l2-3h4l2 3h5v13H3ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
} as const;

export const PATHS = { ...INK, ...MORE } as const;

export type IconName = keyof typeof PATHS;
/** One of ours, or a Lucide icon where neither table has a drawing for the thing. */
export type AnyIcon = IconName | LucideIcon;

/** Always decorative: the button or link around it carries the name. The colour is the one of the text around it. */
export function Icon({ of, size = 22, filled = false, className }: { of: AnyIcon; size?: number; filled?: boolean; className?: string }) {
  const fill = filled ? 'currentColor' : 'none';
  if (typeof of !== 'string') {
    const Lucide = of;
    return <Lucide size={size} strokeWidth={1.75} fill={fill} className={className} aria-hidden="true" />;
  }
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={PATHS[of]} />
    </svg>
  );
}
