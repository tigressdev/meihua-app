// The queue of linguistic decisions only Helen can take: wording, readings and links the content does not have.
// Everything is read from the content itself; no linguistic field is ever filled in here.
// Usage: node scripts/editorial-backlog.mjs [--out=reports/editorial]     (run "npm run content" first)
// Writes linguistic-backlog.csv. A row that already had another status (approved, rejected, note) keeps it.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { appContent, appModules, csv, root } from './lib/app-modules.mjs';

const out = join(root, process.argv.find((a) => a.startsWith('--out='))?.slice(6) ?? 'reports/editorial');
mkdirSync(out, { recursive: true });
const HEAD = ['id', 'domain', 'source_id', 'source_text', 'required_language', 'required_field', 'reason', 'suggested_context', 'priority', 'status'];
const rows = [];
const add = (id, domain, source, text, language, field, reason, context, priority) => rows.push([id, domain, source, text, language, field, reason, context, priority, 'pending']);

const { load, close } = await appModules();
const c = await appContent(load);
const { knowledgeOf } = await load('/src/knowledge/registry.ts');
const { FUTURE_RELATION_TYPES } = await load('/src/knowledge/types.ts');
const { NEW_STRINGS } = await load('/src/i18n/newStrings.ts');
const { JOURNEY_STRINGS } = await load('/src/journeyGuide/strings.ts');
const k = knowledgeOf(c);
const zh = (e) => e.text['zh-CN'];
const lesson = new Map(c.characters.map((e) => [zh(e), e.id]));

// ---- readings that hold back a recording. P1: phrases she would say on the trip; P2: dictionary entries.
const manifest = Object.values(JSON.parse(readFileSync(join(root, 'src/data/audio-manifest.json'), 'utf8')).items);
const WHY = {
  E0148: 'O tom de 肚 no acervo difere do dicionário de referência',
  E0064: 'O dicionário de referência lê 长 de outro modo neste contexto',
  E0217: 'O dicionário de referência lê 长 de outro modo neste contexto',
  E0170: 'O dicionário de referência lê 谁 de outro modo neste contexto',
};
const useful = manifest.filter((x) => x.status !== 'generated' && x.refs.some((r) => /^[CWE]\d{4}$/.test(r)));
for (const x of useful) {
  const ref = x.refs.find((r) => /^[CWE]\d{4}$/.test(r));
  const phrase = ref.startsWith('E');
  add(`reading:${ref}`, 'audio', ref, x.text, 'zh-CN', 'confirmação da leitura aprovada', `${WHY[ref] ?? 'A leitura no acervo e a do dicionário de referência não coincidem'}. O áudio espera essa confirmação`, `Anotar a decisão em audio/tts-decisions.csv (unidade ${x.id}); nenhum áudio é gerado antes disso`, phrase ? 'P1' : 'P2');
}

// ---- song words without an entry: they cannot be opened, saved or practised.
for (const v of c.songVerses)
  for (const t of v.tokens.filter((t) => !t.entry)) add(`song-token:${t.id}`, 'music', t.id, t.zh, 'pt-BR + en', 'verbete: tradução, guia pt-BR e guia en', 'Palavra da música sem verbete no dicionário: não abre ficha e não entra na prática', `Verso ${v.id}: ${v.zh}`, 'P2');

// ---- traditional forms sung in the song whose pair is not registered yet.
const known = new Set(c.variants.map((v) => v.simple + v.traditional));
const seen = new Set();
for (const v of c.songVerses)
  for (const t of v.tokens) {
    const simple = t.entry ? [...zh(c.entries.get(t.entry))] : [];
    const old = [...t.zh];
    if (simple.length !== old.length) continue;
    old.forEach((g, i) => {
      const pair = simple[i] + g;
      if (g === simple[i] || known.has(pair) || seen.has(pair)) return;
      seen.add(pair);
      add(`variant:${g}`, 'knowledge', lesson.get(simple[i]) ?? simple[i], `${simple[i]} ↔ ${g}`, 'zh-CN', 'par simplificado e tradicional (extension/data/variants.json)', 'A letra usa a forma tradicional e o dicionário a simplificada; o par ainda não foi aprovado', `Verso ${v.id}, palavra ${t.zh}, verbete ${t.entry}`, 'P3');
    });
  }

