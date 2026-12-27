import PQueue from 'p-queue';
export function createQueue(worker, { concurrency, retries }) {
  const q = new PQueue({ concurrency });
  return {
    add: (job) => { q.add(async () => { for (let i = 0; i <= retries; i++) { try { return await worker(job); } catch { /* try again */ } } }).catch(() => {}); },
    idle: () => q.onIdle(),
  };
}
