import { type Operation, type StateSnapshot, type StateValue, validOperation } from './state-schema';

const cacheKey = 'candle-desk.snapshot.v1';
const queuePrefix = 'candle-desk.operation.v1.';
const signOutKey = 'candle-wolf.sign-out.v1';
const batchSize = 50;
const batchBytes = 60_000;
type SyncState = 'local' | 'syncing' | 'synced' | 'pending';
type Pending = Operation & { at: number; owner?: string };

export class DeskState {
  private account = decodeURIComponent(document.querySelector<HTMLMetaElement>('meta[name="candle-account"]')?.content ?? '') || undefined;
  private readonly hostedAccount = Boolean(this.account);
  private snapshot?: StateSnapshot;
  private readonly queue = new Map<string, Pending>();
  private readonly listeners = new Set<() => void>();
  private syncing = false;
  private sessionGeneration = 0;
  private signedOut = false;
  // Set after the server says there is no signed-in owner; background syncs stop until a sync succeeds.
  private guest = false;
  private readonly sessionEvents = typeof BroadcastChannel === 'function' ? new BroadcastChannel(signOutKey) : undefined;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private retryNotBefore = 0;
  private lastAt = 0;
  status: SyncState = 'local';

  constructor() {
    this.readCache();
    this.sessionEvents?.addEventListener('message', () => this.finishSignOut());
    window.addEventListener('storage', (event) => {
      if (event.key === signOutKey && event.newValue) {
        this.finishSignOut();
        return;
      }
      if (this.signedOut) return;
      if (event.key === null || event.key === cacheKey || event.key.startsWith(queuePrefix)) {
        if (event.key === cacheKey && event.newValue && this.account) {
          try {
            const incoming: StateSnapshot = JSON.parse(event.newValue);
            if (incoming.owner && incoming.owner !== this.account) {
              this.sessionGeneration++;
              this.account = undefined;
              this.snapshot = undefined;
              this.notify();
              location.reload();
              return;
            }
          } catch { /* Verify the active account on the next sync. */ }
        }
        this.readCache();
        this.notify();
      }
    });
    window.addEventListener('online', () => this.autoSync());
    window.addEventListener('offline', () => this.setStatus('pending'));
    window.addEventListener('pageshow', (event) => { if (event.persisted) location.reload(); });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' || (this.account && this.pending().length)) this.autoSync();
    });
    setInterval(() => {
      if (document.visibilityState === 'visible') this.autoSync();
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

  get owner() { return this.account; }
  get loggedOut() { return this.signedOut; }

  clearAccount() {
    this.sessionGeneration++;
    this.account = undefined;
    this.save(undefined);
    this.setStatus('local');
  }

  signOut() {
    this.sessionEvents?.postMessage('signed-out');
    try { localStorage.setItem(signOutKey, crypto.randomUUID()); } catch { /* BroadcastChannel also notifies active tabs. */ }
    this.finishSignOut();
  }

  private finishSignOut() {
    if (this.signedOut) return;
    this.signedOut = true;
    clearTimeout(this.retryTimer);
    this.queue.forEach((op, id) => { if (op.owner) this.queue.delete(id); });
    try {
      // Only discard cloud-account operations. Existing guest drawings and favorites belong to the local workspace.
      for (let index = localStorage.length - 1; index >= 0; index--) {
        const key = localStorage.key(index);
        if (!key?.startsWith(queuePrefix)) continue;
        try {
          if (!JSON.parse(localStorage.getItem(key) ?? 'null')?.owner) continue;
        } catch { /* Discard unreadable queue entries as well. */ }
        localStorage.removeItem(key);
      }
    } catch { /* The in-memory state can still be cleared when storage is unavailable. */ }
    this.clearAccount();
    location.reload();
  }

  write(key: string, value: StateValue | null) {
    if (this.signedOut || (this.hostedAccount && !this.account)) return;
    const at = Math.max(Date.now(), this.lastAt + 1);
    const op: Pending = { key, value, at, id: crypto.randomUUID(), owner: this.account };
    if (!validOperation(op)) return;
    this.lastAt = at;
    this.queue.set(op.id, op);
    try { localStorage.setItem(queuePrefix + op.id, JSON.stringify(op)); } catch { /* Keep in memory. */ }
    this.setStatus('pending');
    this.scheduleSync();
  }

  private autoSync() {
    if (!this.guest) void this.sync();
  }

  private scheduleSync() {
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => this.autoSync(), Math.max(300, this.retryNotBefore - Date.now()));
  }

  async sync() {
    if (this.signedOut || this.syncing || !navigator.onLine || Date.now() < this.retryNotBefore) return;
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
      const size = (operations: Operation[]) => new TextEncoder().encode(this.requestBody(operations)).length;
      while (pending.length > 1 && size(pending) > batchBytes) pending.length = Math.ceil(pending.length / 2);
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
      if (this.status === 'pending') this.scheduleSync();
    } catch {
      this.setStatus('pending');
    } finally {
      this.syncing = false;
    }
  }

  private requestBody(operations: Operation[]) {
    return JSON.stringify({
      owner: this.snapshot?.owner,
      operations: operations.map(({ id, key, value }) => ({ id, key, value })),
    });
  }

  private async request(operations: Operation[] = []) {
    const generation = this.sessionGeneration;
    const response = await fetch('/api/state', {
      method: operations.length ? 'POST' : 'GET',
      cache: 'no-store',
      signal: AbortSignal.timeout(7_000),
      keepalive: operations.length > 0,
      headers: operations.length ? { 'Content-Type': 'application/json' } : undefined,
      body: operations.length ? this.requestBody(operations) : undefined,
    });
    if (generation !== this.sessionGeneration) return;
    if (response.status === 409) {
      this.clearAccount();
      this.scheduleSync();
      return;
    }
    if (response.status === 429) {
      const wait = Number(response.headers.get('Retry-After'));
      const seconds = Number.isFinite(wait) && wait > 0 ? Math.min(wait, 60) : 10;
      this.retryNotBefore = Date.now() + seconds * 1_000;
      this.setStatus('pending');
      this.scheduleSync();
      return;
    }
    if (response.status === 401 && this.account && !this.hostedAccount) {
      this.signOut();
      return;
    }
    if (response.status === 404 || response.status === 401
        || (response.ok && !response.headers.get('Content-Type')?.includes('application/json'))) {
      this.guest = true;
      this.clearAccount();
      return;
    }
    if (!response.ok) throw new Error(`Sync HTTP ${response.status}`);
    const snapshot = await response.json() as StateSnapshot;
    if (generation !== this.sessionGeneration) return;
    if (!snapshot.owner || !snapshot.items) throw new Error('Invalid sync response');
    this.guest = false;
    return snapshot;
  }

  private pending() {
    if (this.hostedAccount && !this.account) return [];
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
      .filter((op) => op.owner === this.account)
      .sort((first, second) => first.at - second.at || first.id.localeCompare(second.id));
  }

  private readCache() {
    try {
      const raw = localStorage.getItem(cacheKey);
      const snapshot = raw ? JSON.parse(raw) as StateSnapshot : undefined;
      if (snapshot?.owner === this.account) this.snapshot = snapshot;
    } catch { /* Preserve the in-memory snapshot. */ }
  }

  private save(snapshot: StateSnapshot | undefined) {
    this.snapshot = snapshot;
    if (snapshot) this.account = snapshot.owner;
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
