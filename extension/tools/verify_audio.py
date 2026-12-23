#!/usr/bin/env python3
"""Read-only audio integrity check. ffprobe checks container/duration if installed."""
import argparse,json,shutil,subprocess
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--manifest',required=True);p.add_argument('--app',required=True);p.add_argument('--report');args=p.parse_args()
data=json.loads(Path(args.manifest).read_text());app=Path(args.app).resolve()
ff=shutil.which('ffprobe');rows=[]
for jobid,j in data.items():
    path=app/j['path']; status='missing'; seconds=None
    if path.exists():
        if path.stat().st_size<500:status='invalid'
        elif ff:
            try:
                r=subprocess.run([ff,'-v','error','-select_streams','a:0','-show_entries','stream=codec_name,duration:format=duration','-of','json',str(path)],capture_output=True,text=True,timeout=15,check=True)
                val=json.loads(r.stdout); streams=val.get('streams',[]); seconds=float(val.get('format',{}).get('duration',0));status='technical-ok' if streams and streams[0].get('codec_name')=='mp3' and seconds>0 else 'invalid'
            except (ValueError,subprocess.SubprocessError):status='invalid'
        else:
            with path.open('rb') as f:h=f.read(3)
            status='header-only' if h==b'ID3' or (len(h)>1 and h[0]==255 and h[1]&224==224) else 'invalid'
    rows.append({'id':jobid,'status':status,'seconds':seconds,'voice':j['voice'],'refs':j['refs'],'linguisticReview':'pending'})
from collections import Counter
print(dict(Counter(r['status'] for r in rows)))
if not ff:print('ffprobe missing: header-only is NOT technical approval.')
if args.report:
    with Path(args.report).open('x',encoding='utf-8') as f:json.dump(rows,f,ensure_ascii=False,indent=2)
raise SystemExit(0 if all(r['status']=='technical-ok' for r in rows) else 1)