// ---- relations the graph can hold but the content does not state.
const TYPE_PT = { semanticContrast: 'contraste de sentido entre duas palavras', relatedLandmark: 'relação entre dois pontos turísticos', historicalAssociation: 'associação histórica com fonte' };
for (const type of FUTURE_RELATION_TYPES) add(`relation:${type}`, 'knowledge', type, '', 'pt-BR + en', TYPE_PT[type] ?? type, 'O esquema aceita este tipo de relação, mas nenhum texto aprovado a afirma', 'Pode vir em um pacote editorial (docs/EDITORIAL_IMPORT.md)', 'P3');
const entrance = [...c.entries.values()].find((e) => zh(e) === '入口');
const beijing = [...c.entries.values()].find((e) => zh(e) === '北京');
const route = entrance && beijing && k.findContextPath(beijing.id, entrance.id);
if (entrance && beijing && !k.getRelations(beijing.id).some((r) => r.target === entrance.id || r.source === entrance.id)) add('relation:beijing-entrance', 'knowledge', `${beijing.id} → ${entrance.id}`, '北京 → 入口', 'pt-BR + en', 'relação aprovada entre a cidade e a placa', 'Um dos percursos pedidos (故宫 → 北京 → 入口 → 出口) não tem ligação direta aprovada neste passo', route ? `Hoje o caminho aprovado é ${[beijing.id, ...route.map((s) => s.to)].map((id) => k.getNode(id)?.zh ?? id).join(' → ')}; decidir se existe também uma ligação direta` : 'Decidir se existe uma ligação direta', 'P3');
for (const part of Object.keys(c.graph.components).filter((p) => !k.getRelations(`component:${p}`, 'formOf').length)) add(`component:${part}`, 'knowledge', part, part, 'pt-BR + en', 'natureza do componente', 'Parte visível cadastrada que não corresponde a nenhum dos 214 radicais', 'O app mostra a parte, sem chamá-la de radical', 'P3');
const noParts = c.characters.filter((e) => !Object.values(c.graph.components).some((l) => l.includes(zh(e))));
if (noParts.length) add('component:not-registered', 'knowledge', `${noParts.length} caracteres`, noParts.map(zh).join(''), 'zh-CN', 'partes visíveis de cada caractere (kit/data/graph.json, components)', `${noParts.length} de ${c.characters.length} caracteres não têm partes cadastradas; o app mostra apenas o radical do índice`, 'Não deduzir pela aparência: usar a mesma fonte das 12 partes já cadastradas', 'P3');

// ---- draft layers of the song, exactly as the mapping file declares them.
const mapping = JSON.parse(readFileSync(join(root, 'public/media/song/mapping.json'), 'utf8'));
if (/draft/.test(mapping.quality?.status ?? '')) add('song:mapping-status', 'music', 'public/media/song/mapping.json', 'Camadas em português e russo', 'pt-BR + ru', 'aprovação das traduções interpretativas', 'O próprio arquivo de mapeamento diz que essas traduções são interpretativas e não foram aprovadas como texto', 'A página da música continua como você a aprovou; falta apenas a revisão linguística das linhas em português e russo', 'P3');

// ---- the journey guide exists in Portuguese only; its Chinese names and searches are complete.
const guide = JSON.parse(readFileSync(join(root, 'src/journeyGuide/data/guide.json'), 'utf8'));
for (const g of guide.cities) {
  add(`guide:${g.cityId}`, 'journey', g.cityId, g.theme, 'en + zh-CN', 'theme', 'Frase de abertura da cidade só em português', `Capa de ${g.city} na Jornada; nos outros idiomas ela não aparece`, 'P3');
  for (const p of g.places) add(`guide:${p.id}`, 'journey', p.id, `${p.name['zh-CN']} · ${p.name['pt-BR']}`, 'en + zh-CN', 'name.en, visitNotePt, planningTipPt, contextPt, durationLabelPt', 'Ficha do guia só em português', `${g.city}. Nos outros idiomas a ficha avisa que os detalhes estão em português`, 'P3');
}

