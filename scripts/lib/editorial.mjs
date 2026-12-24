// Installed editorial packs (editorial/packs, written only by scripts/import-editorial.mjs) and what they add
// to the content. Plain functions, so that sync-content, the importer and the tests share them.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Hash of a text file, the same whether git gave it Windows or Unix line ends. */
export const textHash = (text) => createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex');

/**
 * The packs in the order they were installed, each compared with the hash the importer wrote down. A file
 * edited by hand stops the build, unless `restore` asks for the copy that was kept at the import: that is
 * how the importer finds out what the edit changed.
 */
export function installedPacks(folder, { restore = false } = {}) {
  const index = join(folder, 'index.json');
  if (!existsSync(index)) return [];
  return JSON.parse(readFileSync(index, 'utf8')).packs.map(({ packId, version, sha256 }) => {
    const files = [join(folder, 'packs', `${packId}.json`), ...(restore ? [join(folder, 'archive', `${packId}@${version}.json`)] : [])];
    for (const f of files) {
      const text = existsSync(f) ? readFileSync(f, 'utf8') : '';
      if (textHash(text) === sha256) return JSON.parse(text);
    }
    throw new Error(`O pacote editorial "${packId}" foi alterado depois de importado. Aumente a versão dele e rode: node scripts/import-editorial.mjs editorial/packs/${packId}.json`);
  });
}

const words = (text) => (text.match(/\S+/g) ?? []).length;
/** About 180 words a minute, calmly, with Chinese in the middle of the sentence. */
const minutes = (article) => {
  let n = 0;
  const count = (v) => {
    if (Array.isArray(v)) v.forEach(count);
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) k === 'pt-BR' ? (n += words(x)) : count(x);
  };
  count([article.body, article.blocks, article.observation]);
  return Math.max(1, Math.round(n / 180));
};

const without = (o, ...keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
const some = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length)));

/**
 * Base content plus approved items of the packs. An item with a known id takes the place of the old one (the
 * importer only lets that happen when the pack declares it); new ones go to the end.
 * `bodies` is one small file per long article, named after its content.
 */
export function overlay(packs, base) {
  const put = (list, idOf) => {
    const map = new Map(list.map((x) => [idOf(x), x]));
    return { add: (x) => map.set(idOf(x), x), list: () => [...map.values()] };
  };
  const topics = put(base.topics, (x) => x.key);
  const sources = put(base.sources, (x) => x.id);
  const media = put(base.media, (x) => x.id);
  const articles = put(base.articles, (x) => x.id);
  const periods = put([], (x) => x.id);
  const chinese = {};
  const dictionary = { characters: [], words: [], expressions: [] };
  for (const p of packs) {
    p.topics?.forEach(topics.add);
    p.sources?.forEach(sources.add);
    // apiUrl and kind are for the image tools (tools/media), not for the app.
    p.media?.forEach((m) => media.add(without(m, 'apiUrl', 'kind')));
    p.periods?.forEach(periods.add);
    for (const k of Object.keys(dictionary)) dictionary[k].push(...(p[k] ?? []));
    for (const [key, x] of Object.entries(p.ui ?? {})) chinese[key] = x['zh-CN'];
  }
  const known = new Map(periods.list().map((x) => [x.id, x]));
  const bodies = new Map();
  for (const p of packs)
    for (const a of p.articles ?? []) {
      if (a.editorialStatus !== 'approved') continue;
      const blocks = (a.blocks ?? []).map((b) =>
        b.type !== 'timeline'
          ? b
          : {
              ...b,
              items: b.items.map((m) => {
                const x = m.periodId && known.get(m.periodId);
                return x ? some({ when: x.when, title: x.title, text: x.text, sourceIds: x.sourceIds }) : m;
              }),
            },
      );
      const inText = [...new Set(blocks.flatMap((b) => (b.type === 'vocabulary' ? b.entryIds : b.type === 'characterBreakdown' ? [b.entryId] : [])))];
      let bodySrc;
      if (blocks.length) {
        const text = JSON.stringify({ id: a.id, version: a.version, blocks });
        bodySrc = `articles/${a.id}.${textHash(text).slice(0, 12)}.json`;
        bodies.set(bodySrc, text);
      }
      articles.add({
        topicKey: a.topicKeys[0],
        id: a.id,
        title: a.title,
        body: a.body,
        observe: a.observation,
        sourceIds: a.sourceIds ?? [],
        entryIds: [...new Set([...(a.entryIds ?? []), ...inText])],
        cityIds: a.cityIds ?? [],
        mediaIds: a.mediaIds ?? [],
        ...some({
          calendarNote: a.calendarNote,
          slug: a.slug,
          subtitle: a.subtitle,
          summary: a.summary,
          topicKeys: a.topicKeys.length > 1 ? a.topicKeys : undefined,
          landmarkIds: a.landmarkIds,
          sceneIds: a.sceneIds,
          historicalPeriodIds: a.historicalPeriodIds,
          characterIds: a.characterIds,
          relatedArticleIds: a.relatedArticleIds,
          learningObjectives: a.learningObjectives,
          readingMinutes: a.readingMinutes ?? (blocks.length ? minutes(a) : undefined),
          sourceKind: a.sourceKind,
          version: a.version,
          pack: p.packId,
          inText,
          practiceInText: blocks.some((b) => b.type === 'practice') || undefined,
          bodySrc,
        }),
      });
    }
  return { topics: topics.list(), sources: sources.list(), media: media.list(), articles: articles.list(), periods: periods.list(), bodies, chinese, dictionary };
}
