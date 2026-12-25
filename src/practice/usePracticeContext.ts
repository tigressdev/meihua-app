import { useEffect, useMemo, useState } from 'react';
import { clipFor, clipUrl } from '../audio/clips';
import { useContent, useContentStore, useSettled, useSoft } from '../content/ContentProvider';
import { knowledgeOf } from '../knowledge/registry';
import type { PracticeContext } from '../learning/generators';
import { loadHistory } from '../learning/persistence/record';
import { useOnline } from '../offline/online';
import { storedPaths } from '../offline/stored';
import { favorites, learningState, sessions } from '../persistence/collection';

/**
 * What questions can be made of here and now. Null while content and history are being read. Parts of the
 * content that fail are simply not asked about; without a connection, only clips on the device are.
 */
export function usePracticeContext(): PracticeContext | null {
  const store = useContentStore();
  const c = useContent();
  const settled = useSettled('AUDIO', 'TRAVEL', 'SITUATIONS', 'JOURNEY', 'MUSIC', 'CULTURE');
  // Texts about the tones, for the explanations; nothing waits for them.
  useSoft('PRONUNCIATION');
  const online = useOnline();
  const [stored, setStored] = useState<ReadonlySet<string> | null>(null);
  const [remembered, setRemembered] = useState(false);
  useEffect(() => {
    let on = true;
    void Promise.all([loadHistory(), learningState.load(), sessions.load(), favorites.load()]).then(() => on && setRemembered(true));
    return () => {
      on = false;
    };
  }, []);
  useEffect(() => {
    let on = true;
    if (!online) void storedPaths().then((s) => on && setStored(s));
    return () => {
      on = false;
    };
  }, [online]);
  return useMemo(() => {
    if (!settled || !remembered || (!online && !stored)) return null;
    const canHear = (id: string) => {
      const clip = store.has('AUDIO') ? clipFor(c.audio, id) : undefined;
      return !!clip && (online || stored!.has(clipUrl(import.meta.env.BASE_URL, clip)));
    };
    return { k: knowledgeOf(c, (d) => store.has(d)), canHear };
  }, [settled, remembered, online, stored, store, c]);
}
