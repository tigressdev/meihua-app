import type { Content } from '../content/store';
import { isAutoHidden } from '../content/store';
import type { Entry, Trilingual } from '../content/schemas';
import { ITEM, PackHead, SECTIONS, UiChinese, upgrade, type EditorialArticle, type HistoricalPeriod, type Section } from './schema';

/**
 * Everything the importer decides, without touching a file: is the pack well formed, does what it points at
 * exist, does it collide with something, and what would change. scripts/import-editorial.mjs does the reading
 * and writing. Messages are in Portuguese because the person who reads them is the owner of the collection.
 */
export type Level = 'error' | 'warning' | 'info';
export interface Issue {
  level: Level;
  code: string;
  /** "article:north-south", or "pacote" for the file as a whole. */
  item: string;
  path: string;
  detail: string;
}
export interface Change {
  item: string;
  change: 'added' | 'changed' | 'unchanged' | 'replaces' | 'removed';
}
/** A pack as it is kept in editorial/packs: the head, and items by section exactly as they were written. */
export interface PackFile extends PackHead {
  [section: string]: unknown;
}
export interface Report {
  packId: string;
  version: number;
  previousVersion: number | null;
  ok: boolean;
  counts: Partial<Record<Section, number>>;
  changes: Change[];
  issues: Issue[];
  /** The whole pack after the import: what it had before plus what this file brings. Null when it cannot be read. */
  pack: PackFile | null;
}

/** What exists already, and whose it is ("acervo" for kit and extension, otherwise a pack). */
export interface Known {
  has(kind: Kind, id: string): boolean;
  owner(kind: Kind, id: string): string | null;
  /** The item as it stands, to tell "the same again" from a real collision. */
  item(kind: Kind, id: string): unknown;
  entry(id: string): Entry | undefined;
  hidden(id: string): boolean;
  /** Written form → entry id. */
  written(zh: string): string | undefined;
  articleTitles: ReadonlyMap<string, string>;
  slugs: ReadonlyMap<string, string>;
  sourceUrls: ReadonlyMap<string, string>;
  hasPicture(mediaId: string): boolean;
  /** Interface strings that still have no Chinese. */
  uiWaiting: ReadonlySet<string>;
}
export type Kind = 'topic' | 'period' | 'source' | 'media' | 'article' | 'entry' | 'city' | 'landmark' | 'scene' | 'radical' | 'ui';

const KIND_OF: Record<Section, Kind> = { topics: 'topic', periods: 'period', sources: 'source', media: 'media', articles: 'article', characters: 'entry', words: 'entry', expressions: 'entry', ui: 'ui' };
const idOf = (section: Section, x: Record<string, unknown>) => String((section === 'topics' ? x.key : x.id) ?? '');
const listOf = (pack: Record<string, unknown> | null, section: Section): Record<string, unknown>[] => {
  const v = pack?.[section];
  if (section === 'ui') return v && typeof v === 'object' ? Object.entries(v).map(([id, x]) => ({ id, ...(x as object) })) : [];
  return Array.isArray(v) ? (v as Record<string, unknown>[]) : [];
};
/** Same content whatever the order of the keys. */
export function same(a: unknown, b: unknown): boolean {
  return canonical(a) === canonical(b);
}
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object')
    return `{${Object.entries(v)
      .filter(([, x]) => x !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, x]) => `${JSON.stringify(k)}:${canonical(x)}`)
      .join(',')}}`;
  return JSON.stringify(v) ?? 'null';
}

