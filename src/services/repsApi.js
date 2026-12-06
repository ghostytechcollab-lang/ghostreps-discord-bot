'use strict';

const { config, validateConfig } = require('../config');
const { logger } = require('../utils/logger');

class RepsApiError extends Error {
  constructor(message, statusCode = null, isRetryable = false) {
    super(message);
    this.name = 'RepsApiError';
    this.statusCode = statusCode;
    this.isRetryable = isRetryable;
  }
}

class RateLimiter {
  constructor(maxRequests, windowMs) {
    this.maxRequests = Math.max(1, maxRequests);
    this.windowMs = Math.max(1000, windowMs);
    this.timestamps = [];
  }

  async acquire() {
    while (true) {
      const now = Date.now();
      this.timestamps = this.timestamps.filter((t) => now - t < this.windowMs);
      if (this.timestamps.length < this.maxRequests) {
        this.timestamps.push(now);
        return;
      }
      const oldest = this.timestamps[0];
      const waitMs = Math.max(50, this.windowMs - (now - oldest) + 25);
      await sleep(waitMs);
    }
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function appendPhotoWidth(photoUrl, width) {
  if (!photoUrl || typeof photoUrl !== 'string') return null;
  const trimmed = photoUrl.trim();
  if (!trimmed) return null;
  const validWidths = [320, 640, 1080, 1600, 2560];
  if (!validWidths.includes(width)) return trimmed;
  const sep = trimmed.includes('?') ? '&' : '?';
  return `${trimmed}${sep}w=${width}`;
}

function swapPhotoFormatToJpg(photoUrl) {
  if (!photoUrl || typeof photoUrl !== 'string') return null;
  return photoUrl.replace(/\.webp(\?|$)/i, '.jpg$1');
}

function normalizeQcResponse(rawJson, fallbackInput = {}) {
  const data = rawJson && typeof rawJson === 'object' ? rawJson : {};
  const rawBatches = Array.isArray(data.batches) ? data.batches : [];

  const batches = rawBatches
    .filter((b) => b && typeof b === 'object')
    .map((b, idx) => {
      const batchPhotos = Array.isArray(b.photos)
        ? b.photos.map((p) => (typeof p === 'string' ? p.trim() : '')).filter(Boolean)
        : [];
      const skuList = [];
      for (const field of ['sku', 'sku_en', 'sku_pl', 'variant', 'variants']) {
        if (Array.isArray(b[field])) {
          for (const item of b[field]) {
            if (typeof item === 'string' && item.trim()) {
              skuList.push(item.trim());
            } else if (item && typeof item === 'object') {
              const label = item.name || item.sku || item.label;
              if (typeof label === 'string' && label.trim()) skuList.push(label.trim());
            }
          }
        } else if (typeof b[field] === 'string' && b[field].trim()) {
          skuList.push(b[field].trim());
        }
      }
      return {
        index: idx,
        date: typeof b.date === 'string' && b.date.trim() ? b.date.trim() : null,
        photos: batchPhotos,
        skus: [...new Set(skuList)],
      };
    });

  const listingPhotos = Array.isArray(data.listing_photos)
    ? data.listing_photos.map((p) => (typeof p === 'string' ? p.trim() : '')).filter(Boolean)
    : [];

  const allPhotos = [];
  const seenPhotoUrls = new Set();
  for (const batch of batches) {
    for (const pUrl of batch.photos) {
      if (!seenPhotoUrls.has(pUrl)) {
        seenPhotoUrls.add(pUrl);
        allPhotos.push({
          url: pUrl,
          date: batch.date,
          batchIndex: batch.index,
          skus: batch.skus,
        });
      }
    }
  }

  const totalPhotos =
    typeof data.total_photos === 'number' && Number.isFinite(data.total_photos)
      ? data.total_photos
      : allPhotos.length;

  const batchCount =
    typeof data.batch_count === 'number' && Number.isFinite(data.batch_count)
      ? data.batch_count
      : batches.length;

  // Wagę zwracamy wyłącznie wtedy, gdy API ją realnie poda (nigdy nie wymyślamy)
  const weight =
    typeof data.weight === 'string' || typeof data.weight === 'number'
      ? String(data.weight).trim()
      : null;

  return {
    platform: data.platform || fallbackInput.platform || 'unknown',
    productId: data.product_id || fallbackInput.productId || 'unknown',
    canonical: data.canonical || fallbackInput.canonicalUrl || null,
    provider: typeof data.provider === 'string' && data.provider.trim() ? data.provider.trim() : null,
    totalPhotos,
    batchCount,
    batches,
    listingPhotos,
    allPhotos,
    weight,
    source: data.source || 'repsapi.pl',
    docs: data.docs || config.docsUrl,
    found: allPhotos.length > 0 || listingPhotos.length > 0 || Boolean(data.provider),
  };
}

class RepsApiClient {
  constructor() {
    this.rateLimiter = new RateLimiter(config.repsApiRateLimitMax, config.repsApiRateLimitWindowMs);
  }

  async fetchQcByUrl(targetUrl, contextInfo = {}) {
    validateConfig({ requireDiscord: false, requireApi: true });

    if (!targetUrl || typeof targetUrl !== 'string') {
      throw new RepsApiError('Brak docelowego URL do zapytania RepsAPI.', 400, false);
    }

    const endpoint = `${config.repsApiBaseUrl}/v1/qc?url=${encodeURIComponent(targetUrl)}`;
    const maxAttempts = config.repsApiMaxRetries + 1;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      await this.rateLimiter.acquire();

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), config.repsApiTimeoutMs);

      try {
        logger.debug('REPSAPI', `Zapytanie do RepsAPI (proba ${attempt}/${maxAttempts})`, {
          platform: contextInfo.platform || null,
          productId: contextInfo.productId || null,
        });

        const response = await fetch(endpoint, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${config.repsApiKey}`,
            Accept: 'application/json',
            'User-Agent': 'RepscoreDiscordBot/1.0',
          },
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        if (response.status === 404) {
          return normalizeQcResponse(
            {
              platform: contextInfo.platform,
              product_id: contextInfo.productId,
              canonical: contextInfo.canonicalUrl || targetUrl,
              batches: [],
              listing_photos: [],
              total_photos: 0,
              batch_count: 0,
            },
            contextInfo
          );
        }

        if (!response.ok) {
          const isRetryable = response.status === 429 || response.status >= 500;
          const errText = await response.text().catch(() => '');
          let apiMsg = `Blad RepsAPI (HTTP ${response.status})`;
          try {
            const parsedErr = JSON.parse(errText);
            if (parsedErr && typeof parsedErr.message === 'string') {
              apiMsg = `RepsAPI (${response.status}): ${parsedErr.message}`;
            } else if (parsedErr && typeof parsedErr.error === 'string') {
              apiMsg = `RepsAPI (${response.status}): ${parsedErr.error}`;
            }
          } catch (_) {
            // Ignoruj blad parsowania tresci bledu
          }

          if (isRetryable && attempt < maxAttempts) {
            const retryAfterHeader = response.headers.get('retry-after');
            const retryAfterMs = retryAfterHeader ? Number(retryAfterHeader) * 1000 : 0;
            const backoffMs = Math.max(
              retryAfterMs || 0,
              config.repsApiRetryBaseMs * Math.pow(2, attempt - 1)
            );
            logger.warn('REPSAPI', `Ponawianie zapytania po bledzie HTTP ${response.status}`, {
              attempt,
              backoffMs,
            });
            await sleep(backoffMs);
            continue;
          }

          throw new RepsApiError(apiMsg, response.status, isRetryable);
        }

        const json = await response.json();
        return normalizeQcResponse(json, contextInfo);
      } catch (err) {
        clearTimeout(timeoutId);

        if (err instanceof RepsApiError) {
          throw err;
        }

        const isAbort = err && err.name === 'AbortError';
        const message = isAbort
          ? `Przekroczono limit czasu oczekiwania na RepsAPI (${config.repsApiTimeoutMs} ms).`
          : `Blad sieci podczas laczenia z RepsAPI: ${err.message || 'nieznany blad'}`;

        if (attempt < maxAttempts) {
          const backoffMs = config.repsApiRetryBaseMs * Math.pow(2, attempt - 1);
          logger.warn('REPSAPI', 'Ponawianie zapytania po bledzie sieci/timeout', {
            attempt,
            backoffMs,
            isAbort,
          });
          await sleep(backoffMs);
          continue;
        }

        throw new RepsApiError(message, null, true);
      }
    }

    throw new RepsApiError('Nie udalo sie uzyskac odpowiedzi z RepsAPI po wyczerpaniu prob.', null, false);
  }
}

const repsApiClient = new RepsApiClient();

module.exports = {
  RepsApiError,
  RepsApiClient,
  repsApiClient,
  normalizeQcResponse,
  appendPhotoWidth,
  swapPhotoFormatToJpg,
};
