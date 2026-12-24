// What the knowledge layer holds, the required routes walked step by step, and what the content does not say.
// Usage: node scripts/graph-report.mjs [--out=reports/wave-5/06-knowledge]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { appContent, appModules, csv, root } from './lib/app-modules.mjs';

const out = join(root, process.argv.find((a) => a.startsWith('--out='))?.slice(6) ?? 'reports/wave-5/06-knowledge');
mkdirSync(out, { recursive: true });
const { load, close } = await appModules();
const c = await appContent(load);
const { knowledgeOf } = await load('/src/knowledge/registry.ts');
const { graphStats, validateGraph } = await load('/src/knowledge/validation.ts');
const { neighbours } = await load('/src/knowledge/traversal.ts');
const { RULES } = await load('/src/knowledge/provenance.ts');
const { FUTURE_RELATION_TYPES } = await load('/src/knowledge/types.ts');
const k = knowledgeOf(c);
const lesson = new Map(c.characters.map((e) => [e.text['zh-CN'], e.id]));
const idOf = (zh) => lesson.get(zh) ?? c.byGlyph.get(zh)?.id;

const t0 = performance.now();
const stats = graphStats(k);
const issues = validateGraph(k);
const count = (level) => issues.filter((i) => i.level === level).length;
writeFileSync(join(out, 'stats.json'), JSON.stringify({ generated: new Date().toISOString(), ...stats, rules: RULES, issues: { errors: count('error'), warnings: count('warning'), info: count('info') } }, null, 1));
writeFileSync(join(out, 'issues.csv'), csv(['level', 'code', 'where', 'detail'], issues.map((i) => [i.level, i.code, i.where, i.detail])));

// ---- the routes the brief asks for
const step = (a, b) => {
  const s = neighbours(k, a).find((x) => x.to === b);
  return s ? { from: k.getNode(a)?.zh, to: k.getNode(b)?.zh, relation: s.edge.type, forward: s.forward, origin: s.edge.origin, status: s.edge.status, rule: s.edge.ruleId ?? null, where: s.edge.sourceReference } : null;
};
const walk = (ids) => ids.slice(1).map((to, i) => step(ids[i], to) ?? { from: k.getNode(ids[i])?.zh ?? ids[i], to: k.getNode(to)?.zh ?? to, relation: null, gap: 'the approved content has no relation between these two' });
const cases = {
  A: { asked: '北 → 北风 → 北京 → 南京 → 南', steps: walk(['北', '北风', '北京', '南京', '南'].map(idOf)) },
  B: { asked: '梅 → 梅花 → ocorrência musical', steps: walk([idOf('梅'), idOf('梅花'), 'line:v05']), song: k.getSongOccurrences(idOf('梅')).map((s) => ({ verse: s.verse.id, line: s.verse.zh, words: s.tokens, via: s.via?.text['zh-CN'] ?? null, sung: s.verse.occurrences })) },
  C: { asked: '故宫 → 北京 → 入口 → 出口', steps: [...walk([idOf('故宫'), idOf('北京')]), ...walk([idOf('北京'), idOf('入口')]), ...walk([idOf('入口'), idOf('出口')])], alsoDirect: walk([idOf('故宫'), idOf('入口')]) },
  D: { asked: '河 e 海 → radical de água cadastrado', steps: [...walk([idOf('河'), 'R085']), ...walk([idOf('海'), 'R085'])] },
  E: { asked: '爱 ↔ 愛', steps: [...walk([idOf('爱'), 'variant:愛']), ...walk(['variant:愛', idOf('爱')])] },
};
const cToEntrance = k.findContextPath(idOf('北京'), idOf('入口'));
if (cToEntrance) cases.C.pathFromBeijingToEntrance = cToEntrance.map((s) => ({ from: k.getNode(s.from)?.zh, to: k.getNode(s.to)?.zh, relation: s.edge.type, where: s.edge.sourceReference }));
writeFileSync(join(out, 'cases.json'), JSON.stringify(cases, null, 1));

