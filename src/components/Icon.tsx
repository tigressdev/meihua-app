import type { LucideIcon } from 'lucide-react';

/** The drawings of the mobile proposal, and seven more for the journey: 24-unit grid, one path each, coloured by the text around them. */
export const PATHS = {
  passport: 'M6 3h11q2 0 2 2v14q0 2-2 2H6q-2 0-2-2V5q0-2 2-2ZM4 18h15M7.5 10a4 4 0 1 0 8 0a4 4 0 1 0-8 0M8 10h7M11.5 6q-3 4 0 8q3-4 0-8',
  gate: 'M3 21V4q0-1 1-1h16q1 0 1 1v17M3 7h18M6 21v-8h3v8M15 21v-8h3v8M2 21h6m8 0h6M9 10h6m-2-2 2 2-2 2',
  customs: 'M3 15h18v3H3zM5 18v3m14-3v3M6 15v-2q0-3 4-3t4 3v2M7 6a3 3 0 0 0 6 0M6 5l4-3 4 3H6M17 12l1.5 1.5L22 10',
  case: 'M7 6h10q2 0 2 2v10q0 2-2 2H7q-2 0-2-2V8q0-2 2-2ZM9 6V2h6v4M9 10v6m6-6v6M8 20v2m8-2v2',
  book: 'M12 6Q7 3 2 5V20Q7 18 12 21Q17 18 22 20V5Q17 3 12 6V21',
  music: 'M9 17V5L20 3V15M9 17a3.5 3 0 1 1-7 0a3.5 3 0 1 1 7 0M20 15a3.5 3 0 1 1-7 0a3.5 3 0 1 1 7 0',
  map: 'M2 6L9 3L15 6L22 3V18L15 21L9 18L2 21ZM9 3V18M15 6V21',
  temple: 'M3 10Q8 9 12 4Q16 9 21 10L19 12H5ZM6 12v7m12-7v7M3 20h18M10 20v-5h4v5M12 2v2',
  search: 'M18 10.5a7.5 7.5 0 1 0-15 0a7.5 7.5 0 1 0 15 0M16 16l5 5',
  back: 'M19 12H4m6-6-6 6 6 6',
  next: 'M9 6l6 6-6 6',
  prev: 'M15 6l-6 6 6 6',
  close: 'M6 6l12 12M6 18L18 6',
  bookmark: 'M5 5q0-2 2-2h10q2 0 2 2v16l-7-4-7 4Z',
  speaker: 'M3 9h4l5-5v16l-5-5H3ZM16 9q3 3 0 6M19 5.5q6 6.5 0 13',
  expand: 'M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5',
  controls: 'M3 7h3m6 0h9M3 17h9m6 0h3M6 7a3 3 0 1 0 6 0a3 3 0 1 0-6 0M12 17a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  plane: 'M3 11l7-2V5q0-3 2-3t2 3v4l7 2v3l-7-1v5l3 2v1l-5-1-5 1v-1l3-2v-5l-7 1Z',
  pin: 'M12 22Q4 14 4 10a8 8 0 0 1 16 0q0 4-8 12ZM9 10a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  check: 'M4 12l5 5L20 6',
  pocket: 'M5 4h14l1 12q-8 10-16 0ZM5 8h14M10 12h4',
  pause: 'M9 5v14m6-14v14',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1',
  peaks: 'M2 19 9 5l4 8 3-5 6 11ZM7 9l2 2 2-2',
  chip: 'M6 6h12v12H6ZM10 10h4v4h-4ZM9 3v3m6-3v3M9 18v3m6-3v3M3 9h3m-3 6h3m12-6h3m-3 6h3',
  tea: 'M3 10h14v3q0 6-7 6t-7-6ZM17 11h2q5 2-3 5M8 7Q5 5 8 3M13 7q-3-2 0-4M3 21h15',
  leaf: 'M4 20 15 9M6 17Q0 7 20 4 21 22 6 17Z',
  camera: 'M3 7h5l2-3h4l2 3h5v13H3ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  locate: 'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM12 2v4m0 12v4M2 12h4m12 0h4M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  stay: 'M3 20V4m0 13h18v3m0-3v-4q0-3-3-3h-6v7M3 14h9M9 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
} as const;

export type IconName = keyof typeof PATHS;
/** One of ours, or a Lucide icon where the set has no drawing for the thing. */
export type AnyIcon = IconName | LucideIcon;

/** Always decorative: the button or link around it carries the name. */
export function Icon({ of, size = 22, filled = false, className }: { of: AnyIcon; size?: number; filled?: boolean; className?: string }) {
  const fill = filled ? 'currentColor' : 'none';
  if (typeof of !== 'string') {
    const Lucide = of;
    return <Lucide size={size} strokeWidth={1.65} fill={fill} className={className} aria-hidden="true" />;
  }
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth={1.65} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={PATHS[of]} />
    </svg>
  );
}
