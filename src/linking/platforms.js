'use strict';

const PLATFORMS = {
  weidian: {
    key: 'weidian',
    label: 'Weidian',
    hosts: ['weidian.com', 'www.weidian.com', 'm.weidian.com', 'koudai.com', 'www.koudai.com', 'h5.weidian.com'],
  },
  taobao: {
    key: 'taobao',
    label: 'Taobao',
    hosts: [
      'item.taobao.com',
      'm.intl.taobao.com',
      'world.taobao.com',
      'taobao.com',
      'www.taobao.com',
      'detail.tmall.com',
      'detail.m.tmall.com',
      'tmall.com',
      'www.tmall.com',
    ],
  },
  '1688': {
    key: '1688',
    label: '1688',
    hosts: ['detail.1688.com', 'm.1688.com', '1688.com', 'www.1688.com'],
  },
};

const SHORTENER_HOSTS = [
  'bit.ly',
  'tinyurl.com',
  't.co',
  'goo.gl',
  'ow.ly',
  'rb.gy',
  'cutt.ly',
  'is.gd',
  'v.kuaishou.com',
  'vm.tiktok.com',
  'e.tb.cn',
  'm.tb.cn',
];

function normalizeProductId(rawId) {
  if (!rawId || typeof rawId !== 'string') return null;
  const cleaned = rawId.trim().replace(/^["']+|["']+$/g, '');
  if (!/^[a-zA-Z0-9_-]{3,40}$/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

function normalizePlatformKey(rawPlatform) {
  if (!rawPlatform || typeof rawPlatform !== 'string') return null;
  const lower = rawPlatform.trim().toLowerCase();
  if (lower === 'weidian' || lower === 'wd') return 'weidian';
  if (lower === 'taobao' || lower === 'tb' || lower === 'tmall') return 'taobao';
  if (lower === '1688' || lower === 'alibaba') return '1688';
  return null;
}

function buildCanonicalUrl(platform, productId) {
  const pid = normalizeProductId(productId);
  if (!pid) return null;
  if (platform === 'weidian') {
    return `https://weidian.com/item.html?itemID=${pid}`;
  }
  if (platform === 'taobao') {
    return `https://item.taobao.com/item.htm?id=${pid}`;
  }
  if (platform === '1688') {
    return `https://detail.1688.com/offer/${pid}.html`;
  }
  return null;
}

function isShortenerUrl(parsedUrl) {
  if (!parsedUrl || !parsedUrl.hostname) return false;
  const host = parsedUrl.hostname.toLowerCase();
  return SHORTENER_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}

function extractDirectPlatformInfo(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch (_) {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  if (isShortenerUrl(parsed)) {
    return {
      isShortUrl: true,
      url: parsed.toString(),
      host: parsed.hostname.toLowerCase(),
    };
  }

  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname || '';
  const searchParams = parsed.searchParams;

  // Weidian
  if (PLATFORMS.weidian.hosts.some((h) => host === h || host.endsWith(`.${h}`))) {
    const fromQuery =
      searchParams.get('itemID') ||
      searchParams.get('itemId') ||
      searchParams.get('itemid') ||
      searchParams.get('id');
    const fromPath =
      pathname.match(/\/item\/([a-zA-Z0-9_-]{3,40})/i)?.[1] ||
      pathname.match(/\/([0-9]{5,20})(?:\.html)?$/i)?.[1];
    const pid = normalizeProductId(fromQuery || fromPath);
    if (pid) {
      return {
        platform: 'weidian',
        productId: pid,
        canonicalUrl: buildCanonicalUrl('weidian', pid),
        sourceType: 'direct',
      };
    }
  }

  // Taobao / Tmall
  if (PLATFORMS.taobao.hosts.some((h) => host === h || host.endsWith(`.${h}`))) {
    const fromQuery = searchParams.get('id') || searchParams.get('itemId') || searchParams.get('item_id');
    const fromPath =
      pathname.match(/\/item\/([0-9]{5,25})\.htm/i)?.[1] ||
      pathname.match(/\/i([0-9]{5,25})\.htm/i)?.[1] ||
      pathname.match(/\/([0-9]{6,25})(?:\.htm)?$/i)?.[1];
    const pid = normalizeProductId(fromQuery || fromPath);
    if (pid) {
      return {
        platform: 'taobao',
        productId: pid,
        canonicalUrl: buildCanonicalUrl('taobao', pid),
        sourceType: 'direct',
      };
    }
  }

  // 1688
  if (PLATFORMS['1688'].hosts.some((h) => host === h || host.endsWith(`.${h}`))) {
    const fromPath =
      pathname.match(/\/offer\/([0-9]{5,25})\.html/i)?.[1] ||
      pathname.match(/\/([0-9]{6,25})\.html/i)?.[1];
    const fromQuery = searchParams.get('offerId') || searchParams.get('id') || searchParams.get('itemid');
    const pid = normalizeProductId(fromPath || fromQuery);
    if (pid) {
      return {
        platform: '1688',
        productId: pid,
        canonicalUrl: buildCanonicalUrl('1688', pid),
        sourceType: 'direct',
      };
    }
  }

  return null;
}

module.exports = {
  PLATFORMS,
  SHORTENER_HOSTS,
  normalizeProductId,
  normalizePlatformKey,
  buildCanonicalUrl,
  isShortenerUrl,
  extractDirectPlatformInfo,
};