/** Reads the content the app has now. `installed` are the packs already in editorial/packs. */
export function knownFrom(c: Content, installed: readonly PackFile[], uiWaiting: Iterable<string> = []): Known {
  const owners = new Map<string, string>();
  for (const p of installed) for (const s of SECTIONS) for (const x of listOf(p, s)) owners.set(`${KIND_OF[s]}:${idOf(s, x)}`, p.packId);
  const landmarks = new Set([...c.cityExt.values()].flatMap((x) => x.highlights.map((h) => h.id)));
  const item = (kind: Kind, id: string): unknown => {
    switch (kind) {
      case 'topic':
        return c.culture.find((x) => x.key === id);
      case 'period':
        return c.periods.get(id);
      case 'source':
        return c.sources.get(id);
      case 'media':
        return c.media.get(id);
      case 'article':
        return c.articles.find((x) => x.id === id);
      case 'entry':
        return c.entries.get(id);
      case 'city':
        return c.cityIds.has(id) ? id : undefined;
      case 'landmark':
        return landmarks.has(id) ? id : undefined;
      case 'scene':
        return c.scenes.find((x) => x.id === id);
      case 'radical':
        return c.radicals.get(id);
      case 'ui':
        return undefined;
    }
  };
  return {
    item,
    has: (kind, id) => item(kind, id) !== undefined,
    owner: (kind, id) => owners.get(`${kind}:${id}`) ?? (item(kind, id) !== undefined ? HOUSE : null),
    entry: (id) => c.entries.get(id),
    hidden: (id) => {
      const e = c.entries.get(id);
      return !!e && isAutoHidden(e);
    },
    written: (zh) => c.byGlyph.get(zh)?.id,
    articleTitles: new Map(c.articles.map((a) => [a.title['zh-CN'], a.id])),
    slugs: new Map(c.articles.flatMap((a) => [[a.id, a.id] as const, ...(a.slug ? [[a.slug, a.id] as const] : [])])),
    sourceUrls: new Map([...c.sources.values()].map((s) => [s.url, s.id])),
    hasPicture: (id) => c.localMedia.has(id),
    uiWaiting: new Set(uiWaiting),
  };
}
export const HOUSE = 'acervo';

/** The pack as it will stand after the import. Items keep the text they came with; nothing is rewritten. */
export function mergePack(previous: PackFile | null, incoming: PackFile): PackFile {
  const base = incoming.mode === 'complete' ? null : previous;
  const out: PackFile = { ...headOf(incoming) };
  for (const s of SECTIONS) {
    const items = new Map([...listOf(base, s), ...listOf(incoming, s)].map((x) => [idOf(s, x), x]));
    if (!items.size) continue;
    out[s] = s === 'ui' ? Object.fromEntries([...items].map(([id, x]) => [id, { 'zh-CN': x['zh-CN'] }])) : [...items.values()];
  }
  return out;
}
const headOf = (p: PackFile): PackHead => ({
  format: p.format,
  packId: p.packId,
  version: p.version,
  title: p.title,
  createdAt: p.createdAt,
  mode: p.mode ?? 'incremental',
  replaces: p.replaces ?? [],
});

/* ------------------------------------------------------------------ the check */

