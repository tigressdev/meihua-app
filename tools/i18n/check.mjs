// Paridade: toda chave com russo e inglês, mesmas variáveis, sem português nos campos de inglês e russo.
import { readFileSync } from 'node:fs'
import { uiStrings } from './ui.mjs'
const ui = await uiStrings()
const ru = JSON.parse(readFileSync('src/i18n/ru/ui.json', 'utf8'))
const names = s => [...new Set([...s.matchAll(/\{(\w+)/g)].map(m => m[1]))].sort().join()
let bad = 0
const say = (...a) => { bad++; console.log(...a) }
for (const [k, v] of Object.entries(ui)) {
  const r = v.ru ?? ru[k]
  if (!v.en) say('sem inglês', k)
  if (!r) { say('sem russo', k); continue }
  if (names(v.en) !== names(v['pt-BR'])) say('variáveis en', k, v['pt-BR'], '/', v.en)
  if (names(r) !== names(v.en)) say('variáveis ru', k, v.en, '/', r)
  if (/[ãõâêôáéíóúç]/i.test(v.en)) say('português no inglês?', k, v.en)
  if (/[a-zãõç]{4,}/i.test(r.replace(/\{\w+/g, '').replace(/Meihua|iPhone|Safari|Organic|Maps|Android|Amap|WebP|scripts|align|lyrics|Make|Hanzi|Arphic|Public|License|https/g, ''))) say('latino no russo?', k, r)
}
for (const k of Object.keys(ru)) if (!ui[k]) say('sobra', k)
console.log(Object.keys(ui).length, 'chaves;', bad, 'avisos')
process.exitCode = bad ? 1 : 0
