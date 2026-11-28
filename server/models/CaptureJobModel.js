import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';

export function captureProgress(elapsedMs, durationSeconds) {
  const durationMs = Math.max(1, Number(durationSeconds) * 1000);
  const ratio = Math.min(1, Math.max(0, Number(elapsedMs) / durationMs));
  return Math.min(9, 3 + Math.floor(ratio * 7));
}

export function mapAnalysisProgress(progress, origin) {
  const value = Math.min(100, Math.max(0, Number(progress) || 0));
  const base = (origin === 'live' || origin === 'radar') ? 10 : 0;
  return Math.min(99, base + Math.round((value / 100) * (100 - base)));
}

export class JobStore extends EventEmitter {
  #jobs = new Map();

  create({ name, bytes = null, origin, capture = null }) {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const job = {
      id,
      name,
      bytes,
      origin,
      capture,
      status: 'queued',
      progress: 0,
      stage: 'Na fila',
      updatedAt: now,
      createdAt: now
    };
    this.#jobs.set(id, job);
    this.emit(`job:${id}`, job);
    return job;
  }

  get(id) {
    return this.#jobs.get(id) ?? null;
  }

  update(id, patch) {
    const job = this.#jobs.get(id);
    if (!job) return null;
    Object.assign(job, patch, { updatedAt: new Date().toISOString() });
    this.emit(`job:${id}`, job);
    return job;
  }

  hasActiveLiveCapture() {
    return [...this.#jobs.values()].some(
      (job) => ['live', 'monitor', 'radar'].includes(job.origin) && ['queued', 'running'].includes(job.status)
    );
  }

  list() {
    return [...this.#jobs.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
}
