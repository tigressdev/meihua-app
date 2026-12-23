"""Import a timed LRC supplied by the listener."""
import re,sys,json
from pathlib import Path
def parse(s):
 out=[]
 for l in s.splitlines():
  for m,t in re.findall(r'\[(\d+):(\d+(?:\.\d+)?)\]',l):
   if float(t)>=60:raise ValueError(l)
   out.append(dict(startMs=round(60000*int(m)+1000*float(t)),text=re.sub(r'\[.*?\]','',l).strip()))
 out.sort(key=lambda x:x['startMs'])
 if not out or len(set(x['startMs'] for x in out))!=len(out):raise ValueError('No cues or overlapping cues')
 return out
if __name__=='__main__':
 print(json.dumps(parse(Path(sys.argv[1]).read_text(encoding='utf-8-sig')),ensure_ascii=False,indent=2))
