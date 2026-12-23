#!/usr/bin/env python3
"""Emit a staging overlay. Never change kit v1."""
import argparse,json,hashlib,shutil
from pathlib import Path
from validate_extension import validate, R, read
p=argparse.ArgumentParser();p.add_argument('--base',required=True);p.add_argument('--out',required=True);a=p.parse_args()
base,dictionary,audio=validate(a.base)
out=Path(a.out).resolve()
if out.exists():raise SystemExit('Choose a NEW output directory; no overwrite.')
if out.is_relative_to(base.resolve()) or out.is_relative_to(R.resolve()):raise SystemExit('Output must be outside immutable kit and extension.')
out.mkdir(parents=True)
def write(name,obj): (out/name).write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
ui=read(base/'data/ui.json');newui=read(R/'data/ui-extension.json')
if set(ui)&set(newui):raise SystemExit('UI key collision; resolve editorially.')
write('dictionary.json',dictionary);write('audio.json',audio);write('ui.json',{**ui,**newui})
for f in (R/'data').glob('*.json'):
    if f.name not in {'dictionary-extension.json','audio-extension.json','ui-extension.json'}:shutil.copyfile(f,out/f.name)
write('extension-manifest.json',{'version':'4.0-complement-1','baseVersion':read(base/'manifest.json')['version'],'status':'editorial-draft','sha256':{f.name:hashlib.sha256(f.read_bytes()).hexdigest() for f in sorted(out.glob('*.json'))}})
print('Staged:',out)
