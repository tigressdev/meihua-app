# Media handoff

Run from the extracted root using Python 3.10 or newer. Install edge-tts in an isolated environment only when producing audio. No credentials required by this client. This is a network service and may change. No quota guarantee. Verify provider conditions and publication rights before public use.

```sh
python tools/audio.py plan
python -m pip install edge-tts
python tools/audio.py voices
python tools/audio.py sample
python tools/audio.py generate --limit 5
python tools/audio.py generate
python tools/audio.py verify
```

Helen prefers an adult, clear female Mandarin voice. Compare Xiaoxiao with Xiaoyi on six anchors before the full run. Default Xiaoxiao, Yunxi for the male replies. If replacing a voice, update the catalogue and dialogue IDs and derive each filename from the first 16 hex digits of SHA256 of voice + "|" + source. Paths are immutable across content changes. Keep speed normal. The script resumes missing MP3s and checks basic headers only. Check audible quality, correct polyphones and durations separately. Never substitute the phonetic helpers for the source. The song excerpts use spoken audio only. Skip any publication of unlicensed materials.

Song 一剪梅 by Fei Yu-ching. The package includes a two-part study excerpt, linked vocabulary and themes. For personal music choose an exact recording and a matching LRC. No full recording or full lyrics bundled. Convert locally with `python tools/sync.py private.lrc > private.json`. Do not commit these files. Display the latest startMs <= playbackMs - offsetMs, until the next start or track end. Use null timestamps to mean unsynchronised. For manual marking record position on each tap, allow undo and local export. A separate source track must have its own timing. Provide external reference if an official player disallows seeking.
