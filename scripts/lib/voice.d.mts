export interface VoiceItem { id: string; text: string; voice: string; rate: string; refs: string[]; sections: string[]; batch: string; status: string; file: string; provider: string; sha256: string; bytes: number }
type Entries = Map<string, { text: { 'zh-CN': string } }>;
type Bytes = (file: string) => Buffer | null;
export const PROVIDERS: string[];
export const VOICE_FILE: RegExp;
export function sha256(bytes: Uint8Array): string;
export function planVoice(items: Record<string, object>, x: { entries: Entries; manifest: Record<string, VoiceItem>; source: Bytes; target: Bytes }): { add: VoiceItem[]; equal: string[]; bad: { id: string; refs: string[]; why: string }[] };
export function withVoice(manifest: { meta: object; items: Record<string, VoiceItem> }, add: VoiceItem[]): { meta: { count: number; withAudio: number; others: Record<string, number> }; items: Record<string, VoiceItem> };
export interface PlannedClip { source: string; voice: string; rate: string; refs: string[]; path: string; check: string; status: string }
export function planProblems(plan: Record<string, PlannedClip>, known: { audio: Record<string, { voice: string; refs: string[] }>; entries: Entries }): string[];
export function clipProblem(item: VoiceItem, job: PlannedClip, bytes: Buffer | null): string | null;
interface GuideNames { cities: { places: { id: string; name: Record<string, string> }[] }[] }
export function placesPlan(guide: GuideNames, words: { text: Record<string, string> }[], voice?: string, rate?: string): Record<string, { source: string; voice: string; rate: string; refs: string[]; path: string; check: string; status: string }>;
export function placeEntries(guide: GuideNames): [string, { text: Record<string, string> }][];
