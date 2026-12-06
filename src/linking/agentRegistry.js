'use strict';

const {
  extractDirectPlatformInfo,
  normalizePlatformKey,
  normalizeProductId,
  buildCanonicalUrl,
} = require('./platforms');
const { validateSafeRegex, runRegexSafely } = require('../utils/validators');

function hostMatchesDomain(hostname, domain) {
  const h = String(hostname || '').toLowerCase().trim();
  const d = String(domain || '').toLowerCase().trim();
  if (!h || !d) return false;
  return h === d || h.endsWith(`.${d}`);
}

function findMatchingAgent(parsedUrl, agents) {
  if (!parsedUrl || !parsedUrl.hostname || !Array.isArray(agents)) return null;
  for (const agent of agents) {
    if (agent.enabled === false) continue;
    const domains = Array.isArray(agent.domains) ? agent.domains : [];
    if (domains.some((d) => hostMatchesDomain(parsedUrl.hostname, d))) {
      return agent;
    }
  }
  return null;
}

function decodeRepeatedly(value, maxDepth = 3) {
  let current = String(value || '').trim();
  for (let i = 0; i < maxDepth; i += 1) {
    try {
      const next = decodeURIComponent(current);
      if (next === current) break;
      current = next;
    } catch (_) {
      break;
    }
  }
  return current;
}

function parseAgentUrl(rawUrl, agents) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch (_) {
    return null;
  }

  const agent = findMatchingAgent(parsed, agents);
  if (!agent) {
    return null;
  }

  // Bot NIGDY nie wykonuje zapytan HTTP do linkow uzytkownikow ani domen agentow (ochrona SSRF).
  const paramNames =
    Array.isArray(agent.paramNames) && agent.paramNames.length > 0
      ? agent.paramNames
      : ['url', 'link', 'goodsUrl', 'itemUrl', 'target', 'raw_url'];

  const searchSources = [parsed.searchParams];
  if (parsed.hash && parsed.hash.includes('?')) {
    const hashQuery = parsed.hash.slice(parsed.hash.indexOf('?') + 1);
    searchSources.push(new URLSearchParams(hashQuery));
  }

  for (const sp of searchSources) {
    for (const paramName of paramNames) {
      const val = sp.get(paramName);
      if (!val) continue;

      const decoded = decodeRepeatedly(val, 3);
      if (decoded.startsWith('http://') || decoded.startsWith('https://')) {
        const direct = extractDirectPlatformInfo(decoded);
        if (direct && direct.platform && direct.productId) {
          return {
            matched: true,
            agentName: agent.name,
            isCustom: Boolean(agent.isCustom),
            platform: direct.platform,
            productId: direct.productId,
            canonicalUrl: direct.canonicalUrl,
            extractedFrom: `param:${paramName}`,
          };
        }
      }

      const directPid = normalizeProductId(decoded);
      const paramPlatform =
        normalizePlatformKey(sp.get('platform')) ||
        normalizePlatformKey(sp.get('shopType')) ||
        normalizePlatformKey(sp.get('shop_type')) ||
        normalizePlatformKey(sp.get('source')) ||
        normalizePlatformKey(sp.get('type'));
      if (directPid && paramPlatform) {
        return {
          matched: true,
          agentName: agent.name,
          isCustom: Boolean(agent.isCustom),
          platform: paramPlatform,
          productId: directPid,
          canonicalUrl: buildCanonicalUrl(paramPlatform, directPid),
          extractedFrom: `param:${paramName}+platform`,
        };
      }
    }
  }

  if (agent.regexPattern) {
    const check = validateSafeRegex(agent.regexPattern);
    if (check.valid && check.regex) {
      const targetStr = `${parsed.pathname}${parsed.search}${parsed.hash}`;
      const match = runRegexSafely(check.regex, targetStr) || runRegexSafely(check.regex, parsed.toString());
      if (match) {
        const groups = match.groups || {};
        const rawPlatform = groups.platform || (match.length >= 3 ? match[1] : null);
        const rawId = groups.id || groups.product_id || (match.length >= 3 ? match[2] : match[1]);

        const normPlatform = normalizePlatformKey(rawPlatform);
        const normId = normalizeProductId(rawId);

        if (normPlatform && normId) {
          return {
            matched: true,
            agentName: agent.name,
            isCustom: Boolean(agent.isCustom),
            platform: normPlatform,
            productId: normId,
            canonicalUrl: buildCanonicalUrl(normPlatform, normId),
            extractedFrom: 'regex',
          };
        }

        const fallbackPlatform =
          normalizePlatformKey(parsed.searchParams.get('platform')) ||
          normalizePlatformKey(parsed.searchParams.get('shopType')) ||
          normalizePlatformKey(parsed.searchParams.get('shop_type')) ||
          normalizePlatformKey(parsed.searchParams.get('source'));
        const singleId = normalizeProductId(groups.id || match[1] || null);
        if (fallbackPlatform && singleId) {
          return {
            matched: true,
            agentName: agent.name,
            isCustom: Boolean(agent.isCustom),
            platform: fallbackPlatform,
            productId: singleId,
            canonicalUrl: buildCanonicalUrl(fallbackPlatform, singleId),
            extractedFrom: 'regex+platform_param',
          };
        }
      }
    }
  }

  return {
    matched: true,
    agentName: agent.name,
    isCustom: Boolean(agent.isCustom),
    platform: null,
    productId: null,
    canonicalUrl: null,
    reason:
      'Domena agenta zostala dopasowana, ale w linku nie znaleziono parametru URL ani grupy regex (?<platform>...) i (?<id>...).',
  };
}

module.exports = {
  hostMatchesDomain,
  findMatchingAgent,
  parseAgentUrl,
};
