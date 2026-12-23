#!/usr/bin/env python3
"""Verify immutable kit v1 and additive content; no modifications to the source."""
import argparse, hashlib, json, re
from pathlib import Path
R=Path(__file__).resolve().parents[1]
LANG={'pt-BR','en','zh-CN'}
def read(p):return json.loads(p.read_text(encoding='utf-8'))
def check(cond, msg):
    if not cond:raise ValueError(msg)
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def unique(values,label):
    check(len(values)==len(set(values)),f'duplicate {label}')
    return set(values)
def validate(base):
    base=Path(base)
    if (base/'kit').is_dir():base=base/'kit'
    manifest=read(base/'manifest.json')
    for path,h in manifest['sha256'].items():check(sha(base/path)==h,'base checksum: '+path)
    load=lambda n:read(base/'data'/f'{n}.json')
    ext=lambda n:read(R/'data'/f'{n}.json')
    original=load('dictionary'); new=ext('dictionary-extension'); syll=load('syllables')
    merged={k:original[k]+new.get(k,[]) for k in original}
    entries={e['id']:e for k in merged for e in merged[k]}
    unique([e['id'] for k in merged for e in merged[k]],'entry id')
    for k in new:
        unique([e['text']['zh-CN'] for e in merged[k]],'Chinese surface form in '+k) if len({e['text']['zh-CN'] for e in original[k]})==len(original[k]) else None
        check(not ({e['text']['zh-CN'] for e in original[k]} & {e['text']['zh-CN'] for e in new[k]}),'base text collision')
        unique([e['text']['zh-CN'] for e in new[k]],'new Chinese surface forms')
        for e in new[k]:
            check(e['topic'] in {x['topic'] for x in original[k]},'topic not in base '+e['id'])
            p=e['internal']['pinyin']
            check(all(re.fullmatch('[a-zv]+[1-5]',s) and s[:-1] in syll for s in p),f'invalid syllable {e["id"]}')
            check(e['tone']==[0 if s.endswith('5') else int(s[-1]) for s in p],f'tone mismatch {e["id"]}')
            check(len(re.findall(r'[\u4e00-\u9fff]',e['text']['zh-CN']))==len(p),'glyph mismatch '+e['id'])
            for loc in ('pt-BR','en'):
                check(e['guide'][loc]==' '.join(syll[s[:-1]][loc] for s in p),'guide mismatch '+e['id'])
            for l,r,t in e['sandhiHints']:
                check(e['tone'][l:r]==[3,3] and t=='33','sandhi mismatch '+e['id'])
    city={x['city']:x for x in load('journey')}
    scenes={x['id']:x for x in load('scenes')}
    topics={x['key'] for x in load('culture')}
    src=unique([x['id'] for x in ext('sources')],'source'); media=unique([x['id'] for x in ext('media')],'media')
    for row in ext('sources')+ext('media'):
        check(row['url'].startswith('https://'),'non-https source')
    for m in ext('media'):
        check(m['license'] in {'CC0','CC BY 2.0','CC BY 3.0','CC BY-SA 3.0','CC BY-SA 4.0'},'unapproved license '+m['id'])
        check(m['licenseUrl'].startswith('https://creativecommons.org/'),'license URL')
    hidden={x['id'] for x in entries.values() if x.get('personalExample') or x.get('neverAutoShow')}
    def refs(lst,valid,kind):
        check(set(lst)<=set(valid),kind+': '+str(set(lst)-set(valid)))
    def walk(o):
        if isinstance(o,list):
            for v in o:walk(v)
        if isinstance(o,dict):
            if LANG & set(o):
                if set(o)&LANG==LANG:check(all(isinstance(o[l],str) and o[l].strip() for l in LANG),'empty locale')
                else:check(set(o)=={'pt-BR','en'} and all(isinstance(v,str) and v for v in o.values()),'partial locale')
            for k,v in o.items():
                if k in ('entryIds','expressionIds'):refs(v,entries,k)
                elif k=='sourceIds':refs(v,src,k)
                elif k=='mediaIds':refs(v,media,k)
                elif k=='cityIds':refs(v,city,k)
                elif k in ('sceneIds','relatedSceneIds'):refs(v,scenes,k)
                elif k=='cultureKeys':refs(v,topics,k)
                else:walk(v)
    for f in (R/'data').glob('*.json'):walk(read(f))
    j=ext('journey-extension'); t=ext('travel-extension'); a=ext('culture-extension'); dialogs=ext('dialogue-extension')
    check(unique([x['cityId'] for x in j],'city')==set(city),'city coverage')
    check(unique([x['sceneId'] for x in t],'scene')==set(scenes),'scene coverage')
    check({x['topicKey'] for x in a}==topics,'culture coverage')
    unique([h['id'] for c in j for h in c['highlights']],'highlight')
    unique([x['id'] for x in a],'article')
    used=set()
    for x in t:
        check(x['entryIds']==scenes[x['sceneId']]['anchors'],'anchor mismatch')
        for g in x['groups']:
            check(all(ref.startswith('E') for ref in g['expressionIds']),'non-expression')
            check(not set(g['expressionIds'])&hidden,'unsafe auto-show entry')
            used.update(g['expressionIds'])
    for d in dialogs:
        check(d['sceneId'] in scenes,'dialogue scene')
        for turn in d['turns']:
            check(turn['ref'] in entries and turn['showCardAllowed'] is False,'dialogue ref/card')
            if turn['role']=='staff':check(turn['ref'] in hidden,'staff reply must not auto-show')
    audio=load('audio'); delta=ext('audio-extension')
    for key,job in delta.items():
        check(hashlib.sha256((job['voice']+'|'+job['source']).encode()).hexdigest()[:16]==key,'audio hash')
        check(job['path']==f'public/audio/{key}.mp3','audio path')
        check(job['status']=='planned','unproduced audio must be planned')
        refs(job['refs'],entries,'audio refs')
        if key in audio:
            check(all(audio[key][k]==job[k] for k in ('source','voice','rate','path')),'audio merge conflict')
            audio[key]={**audio[key],'refs':list(dict.fromkeys(audio[key]['refs']+job['refs']))}
        else:audio[key]=job
    for x in new['words']+new['expressions']:
        check(any(x['id'] in job['refs'] for job in audio.values()),'missing audio '+x['id'])
    for d in dialogs:
        for t1 in d['turns']:
            check(any(t1['ref'] in j1['refs'] and t1['voice']==j1['voice'] for j1 in audio.values()),'missing dialogue audio')
    check(len(ext('navigation')['primary'])==5,'nav must have five macros')
    print(f'OK | {len(entries)} entries, {len(city)} cities, {len(scenes)} scenes, {len(a)} cultural articles, {sum(len(c["highlights"]) for c in j)} highlights, {len(used)} unique scene phrases, {len(dialogs)} dialogues, {len(src)} sources, {len(media)} media references, {len(audio)} total audio jobs.')
    return base,merged,audio
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--base',required=True);args=p.parse_args();validate(args.base)
