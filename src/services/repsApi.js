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

function normalizeConvertResponse(rawJson, fallbackInput = {}) {
  const data = rawJson && typeof rawJson === 'object' ? rawJson : {};
  const agentsMap = {};
  if (data.agents && typeof data.agents === 'object' && !Array.isArray(data.agents)) {
    for (const [key, val] of Object.entries(data.agents)) {
      if (typeof val === 'string' && /^https?:\/\//i.test(val.trim())) {
        agentsMap[String(key).toLowerCase().trim()] = val.trim();
      }
    }
  }

  return {
    platform: String(data.platform || fallbackInput.platform || 'unknown').toLowerCase(),
    id: String(data.id || data.product_id || fallbackInput.productId || ''),
    canonical:
      typeof data.canonical === 'string' && data.canonical.trim()
        ? data.canonical.trim()
        : fallbackInput.canonicalUrl || fallbackInput.rawUrl || null,
    agents: agentsMap,
    source: data.source || 'repsapi.pl',
    docs: data.docs || config.docsUrl,
  };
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

function normalizeTrackingNumber(raw) {
  if (!raw || typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, '').toUpperCase().trim();
}

function normalizeTrackingResponse(rawJson, fallbackNum = '') {
  const data = rawJson && typeof rawJson === 'object' ? rawJson : {};
  const trackingNumber = normalizeTrackingNumber(data.tracking_number || fallbackNum);
  const rawSummary = data.summary && typeof data.summary === 'object' ? data.summary : null;
  const rawUpdates = Array.isArray(data.updates) ? data.updates : [];

  const updates = rawUpdates
    .filter((u) => u && typeof u === 'object')
    .map((u) => ({
      date: typeof u.date === 'string' ? u.date.trim() : '',
      hour: typeof u.hour === 'string' ? u.hour.trim() : '',
      status: typeof u.status === 'string' ? u.status.trim() : '',
      statusEn: typeof u.status_en === 'string' ? u.status_en.trim() : '',
      statusOriginal: typeof u.status_original === 'string' ? u.status_original.trim() : '',
      stage: typeof u.stage === 'string' ? u.stage.trim() : 'unknown',
      location: typeof u.location === 'string' ? u.location.trim() : '',
      country: typeof u.country === 'string' ? u.country.trim() : '',
    }));

  let estimatedDelivery = null;
  if (rawSummary && rawSummary.estimated_delivery && typeof rawSummary.estimated_delivery === 'object') {
    const ed = rawSummary.estimated_delivery;
    estimatedDelivery = {
      from: typeof ed.from === 'string' ? ed.from.trim() : null,
      to: typeof ed.to === 'string' ? ed.to.trim() : null,
      basedOn: typeof ed.based_on === 'number' && Number.isFinite(ed.based_on) ? ed.based_on : null,
      fromStage: typeof ed.from_stage === 'string' ? ed.from_stage.trim() : null,
      slowerThanUsual: Boolean(ed.slower_than_usual),
    };
  }

  const summary = rawSummary
    ? {
        stage: typeof rawSummary.stage === 'string' ? rawSummary.stage.trim() : 'unknown',
        status: typeof rawSummary.status === 'string' ? rawSummary.status.trim() : '',
        statusEn: typeof rawSummary.status_en === 'string' ? rawSummary.status_en.trim() : '',
        delivered: Boolean(rawSummary.delivered),
        lastUpdate: typeof rawSummary.last_update === 'string' ? rawSummary.last_update.trim() : '',
        originCountry: typeof rawSummary.origin_country === 'string' ? rawSummary.origin_country.trim() : '',
        destinationCountry:
          typeof rawSummary.destination_country === 'string' ? rawSummary.destination_country.trim() : '',
        carrier: typeof rawSummary.carrier === 'string' && rawSummary.carrier.trim() ? rawSummary.carrier.trim() : null,
        carrierTrackingNumber:
          typeof rawSummary.carrier_tracking_number === 'string' && rawSummary.carrier_tracking_number.trim()
            ? rawSummary.carrier_tracking_number.trim()
            : null,
        estimatedDelivery,
      }
    : null;

  const count =
    typeof data.count === 'number' && Number.isFinite(data.count) ? data.count : updates.length;

  return {
    trackingNumber,
    count,
    summary,
    updates,
    found: !data.notFound && (count > 0 || Boolean(summary && (summary.status || summary.statusEn))),
    source: data.source || 'repsapi.pl',
    attribution: data.attribution || 'Data provided by repsapi.pl',
    docs: data.docs || config.docsUrl,
  };
}

class RepsApiClient {
  constructor() {
    this.rateLimiter = new RateLimiter(config.repsApiRateLimitMax, config.repsApiRateLimitWindowMs);
  }

  async _requestJson(endpoint, contextInfo = {}, allow404 = false) {
    validateConfig({ requireDiscord: false, requireApi: true });
    const maxAttempts = config.repsApiMaxRetries + 1;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      await this.rateLimiter.acquire();

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), config.repsApiTimeoutMs);

      try {
        logger.debug('REPSAPI', `Zapytanie do RepsAPI (proba ${attempt}/${maxAttempts})`, {
          endpointPath: endpoint.split('?')[0],
          platform: contextInfo.platform || null,
          productId: contextInfo.productId || null,
        });

        const response = await fetch(endpoint, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${config.repsApiKey}`,
            Accept: 'application/json',
            'User-Agent': 'RepscoreDiscordBot/1.2',
          },
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        if (response.status === 404 && allow404) {
          return { notFound: true };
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
          } catch (_) {}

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

        return await response.json();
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

  /**
   * REPSAPI.pl Link Converter: GET /v1/convert?url=...
   */
  async convertUrl(targetUrl, contextInfo = {}) {
    if (!targetUrl || typeof targetUrl !== 'string') {
      throw new RepsApiError('Brak docelowego URL do konwersji w RepsAPI.', 400, false);
    }
    const endpoint = `${config.repsApiBaseUrl}/v1/convert?url=${encodeURIComponent(targetUrl)}`;
    const json = await this._requestJson(endpoint, contextInfo, false);
    return normalizeConvertResponse(json, { ...contextInfo, rawUrl: targetUrl });
  }

  /**
   * REPSAPI.pl QC Lookup: GET /v1/qc?url=...
   */
  async fetchQcByUrl(targetUrl, contextInfo = {}) {
    if (!targetUrl || typeof targetUrl !== 'string') {
      throw new RepsApiError('Brak docelowego URL do zapytania RepsAPI.', 400, false);
    }

    const endpoint = `${config.repsApiBaseUrl}/v1/qc?url=${encodeURIComponent(targetUrl)}`;
    const json = await this._requestJson(endpoint, contextInfo, true);

    if (json && json.notFound) {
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

    return normalizeQcResponse(json, contextInfo);
  }

  /**
   * REPSAPI.pl Parcel Tracking: GET /v1/tracking?num=...
   */
  async fetchTrackingByNumber(rawTrackingNum) {
    const cleanNum = normalizeTrackingNumber(rawTrackingNum);
    if (!cleanNum || cleanNum.length < 4 || cleanNum.length > 64) {
      throw new RepsApiError('Podaj poprawny numer przesylki (4–64 znakow).', 400, false);
    }

    const endpoint = `${config.repsApiBaseUrl}/v1/tracking?num=${encodeURIComponent(cleanNum)}`;
    const json = await this._requestJson(endpoint, { platform: 'tracking', productId: cleanNum }, true);

    if (json && json.notFound) {
      return normalizeTrackingResponse({ tracking_number: cleanNum, count: 0, updates: [], notFound: true }, cleanNum);
    }

    return normalizeTrackingResponse(json, cleanNum);
  }
}

const repsApiClient = new RepsApiClient();

module.exports = {
  RepsApiError,
  RepsApiClient,
  repsApiClient,
  normalizeConvertResponse,
  normalizeTrackingNumber,
  normalizeTrackingResponse,
  normalizeQcResponse,
  appendPhotoWidth,
  swapPhotoFormatToJpg,
};
