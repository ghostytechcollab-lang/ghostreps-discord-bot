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
  const paramNames = Array.isArray(agent.paramNames) && agent.paramNames.length > 0
    ? agent.paramNames
    : ['url', 'link', 'goodsUrl', 'itemUrl', 'target', 'raw_url'];

  // 1. Sprawdz parametry zapytania wskazujace na oryginalny URL lub ID
  for (const paramName of paramNames) {
    const val = parsed.searchParams.get(paramName);
    if (!val) continue;

    let decoded = val.trim();
    try {
      const once = decodeURIComponent(decoded);
      if (once.startsWith('http://') || once.startsWith('https://')) {
        decoded = once;
      }
    } catch (_) {
      // Zachowaj oryginalna wartosc gdy dekodowanie nie jest potrzebne
    }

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

    // Parametr moze zawierac bezposrednie ID produktu
    const directPid = normalizeProductId(decoded);
    const paramPlatform =
      normalizePlatformKey(parsed.searchParams.get('platform')) ||
      normalizePlatformKey(parsed.searchParams.get('shopType')) ||
      normalizePlatformKey(parsed.searchParams.get('type'));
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

  // 2. Sprawdz opcjonalny wzorzec regex agenta (na sciezce oraz pelnym URL bez schematu)
  if (agent.regexPattern) {
    const check = validateSafeRegex(agent.regexPattern);
    if (check.valid && check.regex) {
      const targetStr = `${parsed.pathname}${parsed.search}`;
      const match = runRegexSafely(check.regex, targetStr) || runRegexSafely(check.regex, parsed.toString());
      if (match) {
        const groups = match.groups || {};
        const rawPlatform = groups.platform || match[1] || null;
        const rawId = groups.id || groups.product_id || match[2] || match[1] || null;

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

        // Gdy regex zwrocil samo ID (np. 10-cyfrowe ID Weidian), sprawdz czy jest parametr platformy
        const fallbackPlatform =
          normalizePlatformKey(parsed.searchParams.get('platform')) ||
          normalizePlatformKey(parsed.searchParams.get('shopType'));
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
    reason: 'Nie udalo sie jednoznacznie wyodrebnic platformy oraz ID produktu z linku agenta (brak zgadywania).',
  };
}

module.exports = {
  hostMatchesDomain,
  findMatchingAgent,
  parseAgentUrl,
};