// ---- interface strings without Chinese. The Chinese interface shows the reader's help language meanwhile.
const source = ['src/i18n/newStrings.ts', 'src/journeyGuide/strings.ts'].map((f) => readFileSync(join(root, f), 'utf8')).join('\n');
const PLACE = { 'loading and connection': 'avisos de carregamento', articles: 'artigos de cultura', pictures: 'fotografias e créditos', 'menu and connection': 'menu e estado da conexão', downloads: 'tela Disponível offline', connections: 'conexões e glossário', practice: 'prática', pocket: 'Meu bolso de viagem e cartões', 'settings and backup': 'preferências e backup', 'guide: the city': 'Jornada, página da cidade', 'guide: a place': 'Jornada, ficha do lugar', 'guide: out to a map': 'Jornada, mapas externos', 'trip: today and the days': 'Jornada, dias da viagem', 'stay: hotels': 'Jornada, hospedagens', 'return: coming back to a point': 'Jornada, ponto de retorno', 'plan: calendar page': 'Minha viagem', 'prepare: before leaving': 'Preparar para a China' };
let place = '';
const placeOf = new Map();
for (const line of source.split('\n')) {
  const group = /\/\* -+ (.+?) -+ \*\//.exec(line);
  if (group) place = PLACE[group[1]] ?? group[1];
  const key = /^ {2}(\w+): \{/.exec(line);
  if (key) placeOf.set(key[1], place);
}
const travel = new Set(['Meu bolso de viagem e cartões', 'prática', 'conexões e glossário', 'Jornada, página da cidade', 'Jornada, ficha do lugar', 'Jornada, dias da viagem', 'Jornada, hospedagens', 'Jornada, ponto de retorno', 'Jornada, mapas externos']);
for (const [key, s] of Object.entries({ ...NEW_STRINGS, ...JOURNEY_STRINGS })) {
  if (s['zh-CN'] || c.chinese[key]) continue;
  const where = placeOf.get(key) ?? 'interface';
  add(`ui:${key}`, 'interface', key, s['pt-BR'], 'zh-CN', `ui.${key}`, 'Texto novo da interface sem redação aprovada em chinês', `${where}. Em inglês: ${s.en}`, travel.has(where) ? 'P3' : 'P4');
}
await close();

// ---- decisions already written in the previous file are kept.
const target = join(out, 'linguistic-backlog.csv');
if (existsSync(target)) {
  const parse = (text) => {
    const cells = [[]];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') quoted = false;
        else cell += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ',') { cells.at(-1).push(cell); cell = ''; }
      else if (ch === '\n') { cells.at(-1).push(cell); cell = ''; cells.push([]); }
      else if (ch !== '\r') cell += ch;
    }
    return cells;
  };
  const [head, ...old] = parse(readFileSync(target, 'utf8').replace(/^\uFEFF/, ''));
  const status = head.indexOf('status');
  const before = new Map(old.filter((r) => r.length > status).map((r) => [r[0], r[status]]));
  for (const r of rows) if (before.has(r[0]) && before.get(r[0]) !== 'pending') r[9] = before.get(r[0]);
}
const duplicated = rows.map((r) => r[0]).filter((id, i, all) => all.indexOf(id) !== i);
if (duplicated.length) throw new Error(`Two rows with the same id: ${duplicated.join(', ')}`);
writeFileSync(target, `\uFEFF${csv(HEAD, rows)}`);
const by = (i) => Object.entries(rows.reduce((m, r) => ({ ...m, [r[i]]: (m[r[i]] ?? 0) + 1 }), {})).map(([a, b]) => `${a} ${b}`).join(', ');
console.log(`${rows.length} rows (${by(8)}; ${by(1)}) in ${target}`);