/** Tone-marked pinyin. Portuguese accents (á à â ã é ê í ó ô õ ú ç) are not in the list. */
const PINYIN = /[āēīōūǖǘǎěǐǒǔǚǜ]/i;
const HTML = /<\/?[a-z!][^>]*>|&(?:[a-z]+|#\d+);/i;
const PLACEHOLDER = /\b(?:TODO|FIXME|XXX|lorem ipsum)\b/i;
const HAN = /[\u3400-\u9fff\uf900-\ufaff]/;

/** Every string of an item with its path. Ids, links and codes are left out by the caller. */
function* strings(v: unknown, path = ''): Generator<[string, string]> {
  if (typeof v === 'string') yield [path, v];
  else if (Array.isArray(v)) for (const [i, x] of v.entries()) yield* strings(x, `${path}[${i}]`);
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (k !== 'internal') yield* strings(x, path ? `${path}.${k}` : k);
}
const isText = (path: string) => /(?:^|\.)(?:pt-BR|en|zh-CN)$/.test(path);

export function check(raw: unknown, known: Known, previous: PackFile | null = null, allowRemoval = false): Report {
  const issues: Issue[] = [];
  const say = (level: Level, code: string, item: string, path: string, detail: string) => issues.push({ level, code, item, path, detail });
  const report = (more: Partial<Report>): Report => ({ packId: '?', version: 0, previousVersion: previous?.version ?? null, counts: {}, changes: [], pack: null, ...more, issues, ok: !issues.some((i) => i.level === 'error') });

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    say('error', 'not-a-pack', 'pacote', '', 'o arquivo precisa ser um objeto JSON com format, packId, version, title e createdAt');
    return report({});
  }
  const file = raw as Record<string, unknown>;
  const known_ = new Set<string>(SECTIONS);
  const head = PackHead.safeParse(Object.fromEntries(Object.entries(file).filter(([k]) => !known_.has(k) && k !== '$comment')));
  if (!head.success) {
    for (const i of head.error.issues) say('error', 'head', 'pacote', i.path.join('.'), explain(i));
    return report({ packId: String(file.packId ?? '?') });
  }
  const incoming: PackFile = { ...head.data };
  for (const s of SECTIONS) {
    const v = file[s];
    if (v === undefined) continue;
    if (s === 'ui') {
      const ui = UiChinese.safeParse(v);
      if (ui.success) incoming.ui = v;
      else for (const i of ui.error.issues) say('error', 'shape', `ui:${String(i.path[0] ?? '')}`, i.path.slice(1).join('.'), explain(i));
    } else if (!Array.isArray(v)) say('error', 'shape', 'pacote', s, 'precisa ser uma lista');
    else incoming[s] = s === 'articles' ? v.map(upgrade) : v;
  }
  const pack = mergePack(previous, incoming);
  const mine = new Set(SECTIONS.flatMap((s) => listOf(incoming, s).map((x) => `${s}:${idOf(s, x)}`)));

  // Shape of every item this file brings. Items kept from the previous version were checked then.
  for (const s of SECTIONS) {
    if (s === 'ui') continue;
    const seen = new Set<string>();
    for (const [n, x] of listOf(incoming, s).entries()) {
      const id = idOf(s, x);
      const name = `${KIND_OF[s]}:${id || `#${n + 1}`}`;
      if (id && seen.has(id)) say('error', 'twice', name, '', 'aparece duas vezes neste arquivo');
      seen.add(id);
      const r = ITEM[s].safeParse(x);
      if (!r.success) for (const i of r.error.issues) say('error', 'shape', name, i.path.join('.'), explain(i));
      for (const [path, text] of strings(x)) {
        if (!isText(path)) continue;
        if (!text.trim()) say('error', 'empty', name, path, 'texto vazio');
        if (PINYIN.test(text)) say('error', 'pinyin', name, path, `pinyin com acento de tom não aparece no app: "${around(text, PINYIN)}"`);
        if (HTML.test(text)) say('error', 'html', name, path, `texto simples, sem marcação: "${around(text, HTML)}"`);
        if (PLACEHOLDER.test(text)) say('error', 'placeholder', name, path, 'ainda tem texto provisório');
        if (path.endsWith('zh-CN') && s !== 'sources' && text.trim() && !HAN.test(text) && !path.startsWith('when')) say('error', 'zh-without-han', name, path, 'o campo em chinês não tem caracteres chineses');
      }
      for (const [path, tri] of trilinguals(x)) if (tri['pt-BR'].length > 40 && tri['pt-BR'] === tri.en) say('warning', 'untranslated', name, path, 'português e inglês são iguais');
    }
  }

  const view = viewOf(pack, known);
  collisions(incoming, previous, known, head.data, say);
  references(pack, mine, view, known, say);
  const changes = changesOf(previous, pack, known, head.data, say, allowRemoval);
  if (previous) {
    const real = changes.some((c) => c.change !== 'unchanged');
    if (real && head.data.version <= previous.version) say('error', 'version', 'pacote', 'version', `o conteúdo mudou: use uma versão maior que ${previous.version}`);
    if (!real) say('info', 'nothing-new', 'pacote', '', 'nada de novo em relação ao que já está instalado');
  }
  const counts = Object.fromEntries(SECTIONS.map((s) => [s, listOf(pack, s).length]).filter(([, n]) => n)) as Report['counts'];
  return report({ packId: head.data.packId, version: head.data.version, counts, changes, pack });
}