// ---- waiting for Helen: probable relations the app does not use
const pending = [];
// The traditional characters of the song next to the simplified ones of the dictionary word they stand for.
const known = new Set(c.variants.map((v) => v.simple + v.traditional));
const pairs = new Map();
for (const v of c.songVerses)
  for (const t of v.tokens) {
    const simple = t.entry ? [...c.entries.get(t.entry).text['zh-CN']] : [];
    const old = [...t.zh];
    if (simple.length === old.length) old.forEach((g, i) => g !== simple[i] && !known.has(simple[i] + g) && !pairs.has(simple[i] + g) && pairs.set(simple[i] + g, [simple[i], g, t]));
  }
for (const [a, b, t] of pairs.values()) pending.push(['traditionalOf', `variant:${b}`, lesson.get(a) ?? `glyph:${a}`, `${b} → ${a}`, `song token ${t.id} (${t.zh}) is entry ${t.entry}, position by position`, 'variants.json']);
// Words that the browser's own splitter finds whole inside a phrase. Good evidence, but not a decision.
const splitter = new Intl.Segmenter('zh', { granularity: 'word' });
const words = new Map(c.words.map((w) => [w.text['zh-CN'], w.id]));
const told = new Set([...k.all()].filter((e) => e.type === 'relatedExpression').map((e) => `${e.source}|${e.target}`));
for (const e of c.expressions) {
  if (!k.getNode(e.id)) continue;
  for (const s of new Set([...splitter.segment(e.text['zh-CN'])].map((x) => x.segment))) {
    const w = words.get(s);
    if (w && [...s].length > 1 && !told.has(`${w}|${e.id}`)) pending.push(['relatedExpression', w, e.id, `${s} → ${e.text['zh-CN']}`, 'Intl.Segmenter returns the word as one segment of the phrase', 'relations overlay']);
  }
}
writeFileSync(join(out, 'pending-relations.csv'), csv(['type', 'source', 'target', 'reading', 'evidence', 'would_go_to', 'status', 'decision'], pending.map((p) => [...p, 'pending', ''])));

// ---- what the content simply does not say
const gaps = [
  ...FUTURE_RELATION_TYPES.map((t) => [t, '', 'no approved relation of this type exists in the content', 'schema ready, not shown']),
  ...c.songVerses.flatMap((v) => v.tokens.filter((t) => !t.entry).map((t) => ['songToken', t.id, `${t.zh} (${v.id}) has no dictionary entry`, 'the word is not offered as an exercise or link'])),
  ...Object.keys(c.graph.components).filter((p) => !k.getRelations(`component:${p}`, 'formOf').length).map((p) => ['component', p, `${p} is a visible part with no registered radical`, 'shown as a part, never as a radical']),
  ...c.characters.filter((e) => !Object.values(c.graph.components).some((l) => l.includes(e.text['zh-CN']))).length ? [['component', '', `${c.characters.filter((e) => !Object.values(c.graph.components).some((l) => l.includes(e.text['zh-CN']))).length} of ${c.characters.length} lesson characters have no registered visible part`, 'only their index radical is shown']] : [],
];
writeFileSync(join(out, 'gaps.csv'), csv(['kind', 'id', 'gap', 'what the app does'], gaps));
await close();
console.log(`${stats.nodes} nodes, ${stats.edges} relations (${Object.entries(stats.byStatus).map((x) => x.join(' ')).join(', ')}); ${count('error')} errors, ${count('warning')} warnings; ${pending.length} pending; ${gaps.length} gaps. ${Math.round(performance.now() - t0)} ms`);
for (const [n, x] of Object.entries(cases)) console.log(n, x.asked, x.steps.map((s) => s.relation ?? 'GAP').join(' / '));
if (count('error')) process.exitCode = 1;
