/** Byte ranges for audio kept on the device. Safari asks for ranges and refuses to play without a 206. */
export interface ByteRange {
  start: number;
  /** Inclusive, as in the header. */
  end: number;
}

/** One range of a `Range` header. Null: no usable range, send everything. Several ranges count as none. */
export function parseRange(header: string | null | undefined, size: number): ByteRange | 'unsatisfiable' | null {
  const m = /^\s*bytes\s*=\s*(\d*)\s*-\s*(\d*)\s*$/i.exec(header ?? '');
  if (!m || (!m[1] && !m[2])) return null;
  if (!m[1]) {
    const last = Number(m[2]);
    return last === 0 || size === 0 ? 'unsatisfiable' : { start: Math.max(0, size - last), end: size - 1 };
  }
  const start = Number(m[1]);
  const end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (m[2] && Number(m[2]) < start) return null;
  return start >= size ? 'unsatisfiable' : { start, end };
}

const copyHeaders = (from: Response) => {
  const h = new Headers();
  for (const name of ['content-type', 'etag', 'last-modified', 'cache-control', 'x-meihua-hash']) {
    const v = from.headers.get(name);
    if (v) h.set(name, v);
  }
  h.set('accept-ranges', 'bytes');
  return h;
};

/** Answers a request for (part of) a file from its complete stored response. */
export async function answerFrom(full: Response, req: { method: string; range: string | null }): Promise<Response> {
  const headers = copyHeaders(full);
  const body = await full.arrayBuffer();
  const range = parseRange(req.range, body.byteLength);
  if (range === 'unsatisfiable') {
    headers.set('content-range', `bytes */${body.byteLength}`);
    return new Response(null, { status: 416, statusText: 'Range Not Satisfiable', headers });
  }
  const part = range ? body.slice(range.start, range.end + 1) : body;
  headers.set('content-length', String(part.byteLength));
  if (range) headers.set('content-range', `bytes ${range.start}-${range.end}/${body.byteLength}`);
  return new Response(req.method === 'HEAD' ? null : part, range ? { status: 206, statusText: 'Partial Content', headers } : { status: 200, headers });
}
