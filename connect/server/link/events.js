'use strict';

const CAPACITY = 5000;
const BATCH = 100;

// Events wait here for the next sync; the batch in flight stays as is until the site answers it.
class EventBuffer {
  constructor(prefix) {
    this.prefix = prefix;
    this.counter = 0;
    this.waiting = [];
    this.inFlight = null;
    this.dropped = 0;
  }

  add(type, identity, name, data = {}, id = undefined) {
    const event = { type, id: id ?? `${this.prefix}-${++this.counter}`, at: Math.floor(Date.now() / 1000), data };
    if (identity) event.identity = identity;
    if (name) event.name = name;
    this.waiting.push(event);
    if (this.waiting.length > CAPACITY) {
      this.dropped += this.waiting.length - CAPACITY;
      this.waiting.splice(0, this.waiting.length - CAPACITY);
    }
    return event;
  }

  batch() {
    if (!this.inFlight) this.inFlight = this.waiting.splice(0, BATCH);
    return this.inFlight;
  }

  confirm() {
    this.inFlight = null;
  }

  get size() {
    return this.waiting.length + (this.inFlight?.length ?? 0);
  }
}

module.exports = { EventBuffer };
