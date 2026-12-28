import { createContext, useContext } from 'react';
import type { MapSearch } from '../core/maps';
import type { StayDraft } from '../core/trip';

/** Everything of the journey that opens over the page. None of it changes the address, so a hotel never ends up in one. */
export type Panel =
  /** Full screen, to hold up to somebody: a name and, for a confirmed hotel, its address. */
  | { kind: 'card'; zh: string; address?: string }
  | { kind: 'map'; search: MapSearch; hotel?: boolean; address?: string }
  /** Where she sleeps in this city, or around this day. */
  | { kind: 'hotel'; cityId: string; date: string | null }
  | { kind: 'stay'; draft: StayDraft }
  /** The point she marked to come back to. */
  | { kind: 'locate'; cityId: string; date: string | null }
  /** Which day a place goes to. */
  | { kind: 'day'; id: string };

export const PanelContext = createContext<(p: Panel) => void>(() => {});
export const usePanel = () => useContext(PanelContext);
