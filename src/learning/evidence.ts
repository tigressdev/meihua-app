import type { EvidenceEvent, ExposureEvent } from './types';

/** Unique and sortable by time; no information about the reader. */
export function newEventId(now = Date.now()): string {
  const r = typeof crypto !== 'undefined' && 'getRandomValues' in crypto ? crypto.getRandomValues(new Uint32Array(2)) : [Math.random() * 2 ** 32, Math.random() * 2 ** 32];
  return `${now.toString(36)}-${[...r].map((x) => Math.floor(x).toString(36)).join('')}`;
}

/** Known without help: first try, no hint, answer not shown before. */
export const isIndependent = (e: Pick<EvidenceEvent, 'correct' | 'hintUsed' | 'revealed' | 'attempt'>) => e.correct && !e.hintUsed && !e.revealed && e.attempt === 1;

export function evidence(e: Omit<EvidenceEvent, 'kind' | 'eventId' | 'timestamp'> & { timestamp?: number }): EvidenceEvent {
  const timestamp = e.timestamp ?? Date.now();
  return { ...e, kind: 'evidence', timestamp, eventId: newEventId(timestamp) };
}

export function exposure(e: Omit<ExposureEvent, 'kind' | 'eventId' | 'timestamp'> & { timestamp?: number }): ExposureEvent {
  const timestamp = e.timestamp ?? Date.now();
  return { ...e, kind: 'exposure', timestamp, eventId: newEventId(timestamp) };
}