const around = (text: string, re: RegExp) => {
  const i = re.exec(text)?.index ?? 0;
  return text.slice(Math.max(0, i - 12), i + 18).trim();
};
function* trilinguals(v: unknown, path = ''): Generator<[string, Trilingual]> {
  if (Array.isArray(v)) for (const [i, x] of v.entries()) yield* trilinguals(x, `${path}[${i}]`);
  else if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if (typeof o['pt-BR'] === 'string' && typeof o.en === 'string') yield [path, o as unknown as Trilingual];
    else for (const [k, x] of Object.entries(o)) yield* trilinguals(x, path ? `${path}.${k}` : k);
  }
}

type Say = (level: Level, code: string, item: string, path: string, detail: string) => void;

/** The approved collection plus this pack: what an id may point at. */
function viewOf(pack: PackFile, known: Known) {
  const own = new Map<string, Record<string, unknown>>();
  for (const s of SECTIONS) for (const x of listOf(pack, s)) own.set(`${KIND_OF[s]}:${idOf(s, x)}`, x);
  // An item only this pack owned, and that the new version no longer has, is not there any more.
  const has = (kind: Kind, id: string) => own.has(`${kind}:${id}`) || (known.has(kind, id) && known.owner(kind, id) !== pack.packId);
  return { own, has };
}

function collisions(incoming: PackFile, previous: PackFile | null, known: Known, head: PackHead, say: Say) {
  const replaces = new Set(head.replaces);
  const before = new Set(SECTIONS.flatMap((s) => listOf(previous, s).map((x) => `${KIND_OF[s]}:${idOf(s, x)}`)));
  const mineSlugs = new Map<string, string>();
  for (const s of SECTIONS)
    for (const x of listOf(incoming, s)) {
      const kind = KIND_OF[s];
      const id = idOf(s, x);
      const name = `${kind}:${id}`;
      const owner = known.owner(kind, id);
      if (s === 'ui') {
        if (!known.uiWaiting.has(id) && !before.has(name)) say('error', 'ui-not-waiting', name, '', 'este texto de interface não existe ou já tem chinês aprovado');
      } else if (owner && owner !== head.packId && !replaces.has(name)) {
        // A word is added, never put on top of another: repeating one would stop the content build.
        const alike = kind !== 'entry' && (s === 'articles' ? same(upgradedOf(known.item(kind, id)), withoutDefaults(x)) : same(known.item(kind, id), x));
        if (alike) say('info', 'already-there', name, '', `igual ao que já existe em ${owner}`);
        else say('error', 'collision', name, '', `este código já existe em ${owner}. ${kind === 'entry' ? 'Retire do pacote, ou use outro código se for outra palavra' : `Use outro código ou declare a troca em "replaces": ["${name}"]`}`);
      }
      if (kind === 'entry' && !before.has(name)) {
        const zh = (x.text as Trilingual | undefined)?.['zh-CN'];
        const twin = zh ? known.written(zh) : undefined;
        if (twin && twin !== id) say('error', 'same-word', name, 'text.zh-CN', `${zh} já é o verbete ${twin}`);
      }
      if (s === 'sources' && typeof x.url === 'string') {
        const twin = known.sourceUrls.get(x.url);
        if (twin && twin !== id && known.owner('source', twin) !== head.packId) say('warning', 'same-source', name, 'url', `mesmo endereço da fonte ${twin}: use esse código em sourceIds`);
      }
      if (s === 'articles') {
        for (const address of new Set([id, x.slug as string | undefined].filter((v): v is string => !!v))) {
          const other = mineSlugs.get(address) ?? known.slugs.get(address);
          if (other && other !== id) say('error', 'same-address', name, 'slug', `o endereço "${address}" já leva ao artigo ${other}`);
          mineSlugs.set(address, id);
        }
        const twin = known.articleTitles.get((x.title as Trilingual | undefined)?.['zh-CN'] ?? '');
        if (twin && twin !== id) say('warning', 'same-title', name, 'title.zh-CN', `mesmo título do artigo ${twin}`);
      }
    }
  for (const r of replaces) {
    const [kind, id] = [r.slice(0, r.indexOf(':')) as Kind, r.slice(r.indexOf(':') + 1)];
    if (!known.has(kind, id)) say('error', 'replaces-nothing', r, '', 'não há nada com esse código para substituir');
    else if (!listOf(incoming, SECTIONS.find((s) => KIND_OF[s] === kind)!).some((x) => idOf(SECTIONS.find((s) => KIND_OF[s] === kind)!, x) === id) && !before.has(r)) say('error', 'replaces-nothing', r, '', 'o pacote declara a troca, mas não traz o item novo');
  }
}
const withoutDefaults = (x: Record<string, unknown>) => Object.fromEntries(Object.entries(x).filter(([, v]) => !(Array.isArray(v) && !v.length)));
const upgradedOf = (x: unknown) => withoutDefaults(upgrade(x) as Record<string, unknown>);

