# Leva a revisão do kit v5 para o app: inglês em strings.ts, russo em ru/ui.json, guia em places.i18n.json.
# Uso: python -X utf8 tools/i18n/journey.py <pasta i18n do kit> <pasta dos lotes>
import json, re, sys
kit, lots = sys.argv[1], sys.argv[2]
ui = json.load(open(f'{kit}/journey-ui.json', encoding='utf8'))
path = 'src/journeyGuide/strings.ts'
src = open(path, encoding='utf8', newline='').read()
changed = 0
for key, v in ui.items():
    if 'en' not in v: continue
    new = "'" + v['en'].replace("\\", "\\\\").replace("'", "\\'") + "'"
    src, n = re.subn(r"(\b" + key + r": \{\s*'pt-BR':\s*(?:'(?:[^'\\]|\\.)*'|\"[^\"]*\"),\s*en: )('(?:[^'\\]|\\.)*'|\"[^\"]*\")", lambda m: m[1] + new, src)
    assert n == 1, (key, n)
    changed += 1
open(path, 'w', encoding='utf8', newline='').write(src)
ru = {}
for line in open(f'{lots}/ui-ru.txt', encoding='utf8').read().strip().split('\n'):
    k, t = line.split('|', 1); assert k not in ru, k; ru[k] = t
content = json.load(open('src/i18n/ru/content.json', encoding='utf8'))
for k, v in json.load(open('public/content/ui.json', encoding='utf8')).items():
    ru.setdefault(k, content.get(v['en'] + '|' + v['zh-CN']) or content[v['en']])
for k, v in ui.items(): ru[k] = v['ru']
json.dump(ru, open('src/i18n/ru/ui.json', 'w', encoding='utf8'), ensure_ascii=False, indent=1)
# Guia: nomes e durações do kit; textos integrais dos lotes.
names = json.load(open(f'{kit}/places.json', encoding='utf8'))
guide = json.load(open('src/journeyGuide/data/guide.json', encoding='utf8'))
out = {'places': {}, 'themes': {}, 'captions': {}, 'photoNotes': {}}
city = None
blocks = (open(f'{lots}/guia-1.txt', encoding='utf8').read() + open(f'{lots}/guia-2.txt', encoding='utf8').read()).strip().split('\n')
i = 0
while i < len(blocks):
    if blocks[i][0] == '#':
        out['themes'][blocks[i][1:]] = {'en': blocks[i+1], 'ru': blocks[i+2]}; i += 3; continue
    raw = blocks[i][1:]; pid = f'{raw[:5]}-poi-{raw[5:]}'
    t = blocks[i+1:i+7]; i += 7
    e = {}
    for l, off in (('en', 0), ('ru', 3)):
        e[l] = {'name': names[pid][l]['name'], 'duration': names[pid][l]['duration'], 'visit': t[off], 'tip': t[off+1], 'context': t[off+2]}
    out['places'][pid] = e
bucket = None
for line in open(f'{lots}/fotos.txt', encoding='utf8').read().strip().split('\n'):
    if line == '@notes': bucket = 'photoNotes'; continue
    if line == '@captions': bucket = 'captions'; continue
    k, en, r = line.split('|'); out[bucket][k] = {'en': en, 'ru': r}
# Nomes dos lugares e textos fora do catálogo entram na camada russa pelo inglês e pelo chinês.
zh = {p['id']: p['name']['zh-CN'] for c in guide['cities'] for p in c['places']}
for pid, e in out['places'].items():
    en, r = e['en']['name'], e['ru']['name']
    if content.get(en) != r: content[f'{en}|{zh[pid]}' if en in content else en] = r
for line in open(f'{lots}/extra.txt', encoding='utf8').read().strip().split('\n'):
    k, r = line.rsplit('|', 1); content[k] = r
json.dump(content, open('src/i18n/ru/content.json', 'w', encoding='utf8', newline='\n'), ensure_ascii=False, indent=1)
json.dump(out, open('src/journeyGuide/data/places.i18n.json', 'w', encoding='utf8'), ensure_ascii=False, indent=1)
print('inglês revisado:', changed, '| ru ui:', len(ru), '| lugares:', len(out['places']), '| temas:', len(out['themes']), '| legendas:', len(out['captions']))
missing = set(names) ^ set(out['places']); print('diferença de lugares:', missing)
