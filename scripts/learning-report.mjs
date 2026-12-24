// Which entries can be practised in which way, and why the others cannot. Usage: node scripts/learning-report.mjs [--out=reports/wave-5/07-learning]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { appContent, appModules, csv, root } from './lib/app-modules.mjs';

const out = join(root, process.argv.find((a) => a.startsWith('--out='))?.slice(6) ?? 'reports/wave-5/07-learning');
mkdirSync(out, { recursive: true });
const { load, close } = await appModules();
const c = await appContent(load);
const { knowledgeOf } = await load('/src/knowledge/registry.ts');
const { clipFor } = await load('/src/audio/clips.ts');
const { eligibilityTable } = await load('/src/learning/eligibility.ts');
const { REASONS, SKILL_OF, make, isQuestion } = await load('/src/learning/generators/index.ts');
const { keyOf } = await load('/src/learning/generators/question.ts');
const { SCHEDULE } = await load('/src/learning/scheduler.ts');
const { planQueue, isIntro, MODES } = await load('/src/learning/planner.ts');
const x = { k: knowledgeOf(c), canHear: (id) => !!clipFor(c.audio, id) };

const t0 = performance.now();
const table = eligibilityTable(x);
const kinds = { character: 'C', word: 'W', expression: 'E' };
const types = Object.entries(table).map(([type, t]) => ({
  type,
  skill: SKILL_OF[type],
  eligible: t.eligible.length,
  byKind: Object.fromEntries(Object.entries(kinds).map(([k, p]) => [k, t.eligible.filter((id) => id[0] === p).length])),
  notEligible: Object.fromEntries(Object.entries(t.reasons).sort((a, b) => b[1].length - a[1].length).map(([r, ids]) => [r, ids.length])),
}));
const perEntry = new Map([...c.entries.keys()].map((id) => [id, types.filter((t) => table[t.type].eligible.includes(id)).map((t) => t.type)]));
const none = [...perEntry].filter(([, l]) => !l.length).map(([id]) => id);
// How many different questions a type can ask: the song and the situations have one per verse or group.
const variants = {};
for (const t of ['song', 'signs']) variants[t] = new Set(table[t].eligible.flatMap((id) => Array.from({ length: 24 }, (_, s) => make(x, keyOf(t, id), s)).filter(isQuestion).map((q) => q.key))).size;
// Sizes a first-time reader can really get, mode by mode.
const none0 = { states: new Map(), seen: new Map(), favorites: ['W0053', 'W0106', 'E0087', 'C0041', 'W0305'] };
const about = { entry: 'W0106', radical: 'R085', city: 'W0001', scene: 'scene-hotel', article: 'court-ritual' };
const sessions = MODES.map((mode) => {
  const q = planQueue(x, { mode, size: 20, seed: 1, ...(about[mode] ? { id: about[mode] } : {}) }, none0, Date.now());
  return { mode, about: about[mode] ?? null, questions: q.filter((k) => !isIntro(k)).length, introductions: q.filter(isIntro).length };
});
const report = {
  generated: new Date().toISOString(),
  entries: c.entries.size,
  practicable: c.entries.size - none.length,
  types,
  distinctQuestions: variants,
  notPracticable: none.map((id) => ({ id, why: table.recognition.reasons ? Object.entries(table.recognition.reasons).find(([, ids]) => ids.includes(id))?.[0] : null })),
  firstSessionOf20: sessions,
  schedule: SCHEDULE,
  reasons: REASONS,
};
writeFileSync(join(out, 'eligibility.json'), JSON.stringify(report, null, 1));
writeFileSync(join(out, 'eligibility.csv'), csv(['id', 'zh', ...types.map((t) => t.type)], [...perEntry].map(([id, l]) => [id, c.entries.get(id).text['zh-CN'], ...types.map((t) => (l.includes(t.type) ? 'yes' : Object.entries(table[t.type].reasons).find(([, ids]) => ids.includes(id))?.[0] ?? ''))])));
await close();
console.log(`${report.practicable}/${report.entries} entries can be practised (${Math.round(performance.now() - t0)} ms)`);
for (const t of types) console.log(`${t.type.padEnd(16)} ${String(t.eligible).padStart(5)}  C ${t.byKind.character} W ${t.byKind.word} E ${t.byKind.expression}  ${Object.entries(t.notEligible).slice(0, 4).map((e) => e.join(' ')).join(', ')}`);
console.log(variants, JSON.stringify(sessions));
