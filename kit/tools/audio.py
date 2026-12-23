"""Run from this kit after pip install edge-tts. No network by default."""
import json,sys,subprocess,time,argparse,os
from pathlib import Path
root=Path(__file__).resolve().parents[1]
jobs=json.loads((root/'data/audio.json').read_text())
p=argparse.ArgumentParser()
p.add_argument('command',choices=['plan','verify','sample','generate','voices'])
p.add_argument('--limit',type=int)
p.add_argument('--voice',choices=['zh-CN-XiaoxiaoNeural','zh-CN-XiaoyiNeural'],default='zh-CN-XiaoxiaoNeural')
a=p.parse_args()
cmd=[sys.executable,'-m','edge_tts']
if a.command=='voices':
 subprocess.run(cmd+['--list-voices'],check=True);sys.exit()
def valid(f):
 if not f.is_file() or f.stat().st_size<500:return False
 with f.open('rb') as stream:h=stream.read(3)
 return h==b'ID3' or h[0]==255 and h[1]&224==224
if a.command=='sample':
 batch=[(t,voice,root/'samples'/f'{voice}-{i}.mp3') for voice in ['zh-CN-XiaoxiaoNeural','zh-CN-XiaoyiNeural'] for i,t in enumerate(['梅花','北风','北京南站','我需要一间有窗户的房间。','雪花飘飘','你好！'])]
else:
 batch=[(x['source'],x['voice'],root/x['path']) for x in jobs.values()]
 if a.voice!='zh-CN-XiaoxiaoNeural':p.error('Change voice in the source manifest and rebuild IDs before bulk generation.')
missing=[x for x in batch if not valid(x[2])]
print(len(batch),'jobs /',len(missing),'missing or invalid')
if a.command=='plan':sys.exit()
if a.command=='verify':sys.exit(int(bool(missing)))
for t,v,f in missing[:a.limit]:
 f.parent.mkdir(parents=True,exist_ok=True);tmp=f.with_suffix('.part.mp3')
 for n in range(3):
  try:
   subprocess.run(cmd+['--voice',v,'--text',t,'--write-media',str(tmp)],check=True,timeout=65)
   if not valid(tmp):raise ValueError('Invalid audio')
   os.replace(tmp,f);print(t,f.name);break
  except (ValueError,subprocess.SubprocessError):
   tmp.unlink(missing_ok=True)
   if n==2:raise
   time.sleep(2**(n+1))
 time.sleep(.7)