function references(pack: PackFile, mine: ReadonlySet<string>, view: ReturnType<typeof viewOf>, known: Known, say: Say) {
  const cited = new Set<string>();
  for (const s of SECTIONS) {
    if (s === 'ui' || s === 'sources' || s === 'media') continue;
    for (const x of listOf(pack, s)) {
      const name = `${KIND_OF[s]}:${idOf(s, x)}`;
      const parsed = ITEM[s].safeParse(x);
      if (!parsed.success) continue;
      // A reference that broke because of this import is an error even in an item the file does not mention.
      const need = (kind: Kind, id: string, path: string) => {
        if (kind === 'source') cited.add(id);
        if (!view.has(kind, id)) return say('error', 'missing', name, path, `${LABEL[kind]} ${id} não existe`);
        if (kind === 'entry' && !view.own.has(`entry:${id}`) && known.hidden(id)) say('error', 'hidden-entry', name, path, `${id} é uma frase reservada e não pode aparecer em artigos`);
        if (kind === 'media' && !known.hasPicture(id) && mine.has(`${s}:${idOf(s, x)}`)) say('warning', 'no-picture', name, path, `a imagem ${id} ainda não está salva no app: rode tools/media (até lá aparece a arte da Meihua)`);
      };
      if (s === 'topics') (x.links as string[] | undefined)?.forEach((id, i) => need('entry', id, `links[${i}]`));
      if (s === 'periods') (parsed.data as HistoricalPeriod).sourceIds.forEach((id, i) => need('source', id, `sourceIds[${i}]`));
      if (s === 'characters') need('radical', String(x.radical), 'radical');
      if (s === 'articles') articleRefs(parsed.data as EditorialArticle, name, need, say);
    }
  }
  for (const s of listOf(pack, 'sources')) {
    const id = idOf('sources', s);
    if (!cited.has(id) && mine.has(`sources:${id}`)) say('warning', 'unused-source', `source:${id}`, '', 'nenhum artigo deste pacote cita esta fonte');
  }
}
const LABEL: Record<Kind, string> = { topic: 'o tema', period: 'o período', source: 'a fonte', media: 'a imagem', article: 'o artigo', entry: 'o verbete', city: 'o destino', landmark: 'o ponto turístico', scene: 'a cena', radical: 'o radical', ui: 'o texto' };

