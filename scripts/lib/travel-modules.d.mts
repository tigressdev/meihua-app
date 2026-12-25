import type { PlannedClip } from './voice.mjs';
import type { Entry, SceneSign, Situation } from '../../src/content/schemas';
type Module = Omit<Situation, 'links'>;
export interface Complement { packId: string; modules: Module[]; links: { term: string; example: string; module: string; role: 'traveller' | 'reply' }[]; signs: { sceneId: string; signId: string; priorityIds: string[]; literalIds: string[]; fallback: string }[]; audioPlan: Record<string, PlannedClip> }
export function readComplements(dir: string): Complement[];
export function problemsOf(x: Complement, known: { entries: Map<string, Entry>; sceneIds: Set<string>; cityIds: Set<string>; shown: Set<string>; scenes: Map<string, { signs: string[]; phrases: string[] }>; pack?: { words?: { id: string }[]; expressions?: { id: string }[] } }): string[];
export function signsOf(list: Complement[]): SceneSign[];
export function situationsOf(list: Complement[]): Situation[];
