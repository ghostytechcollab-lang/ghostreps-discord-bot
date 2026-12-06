'use strict';

const { config } = require('../config');
const { logger } = require('../utils/logger');

class QueueService {
  constructor(concurrency = config.queueConcurrency, cooldownMs = config.userCooldownMs) {
    this.concurrency = Math.max(1, concurrency);
    this.cooldownMs = Math.max(0, cooldownMs);
    this.activeCount = 0;
    this.queue = [];
    this.userCooldowns = new Map();

    // Okresowe czyszczenie wygaslych cooldownow uzytkownikow
    const cleanupTimer = setInterval(() => {
      const now = Date.now();
      for (const [uid, expiry] of this.userCooldowns.entries()) {
        if (now >= expiry) {
          this.userCooldowns.delete(uid);
        }
      }
    }, 60000);
    if (typeof cleanupTimer.unref === 'function') {
      cleanupTimer.unref();
    }
  }

  checkUserCooldown(guildId, userId) {
    if (!userId || this.cooldownMs <= 0) {
      return { onCooldown: false, remainingMs: 0 };
    }
    const key = `${guildId || 'global'}:${userId}`;
    const expiry = this.userCooldowns.get(key) || 0;
    const now = Date.now();
    if (now < expiry) {
      return { onCooldown: true, remainingMs: expiry - now };
    }
    return { onCooldown: false, remainingMs: 0 };
  }

  touchUserCooldown(guildId, userId) {
    if (!userId || this.cooldownMs <= 0) return;
    const key = `${guildId || 'global'}:${userId}`;
    this.userCooldowns.set(key, Date.now() + this.cooldownMs);
  }

  enqueue(taskFn, label = 'task') {
    return new Promise((resolve, reject) => {
      this.queue.push({ taskFn, label, resolve, reject });
      this._drain();
    });
  }

  _drain() {
    while (this.activeCount < this.concurrency && this.queue.length > 0) {
      const item = this.queue.shift();
      this.activeCount += 1;

      Promise.resolve()
        .then(() => item.taskFn())
        .then(
          (res) => {
            this.activeCount -= 1;
            item.resolve(res);
            this._drain();
          },
          (err) => {
            this.activeCount -= 1;
            logger.warn('QUEUE', `Zadanie kolejki zakonczone bledem: ${item.label}`, { error: err.message });
            item.reject(err);
            this._drain();
          }
        );
    }
  }
}

const queueService = new QueueService();

module.exports = {
  QueueService,
  queueService,
};
