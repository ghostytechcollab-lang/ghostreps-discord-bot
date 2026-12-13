'use strict';

const { config } = require('../config');

class CacheService {
  constructor(defaultTtlMs = config.cacheTtlMs) {
    this.defaultTtlMs = defaultTtlMs;
    this.qcCache = new Map();
    this.convertCache = new Map();
    this.immutablePhotoSets = new Map();
    this.trackingCache = new Map();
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

  getConvert(rawOrCanonicalUrl) {
    const key = String(rawOrCanonicalUrl || '').trim();
    if (!key) return null;
    const entry = this.convertCache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.convertCache.delete(key);
      return null;
    }
    return entry.data;
  }

  setConvert(rawOrCanonicalUrl, data, ttlMs = this.defaultTtlMs) {
    const key = String(rawOrCanonicalUrl || '').trim();
    if (!key) return;
    this.convertCache.set(key, {
      data,
      expiresAt: Date.now() + Math.max(1000, ttlMs),
    });
  }

  getImmutablePhotos(platform, productId) {
    const key = this.makeQcKey(platform, productId);
    return this.immutablePhotoSets.get(key) || null;
  }

getTracking(trackingNumber) {
    const key = String(trackingNumber || '').replace(/\s+/g, '').toUpperCase().trim();
    if (!key) return null;
    const entry = this.trackingCache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.trackingCache.delete(key);
      return null;
    }
    return entry.data;
  }

  setTracking(trackingNumber, data, ttlMs = 5 * 60 * 1000) {
    const key = String(trackingNumber || '').replace(/\s+/g, '').toUpperCase().trim();
    if (!key) return;
    this.trackingCache.set(key, {
      data,
      expiresAt: Date.now() + Math.max(1000, ttlMs),
    });
  }

  clearGuildOrAll() {
    this.qcCache.clear();
    this.convertCache.clear();
    this.trackingCache.clear();
  }
}

const cacheService = new CacheService();

module.exports = {
  CacheService,
  cacheService,
};
