// A lane runs its holders one at a time, in arrival order. Waiting is bounded:
// a caller that gives up has sent nothing, so it can safely try again.
export class BusyError extends Error {
  constructor(
    subject,
    reason = "is in use by another operation. Nothing was sent; try again later.",
  ) {
    super(`Busy: ${subject} ${reason}`);
    this.name = "BusyError";
  }
}

export class Lane {
  #held = false;
  #waiters = [];

  get idle() {
    return !this.#held;
  }

  // Resolves to a release function. Rejects with BusyError at the deadline.
  acquire(subject, deadline = Infinity) {
    if (!this.#held) {
      this.#held = true;
      return Promise.resolve(this.#releaseOnce());
    }
    return new Promise((resolve, reject) => {
      const waiter = { resolve, timer: undefined };
      if (Number.isFinite(deadline)) {
        waiter.timer = setTimeout(
          () => {
            this.#waiters.splice(this.#waiters.indexOf(waiter), 1);
            reject(new BusyError(subject));
          },
          Math.max(0, deadline - Date.now()),
        );
      }
      this.#waiters.push(waiter);
    });
  }

  #releaseOnce() {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const next = this.#waiters.shift();
      if (!next) {
        this.#held = false;
        return;
      }
      clearTimeout(next.timer);
      next.resolve(this.#releaseOnce());
    };
  }
}

// One lane per key, kept only while it is in use.
export class LaneMap {
  #lanes = new Map();

  get size() {
    return this.#lanes.size;
  }

  async run(key, subject, deadline, operation) {
    let lane = this.#lanes.get(key);
    if (!lane) {
      lane = new Lane();
      this.#lanes.set(key, lane);
    }
    const release = await lane.acquire(subject, deadline);
    try {
      return await operation();
    } finally {
      release();
      if (lane.idle && this.#lanes.get(key) === lane) this.#lanes.delete(key);
    }
  }
}
