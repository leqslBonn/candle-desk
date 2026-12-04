import { type Operation, type StateSnapshot, type StateValue, validOperation } from './state-schema';

const cacheKey = 'candle-desk.snapshot.v1';
const queuePrefix = 'candle-desk.operation.v1.';
const batchSize = 50;
type SyncState = 'local' | 'syncing' | 'synced' | 'pending';
type Pending = Operation & { at: number; owner?: string };

export class DeskState {
  private snapshot?: StateSnapshot;
  private readonly queue = new Map<string, Pending>();
  private readonly listeners = new Set<() => void>();
  private syncing = false;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private lastAt = 0;
  status: SyncState = 'local';

  constructor() {
    this.readCache();
    window.addEventListener('storage', (event) => {
      if (event.key === null || event.key === cacheKey || event.key.startsWith(queuePrefix)) {
        this.readCache();
        this.notify();
      }
    });
    window.addEventListener('online', () => void this.sync());
    window.addEventListener('offline', () => this.setStatus('pending'));
    window.addEventListener('storage', ({ key }) => {
      if (key === cacheKey) this.readCache();
      if (key === cacheKey || key?.startsWith(queuePrefix)) this.notify();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void this.sync();
    });
    setInterval(() => {
      if (document.visibilityState === 'visible') void this.sync();
    }, 10_000);
  }

  items() {
    const merged = { ...this.snapshot?.items };
    for (const op of this.pending()) {
      if (op.value === null) delete merged[op.key];
      else merged[op.key] = op.value;
    }
    return merged;
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener);
  }

  write(key: string, value: StateValue | null) {
    const at = Math.max(Date.now(), this.lastAt + 1);
    const op: Pending = { key, value, at, id: crypto.randomUUID(), owner: this.snapshot?.owner };
    if (!validOperation(op)) return;
    this.lastAt = at;
    this.queue.set(op.id, op);
    try { localStorage.setItem(queuePrefix + op.id, JSON.stringify(op)); } catch { /* Keep in memory. */ }
    this.setStatus('pending');
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => void this.sync(), 300);
  }

  async sync() {
    if (this.syncing || !navigator.onLine) return;
    this.syncing = true;
    try {
      let fetched = false;
      if (!this.snapshot) {
        const snapshot = await this.request();
        if (!snapshot) return;
        this.save(snapshot);
        fetched = true;
      }
      const pending = this.pending().slice(0, batchSize);
      if (pending.length) {
        this.setStatus('syncing');
      }
      const snapshot = fetched && !pending.length ? this.snapshot : await this.request(pending);
      if (!snapshot) return;
      this.save(snapshot);
      for (const op of pending) {
        this.queue.delete(op.id);
        try { localStorage.removeItem(queuePrefix + op.id); } catch { /* The server deduplicates retries. */ }
      }
      this.setStatus(this.pending().length ? 'pending' : 'synced');
      if (this.status === 'pending') this.retryTimer = setTimeout(() => void this.sync(), 300);
    } catch {
      this.setStatus('pending');
    } finally {
      this.syncing = false;
    }
  }

  private async request(operations: Operation[] = []) {
    const response = await fetch('/api/state', {
      method: operations.length ? 'POST' : 'GET',
      cache: 'no-store',
      signal: AbortSignal.timeout(7_000),
      headers: operations.length ? { 'Content-Type': 'application/json' } : undefined,
      body: operations.length ? JSON.stringify({ owner: this.snapshot?.owner, operations }) : undefined,
    });
    if (response.status === 409) {
      this.save(undefined);
      this.retryTimer = setTimeout(() => void this.sync(), 300);
      return;
    }
    if (response.status === 404 || response.status === 401
        || (response.ok && !response.headers.get('Content-Type')?.includes('application/json'))) {
      this.setStatus('local');
      return;
    }
    if (!response.ok) throw new Error(`Sync HTTP ${response.status}`);
    const snapshot = await response.json() as StateSnapshot;
    if (!snapshot.owner || !snapshot.items) throw new Error('Invalid sync response');
    return snapshot;
  }

  private pending() {
    const queued = new Map(this.queue);
    try {
      for (let index = 0; index < localStorage.length; index++) {
        const key = localStorage.key(index);
        if (!key?.startsWith(queuePrefix)) continue;
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const pending: unknown = JSON.parse(raw);
        if (validOperation(pending)) queued.set(pending.id, pending as Pending);
      }
    } catch { /* Preserve the in-memory queue. */ }
    return [...queued.values()]
      .filter((op) => !op.owner || op.owner === this.snapshot?.owner)
      .sort((first, second) => first.at - second.at || first.id.localeCompare(second.id));
  }

  private readCache() {
    try {
      const raw = localStorage.getItem(cacheKey);
      this.snapshot = raw ? JSON.parse(raw) as StateSnapshot : undefined;
    } catch { /* Preserve the in-memory snapshot. */ }
  }

  private save(snapshot: StateSnapshot | undefined) {
    this.snapshot = snapshot;
    try {
      if (snapshot) localStorage.setItem(cacheKey, JSON.stringify(snapshot));
      else localStorage.removeItem(cacheKey);
    } catch { /* Preserve the in-memory snapshot. */ }
  }

  private setStatus(status: SyncState) {
    this.status = status;
    this.notify();
  }

  private notify() {
    for (const listener of this.listeners) listener();
  }
}
