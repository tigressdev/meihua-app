import { PATHS, type IconName } from '../../components/Icon';

/** guide.json is signed and never edited, and three of the names it gives to drawings are older than the set. */
const DRAWN: Record<string, IconName> = { temple: 'culture', gate: 'portal', peaks: 'nature' };

/** What the guide may ask for: the drawings of the app, and the older names that lead to one of them. */
export const GUIDE_DRAWINGS = [...Object.keys(PATHS), ...Object.keys(DRAWN).filter((name) => DRAWN[name]! in PATHS)];

export const moodIcon = (name: string | undefined): IconName => (name ? (DRAWN[name] ?? (name as IconName)) : 'pin');
