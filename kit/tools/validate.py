import json,hashlib,sys
from pathlib import Path
from sync import parse
root=Path(__file__).resolve().parents[1]
def load(s):return json.loads((root/(s+'.json')).read_text())
def d(n):return load('data/'+n)
C,W,E=[d('dictionary')[k] for k in ['characters','words','expressions']]
R=d('radicals');A=C+W+E;refs={x['id'] for x in A}
assert len(refs)==len(A)
assert [len(x) for x in [C,W,E,R]]==[350,1014,200,214]
assert [r['n'] for r in R]==list(range(1,215))
assert [r['text']['zh-CN'] for r in (R[0],R[101],R[119],R[-1])]==list('一田糸龠')
for li in [C,W,E,R]:
 assert len(set(x['text']['zh-CN'] for x in li))==len(li)
 for x in li:
  assert all(x['text'][s] for s in ['pt-BR','en','zh-CN'])
  assert all(x['guide'][s] for s in ['pt-BR','en'])
  assert len(x['tone'])==len(x['internal']['pinyin']) and set(x['tone'])<=set(range(5))
  assert x['topic'] in d('ui') if 'topic' in x else True
assert all(c['radical'] in {r['id'] for r in R} for c in C)
for o in d('journey')+d('culture'):assert set(o['links'])<=refs
for o in d('scenes'):assert set(o['anchors']+[o['showCard']])<=refs
for p in d('graph')['paths']:assert set(p)<=refs
for o in d('music')['lines']:assert set(o['vocab'])<=refs
assert refs <= {k for j in d('audio').values() for k in j['refs']}
assert len({a['path'] for a in load('art/manifest')})==len(load('art/manifest'))
assert parse('[00:02.19]test')[0]['startMs']==2190
assert next(x for x in W if x['text']['zh-CN']=='北风')['guide']['pt-BR']=='bêi fâng'
for f,h in load('manifest')['sha256'].items():assert hashlib.sha256((root/f).read_bytes()).hexdigest()==h,f
print('OK: structure, navigation, cue parser, audio job coverage, checksums. No linguistic or audio certification.')
