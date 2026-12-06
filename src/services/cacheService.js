'use strict';

const { config } = require('../config');

class CacheService {
  constructor(defaultTtlMs = config.cacheTtlMs) {
    this.defaultTtlMs = defaultTtlMs;
    this.qcCache = new Map();
    // Zdjecia QC sa niezmienne po wygenerowaniu przez RepsAPI -> przechowujemy je trwale w pamieci procesu
    this.immutablePhotoSets = new Map();
  }

  makeQcKey(platform, productId) {
    return `${String(platform).toLowerCase()}:${String(productId).trim()}`;
  }

  getQc(platform, productId) {
    const key = this.makeQcKey(platform, productId);
    const entry = this.qcCache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.qcCache.delete(key);
      return null;
    }
    return entry.data;
  }

  setQc(platform, productId, data, ttlMs = this.defaultTtlMs) {
    const key = this.makeQcKey(platform, productId);
    this.qcCache.set(key, {
      data,
      expiresAt: Date.now() + Math.max(1000, ttlMs),
    });
    if (data && Array.isArray(data.allPhotos) && data.allPhotos.length > 0) {
      this.immutablePhotoSets.set(key, [...data.allPhotos]);
    }
  }

  getImmutablePhotos(platform, productId) {
    const key = this.makeQcKey(platform, productId);
    return this.immutablePhotoSets.get(key) || null;
  }

  clearGuildOrAll() {
    this.qcCache.clear();
  }
}

const cacheService = new CacheService();

module.exports = {
  CacheService,
  cacheService,
};
