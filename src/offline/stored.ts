/** Paths of every file of the app that is on this device now, whichever way it got here. */
export async function storedPaths(): Promise<ReadonlySet<string>> {
  const out = new Set<string>();
  try {
    for (const name of await caches.keys()) {
      if (!name.startsWith('meihua-')) continue;
      for (const r of await (await caches.open(name)).keys()) out.add(new URL(r.url).pathname);
    }
  } catch {
    /* no Cache Storage here: nothing is stored */
  }
  return out;
}
