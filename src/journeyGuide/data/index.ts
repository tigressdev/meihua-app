import { GuideIndex, type Guide } from '../core/guide';
import raw from './guide.json';

/**
 * The one copy of the guide in memory. Only pages of the journey import this, so its text stays out of the first
 * download. The file is checked by the tests and by scripts/check-guide.mjs before each build, not here.
 */
export const guide = new GuideIndex(raw as unknown as Guide);
