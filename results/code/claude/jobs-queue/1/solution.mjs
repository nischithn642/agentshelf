export function createQueue(worker, { concurrency = 1, retries = 0 } = {}) {
  if (typeof worker !== 'function') {
    throw new TypeError('worker must be a function');
  }
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new RangeError('concurrency must be a positive integer');
  }
  if (!Number.isInteger(retries) || retries < 0) {
    throw new RangeError('retries must be a non-negative integer');
  }

  const pending = [];
  let running = 0;
  let idleWaiters = [];

  function settleIdle() {
    if (running === 0 && pending.length === 0 && idleWaiters.length > 0) {
      const waiters = idleWaiters;
      idleWaiters = [];
      for (const resolve of waiters) resolve();
    }
  }

  async function run(job) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await worker(job, attempt);
      } catch (err) {
        if (attempt >= retries) throw err;
      }
    }
  }

  function pump() {
    while (running < concurrency && pending.length > 0) {
      const { job, resolve } = pending.shift();
      running++;
      run(job)
        .then(
          (value) => resolve({ status: 'fulfilled', value }),
          (reason) => resolve({ status: 'rejected', reason }),
        )
        .finally(() => {
          running--;
          pump();
          settleIdle();
        });
    }
  }

  // Resolves with a settled-style result; never rejects, so an unobserved
  // failure can't surface as an unhandled rejection.
  function add(job) {
    return new Promise((resolve) => {
      pending.push({ job, resolve });
      pump();
    });
  }

  function idle() {
    return new Promise((resolve) => {
      idleWaiters.push(resolve);
      settleIdle();
    });
  }

  return { add, idle };
}
