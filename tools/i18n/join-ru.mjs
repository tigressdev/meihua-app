// Junta os lotes de tradução em src/i18n/ru/content.json e relata o que falta.
// Uso: node tools/i18n/join-ru.mjs <catalogo.json> <pasta dos lotes>
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const [catalogPath, dir] = process.argv.slice(2)
const list = JSON.parse(readFileSync(catalogPath, 'utf8'))
const ru = new Map()
const put = (n, text) => { if (ru.has(n)) throw new Error(`repetido: ${n}`); if (!text?.trim()) throw new Error(`vazio: ${n}`); ru.set(n, text.trim()) }
for (const name of ['dic-1', 'dic-2', 'dic-3'])
  for (const line of readFileSync(join(dir, `${name}.txt`), 'utf8').trim().split('\n')) {
    const [first, ...rest] = line.split('|')
    rest.forEach((text, i) => put(Number(first) + i, text))
  }
for (const line of readFileSync(join(dir, 'resto-1.txt'), 'utf8').trim().split('\n')) {
  const at = line.indexOf('|'); put(Number(line.slice(0, at)), line.slice(at + 1))
}
const byEn = new Map()
list.forEach((e, i) => { const l = byEn.get(e.en) ?? []; l.push({ zh: e.zh, ru: ru.get(i), i }); byEn.set(e.en, l) })
const out = {}
const missing = []
for (const [en, l] of byEn) {
  l.filter(x => !x.ru).forEach(x => missing.push({ i: x.i, zh: x.zh, en }))
  const ok = l.filter(x => x.ru)
  if (!ok.length) continue
  // Chave simples quando todos concordam; "en|zh" quando o chinês muda o sentido.
  out[en] = ok[0].ru
  for (const x of ok) if (x.ru !== ok[0].ru) {
    const key = `${en}|${x.zh}`
    if (out[key] && out[key] !== x.ru) console.log('conflito', key, out[key], '/', x.ru)
    out[key] ??= x.ru
  }
}
writeFileSync('src/i18n/ru/content.json', JSON.stringify(out, null, 1) + '\n')
console.log({ catalogo: list.length, traduzidos: ru.size, chaves: Object.keys(out).length, faltam: missing.length })
missing.forEach(m => console.log(m.i, m.zh, m.en))