function articleRefs(a: EditorialArticle, name: string, need: (kind: Kind, id: string, path: string) => void, say: Say) {
  const all = (kind: Kind, key: keyof EditorialArticle) => (a[key] as string[]).forEach((id, i) => need(kind, id, `${key}[${i}]`));
  all('topic', 'topicKeys');
  all('city', 'cityIds');
  all('landmark', 'landmarkIds');
  all('scene', 'sceneIds');
  all('period', 'historicalPeriodIds');
  all('entry', 'entryIds');
  all('entry', 'characterIds');
  all('media', 'mediaIds');
  all('source', 'sourceIds');
  all('article', 'relatedArticleIds');
  a.calendarNote?.sourceIds.forEach((id, i) => need('source', id, `calendarNote.sourceIds[${i}]`));
  if (a.relatedArticleIds.includes(a.id)) say('error', 'itself', name, 'relatedArticleIds', 'um artigo não é relacionado a si mesmo');
  if (a.characterIds.some((id) => id[0] !== 'C')) say('error', 'shape', name, 'characterIds', 'aqui só entram caracteres (C0001)');
  if (a.sourceKind !== 'editorial' && !a.sourceIds.length) say('error', 'no-source', name, 'sourceIds', `"${a.sourceKind}" pede pelo menos uma fonte`);
  if (a.editorialStatus !== 'approved') say('info', 'not-shown', name, 'editorialStatus', `"${a.editorialStatus}": fica guardado, mas só aparece no app quando for "approved"`);
  for (const [i, b] of a.blocks.entries()) {
    const at = `blocks[${i}]`;
    if (b.type === 'figure') need('media', b.mediaId, `${at}.mediaId`);
    if (b.type === 'gallery') b.mediaIds.forEach((id, n) => need('media', id, `${at}.mediaIds[${n}]`));
    if (b.type === 'quote') need('source', b.sourceId, `${at}.sourceId`);
    if (b.type === 'vocabulary') b.entryIds.forEach((id, n) => need('entry', id, `${at}.entryIds[${n}]`));
    if (b.type === 'characterBreakdown') {
      need('entry', b.entryId, `${at}.entryId`);
      if (b.entryId[0] === 'E') say('error', 'shape', name, `${at}.entryId`, 'a análise de caracteres é para palavras e caracteres, não para frases');
    }
    if (b.type === 'linkedCity') need('city', b.cityId, `${at}.cityId`);
    if (b.type === 'linkedScene') need('scene', b.sceneId, `${at}.sceneId`);
    if (b.type === 'relatedArticles') b.articleIds.forEach((id, n) => need('article', id, `${at}.articleIds[${n}]`));
    if (b.type === 'timeline')
      b.items.forEach((m, n) => {
        if ('periodId' in m) need('period', m.periodId, `${at}.items[${n}].periodId`);
        else m.sourceIds.forEach((id, k) => need('source', id, `${at}.items[${n}].sourceIds[${k}]`));
      });
    if (b.type === 'practice' && !a.entryIds.length && !a.characterIds.length && !a.cityIds.length && !a.blocks.some((v) => v.type === 'vocabulary')) say('error', 'nothing-to-practise', name, at, 'o artigo não indica palavras para praticar');
  }
}

function changesOf(previous: PackFile | null, pack: PackFile, known: Known, head: PackHead, say: Say, allowRemoval: boolean): Change[] {
  const out: Change[] = [];
  for (const s of SECTIONS) {
    const old = new Map(listOf(previous, s).map((x) => [idOf(s, x), x]));
    for (const x of listOf(pack, s)) {
      const id = idOf(s, x);
      const item = `${KIND_OF[s]}:${id}`;
      const was = old.get(id);
      old.delete(id);
      if (!was) {
        const owner = known.owner(KIND_OF[s], id);
        out.push({ item, change: owner && owner !== head.packId && head.replaces.includes(item) ? 'replaces' : 'added' });
      } else if (same(was, x)) out.push({ item, change: 'unchanged' });
      else {
        out.push({ item, change: 'changed' });
        if (typeof x.version === 'number' && x.version <= Number(was.version ?? 0)) say('warning', 'item-version', item, 'version', `o texto mudou e a versão continua ${x.version}`);
      }
    }
    for (const id of old.keys()) {
      const item = `${KIND_OF[s]}:${id}`;
      out.push({ item, change: 'removed' });
      if (!allowRemoval) say('error', 'removal', item, '', 'sairia do app: confirme com --allow-removal, ou use "mode": "incremental" para manter');
    }
  }
  return out;
}

/** Zod's message in plain Portuguese for the cases people meet. */
function explain(i: { code?: string; message: string; expected?: unknown; keys?: unknown; path: readonly PropertyKey[]; input?: unknown }): string {
  if (i.code === 'unrecognized_keys') return `campo desconhecido: ${(i.keys as string[]).join(', ')}`;
  if (i.code === 'invalid_type') return i.message.includes('undefined') ? 'falta este campo' : `tipo errado: esperava ${String(i.expected)}`;
  if (i.code === 'too_small') return 'está vazio';
  if (i.code === 'invalid_union') return 'tipo de bloco desconhecido ou incompleto';
  if (i.code === 'invalid_value') return `valor fora da lista permitida (${i.message.replace(/^Invalid (?:option|input): expected (?:one of )?/, '')})`;
  if (i.message === 'tone/syllable length mismatch') return 'a quantidade de tons é diferente da quantidade de caracteres';
  return i.message;
}
