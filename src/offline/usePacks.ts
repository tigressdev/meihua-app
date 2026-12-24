import { useEffect, useState, useSyncExternalStore } from 'react';
import { packManager, type PackView } from './packManager';
import { loadPackList } from './packs';

type State = 'loading' | 'ready' | 'none' | 'unsupported';

let opening: Promise<State> | null = null;
/** Reads the list once per visit; a failure is asked again next time. */
function openPacks(): Promise<State> {
  const m = packManager();
  if (!m.supported) return Promise.resolve('unsupported');
  return (opening ??= loadPackList()
    .then(async (list): Promise<State> => {
      if (!list) return 'none';
      await m.open(list);
      return 'ready';
    })
    .catch((): State => 'none')
    .then((s) => {
      if (s === 'none') opening = null;
      return s;
    }));
}

/** The packs and where each one stands, live. */
export function usePacks(): { state: State; views: PackView[] } {
  const m = packManager();
  const views = useSyncExternalStore(m.subscribe, m.getSnapshot, m.getSnapshot);
  const [state, setState] = useState<State>(views.length ? 'ready' : 'loading');
  useEffect(() => {
    let alive = true;
    void openPacks().then((s) => alive && setState(s));
    return () => {
      alive = false;
    };
  }, []);
  return { state, views };
}
