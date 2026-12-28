import { ALL_DOMAINS, DOMAINS, domainOf, type Domain } from './domains';
import { ContentError, FIELD_FILE, PARTS, loadFile, reviewOf, type Content, type Fetcher, type PartKey, type Raw } from './store';

export type DomainStatus = 'idle' | 'loading' | 'ready' | 'error';
type Part = Partial<Content>;

/** Two quiet retries for a shaky connection, then the page offers "try again". */
const PAUSES = [350, 1100];

/**
 * Loads content by domain. Requests are shared (two pages asking for the same file make one request),
 * each file is validated on its own, and a failed file is forgotten so that a retry really retries.
 * `snapshot` changes identity when a domain arrives, which is what React needs to re-render.
 */
export class ContentStore {
  #requests = new Map<PartKey, Promise<void>>();
  #parts = new Map<PartKey, Part>();
  #errors = new Map<Domain, ContentError>();
  #domains = new Map<Domain, Promise<void>>();
  #listeners = new Set<() => void>();
  #snapshot: Content;

  constructor(
    private base: string = import.meta.env.BASE_URL,
    private fetcher: Fetcher = (u) => fetch(u),
    private pauses: number[] = PAUSES,
  ) {
    this.#snapshot = this.#compose();
  }

  get snapshot(): Content {
    return this.#snapshot;
  }

  subscribe = (fn: () => void) => {
    this.#listeners.add(fn);
    return () => {
      this.#listeners.delete(fn);
    };
  };

  getSnapshot = () => this.#snapshot;

  has(domain: Domain): boolean {
    return DOMAINS[domain].every((f) => this.#parts.has(f));
  }

  error(domain: Domain): ContentError | null {
    return this.#errors.get(domain) ?? null;
  }

  status(domain: Domain): DomainStatus {
    if (this.has(domain)) return 'ready';
    if (this.#errors.has(domain)) return 'error';
    return this.#domains.has(domain) ? 'loading' : 'idle';
  }

  /** Resolves when the domain can be read. Calling it again is free; after a failure it tries again. */
  load(domain: Domain): Promise<void> {
    const running = this.#domains.get(domain);
    if (running) return running;
    this.#errors.delete(domain);
    const p = Promise.all(DOMAINS[domain].map((f) => this.#file(f))).then(
      () => this.#publish(),
      (e: unknown) => {
        this.#domains.delete(domain);
        this.#errors.set(domain, e instanceof ContentError ? e : new ContentError(domain, 'network', String(e)));
        this.#publish();
        throw this.#errors.get(domain);
      },
    );
    this.#domains.set(domain, p);
    // Callers may only watch the status; an unobserved failure must not become an unhandled rejection.
    p.catch(() => {});
    return p;
  }

  async loadAll(domains: Domain[] = ALL_DOMAINS): Promise<Content> {
    await Promise.all(domains.map((d) => this.load(d)));
    return this.#snapshot;
  }

  #file(key: PartKey): Promise<void> {
    let p = this.#requests.get(key);
    if (!p) {
      p = loadFile(key, this.base, this.fetcher, this.pauses).then(
        (raw) => {
          this.#parts.set(key, (PARTS[key] as (r: Raw[PartKey]) => Part)(raw));
        },
        (e: unknown) => {
          this.#requests.delete(key);
          throw e;
        },
      );
      this.#requests.set(key, p);
    }
    return p;
  }

  #publish() {
    this.#snapshot = this.#compose();
    this.#listeners.forEach((l) => l());
  }

  /**
   * An object with every Content field. Reading one that has not arrived starts its domain and throws the
   * promise, so React shows the nearest loading state instead of a broken page.
   */
  #compose(): Content {
    const view = {} as Content;
    for (const [field, file] of Object.entries(FIELD_FILE) as [Exclude<keyof Content, 'review'>, PartKey][]) {
      const part = this.#parts.get(file);
      if (part) Object.defineProperty(view, field, { value: part[field], enumerable: true });
      else
        Object.defineProperty(view, field, {
          // Hidden from Object.keys, so that inspecting the object (dev tools, test output) loads nothing.
          enumerable: false,
          get: () => {
            // An older object, read after the file came. React does that while developing, to say what changed between two renders.
            const late = this.#parts.get(file);
            if (late) return late[field];
            const domain = domainOf(file);
            throw this.#errors.get(domain) ?? this.load(domain);
          },
        });
    }
    let review: Content['review'] | undefined;
    Object.defineProperty(view, 'review', {
      enumerable: true,
      get: () => (review ??= ALL_DOMAINS.every((d) => this.has(d)) ? reviewOf(view, view.version.audio ?? { total: 0, verified: 0 }) : []),
    });
    return view;
  }
}
