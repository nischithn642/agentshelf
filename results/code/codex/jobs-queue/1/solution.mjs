export function createQueue(worker, { concurrency = 1, retries = 0 } = {}) {
  if (typeof worker !== 'function') {
    throw new TypeError('worker must be a function');
  }
  if (!Number.isSafeInteger(concurrency) || concurrency < 1) {
    throw new RangeError('concurrency must be a positive safe integer');
  }
  if (!Number.isSafeInteger(retries) || retries < 0) {
    throw new RangeError('retries must be a non-negative safe integer');
  }

  let pending = [];
  let head = 0;
  let active = 0;
  const waiters = new Set();

  async function run(job) {
    try {
      for (let attempt = 0; ; attempt += 1) {
        try {
          await Promise.resolve().then(() => worker(job));
          return;
        } catch {
          if (attempt === retries) return;
        }
      }
    } finally {
      active -= 1;
      pump();
    }
  }

  function pump() {
    while (active < concurrency && head < pending.length) {
      const job = pending[head];
      pending[head] = undefined;
      head += 1;
      active += 1;
      void run(job);
    }

    if (head === pending.length) {
      pending = [];
      head = 0;
      if (active === 0) {
        for (const resolve of waiters) resolve();
        waiters.clear();
      }
    }
  }

  function add(job) {
    pending.push(job);
    pump();
  }

  async function idle() {
    if (active === 0 && head === pending.length) return;
    await new Promise((resolve) => waiters.add(resolve));
  }

  return { add, idle };
}
