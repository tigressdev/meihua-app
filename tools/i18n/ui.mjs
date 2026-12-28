// Todas as chaves de interface, na precedência do app: novas, da Jornada, ui.json do conteúdo, base.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
const load = async (file, name) => (await import(pathToFileURL(resolve(file))))[name]
export async function uiStrings() {
  const app = await load('src/i18n/appStrings.ts', 'APP_STRINGS')
  const news = await load('src/i18n/newStrings.ts', 'NEW_STRINGS')
  const journey = await load('src/journeyGuide/strings.ts', 'JOURNEY_STRINGS')
  const out = {}
  const add = (table, from) => { for (const [k, v] of Object.entries(table)) out[k] = { ...v, from } }
  add(app, 'app'); add(contentUi(), 'content'); add(journey, 'journey'); add(news, 'new')
  return out
}
function contentUi() {
  const at = process.env.UI_JSON ?? 'public/content/ui.json'
  try { return JSON.parse(readFileSync(at, 'utf8')) } catch { return {} }
}
