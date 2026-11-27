/**
 * Offline-first progress updates.
 *
 * A field update is written to the device queue first, then pushed to the
 * server with a client-generated idempotency key. The server answers
 * accepted / duplicate / conflict — a conflict is never silently overwritten,
 * it is surfaced to the member and the leader.
 */
import { api } from './api';

const KEY = 'unnati.queue.v1';
const listeners = new Set<() => void>();

export type QueueItem = {
  client_uuid: string;
  allocation_id: number;
  order_id: number;
  order_code?: string;
  task_name?: string;
  completed_qty: number;
  status: string;
  expected_completion?: string | null;
  exception_type?: string | null;
  exception_note?: string | null;
  created_at: string;
  state: 'pending' | 'synced' | 'error' | 'conflict';
  message?: string;
};

export function uuid() {
  if (crypto?.randomUUID) return crypto.randomUUID();
  return `q-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function listQueue(): QueueItem[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '[]');
  } catch {
    return [];
  }
}

function write(items: QueueItem[]) {
  localStorage.setItem(KEY, JSON.stringify(items.slice(-80)));
  listeners.forEach((fn) => fn());
}

export function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function enqueue(item: Omit<QueueItem, 'created_at' | 'state'>) {
  const items = listQueue();
  items.push({ ...item, created_at: new Date().toISOString(), state: 'pending' });
  write(items);
}

export function pendingCount() {
  return listQueue().filter((i) => i.state === 'pending').length;
}

export function clearSynced() {
  write(listQueue().filter((i) => i.state === 'pending' || i.state === 'error' || i.state === 'conflict'));
}

let syncing = false;

export async function syncQueue(): Promise<{ synced: number; conflicts: number; errors: number }> {
  if (syncing) return { synced: 0, conflicts: 0, errors: 0 };
  const items = listQueue().filter((i) => i.state === 'pending');
  if (!items.length) return { synced: 0, conflicts: 0, errors: 0 };
  syncing = true;
  let synced = 0;
  let conflicts = 0;
  let errors = 0;
  try {
    const res = await api<{ results: any[] }>('/sync/progress', {
      method: 'POST',
      body: items.map((i) => ({
        allocation_id: i.allocation_id,
        completed_qty: i.completed_qty,
        status: i.status,
        expected_completion: i.expected_completion,
        exception_type: i.exception_type,
        exception_note: i.exception_note,
        client_uuid: i.client_uuid,
        device_ts: i.created_at,
      })),
    });
    const byId = new Map(res.results.map((r: any) => [r.client_uuid, r]));
    const updated = listQueue().map((item) => {
      const result = byId.get(item.client_uuid) as any;
      if (!result) return item;
      if (result.outcome === 'conflict') {
        conflicts += 1;
        return { ...item, state: 'conflict' as const, message: result.message };
      }
      if (result.outcome === 'accepted' || result.outcome === 'duplicate') {
        synced += 1;
        return { ...item, state: 'synced' as const, message: result.message };
      }
      errors += 1;
      return { ...item, state: 'error' as const, message: result.message };
    });
    write(updated);
  } catch (err: any) {
    errors = items.length;
    write(
      listQueue().map((i) =>
        i.state === 'pending' ? { ...i, message: 'Still offline — will retry automatically.' } : i,
      ),
    );
  } finally {
    syncing = false;
    listeners.forEach((fn) => fn());
  }
  return { synced, conflicts, errors };
}

export async function queueOrSend(payload: Omit<QueueItem, 'created_at' | 'state' | 'client_uuid'> & { client_uuid?: string }) {
  const item = {
    ...payload,
    client_uuid: payload.client_uuid || uuid(),
  } as Omit<QueueItem, 'created_at' | 'state'>;
  enqueue(item);
  if (navigator.onLine) {
    const outcome = await syncQueue();
    return outcome;
  }
  return { synced: 0, conflicts: 0, errors: 0 };
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    syncQueue();
  });
  setInterval(() => {
    if (navigator.onLine && pendingCount() > 0) syncQueue();
  }, 30000);
}
