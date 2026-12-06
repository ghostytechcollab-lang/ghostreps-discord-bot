'use strict';

const { extractDirectPlatformInfo } = require('./platforms');
const { parseAgentUrl } = require('./agentRegistry');

const URL_REGEX = /<?(https?:\/\/[^\s<>]+)>?/gi;

function cleanTrailingPunctuation(raw) {
  let str = String(raw || '').trim();
  // Usuwaj typowe znaki interpunkcyjne na koncu linku w wiadomosciach Discord
  while (str.length > 0 && /[.,!?;:)\]]$/.test(str)) {
    const last = str[str.length - 1];
    // Jesli w URL sa nawiasy otwierajace, zostaw domykajacy
    if (last === ')' && str.includes('(')) {
      break;
    }
    str = str.slice(0, -1);
  }
  return str;
}

function extractUrlsFromText(text) {
  if (!text || typeof text !== 'string') return [];
  const found = [];
  let match;
  URL_REGEX.lastIndex = 0;
  while ((match = URL_REGEX.exec(text)) !== null) {
    const cleaned = cleanTrailingPunctuation(match[1]);
    if (cleaned) {
      found.push(cleaned);
    }
  }
  return found;
}

function parseMessageLinks(text, activeAgents = []) {
  const urls = extractUrlsFromText(text);
  const resolvedItems = [];
  const unresolvedItems = [];
  const seenKeys = new Set();

  for (const rawUrl of urls) {
    const agentRes = parseAgentUrl(rawUrl, activeAgents);
    if (agentRes && agentRes.matched) {
      if (agentRes.platform && agentRes.productId) {
        const dedupeKey = `${agentRes.platform}:${agentRes.productId}`;
        if (!seenKeys.has(dedupeKey)) {
          seenKeys.add(dedupeKey);
          resolvedItems.push({
            rawUrl,
            platform: agentRes.platform,
            productId: agentRes.productId,
            canonicalUrl: agentRes.canonicalUrl,
            agentName: agentRes.agentName,
            sourceType: 'agent',
          });
        }
      } else {
        unresolvedItems.push({
          rawUrl,
          agentName: agentRes.agentName,
          reason: agentRes.reason,
          type: 'agent_unparsed',
        });
      }
      continue;
    }

    const direct = extractDirectPlatformInfo(rawUrl);
    if (direct && direct.isShortUrl) {
      unresolvedItems.push({
        rawUrl,
        host: direct.host,
        type: 'short_url',
        reason: 'Skracane linki nie sa automatycznie rozwijane ze wzgledow bezpieczenstwa (SSRF). Podaj pelny link lub link z agenta.',
      });
      continue;
    }

    if (direct && direct.platform && direct.productId) {
      const dedupeKey = `${direct.platform}:${direct.productId}`;
      if (!seenKeys.has(dedupeKey)) {
        seenKeys.add(dedupeKey);
        resolvedItems.push({
          rawUrl,
          platform: direct.platform,
          productId: direct.productId,
          canonicalUrl: direct.canonicalUrl,
          agentName: null,
          sourceType: 'direct',
        });
      }
    }
  }

  return {
    totalUrls: urls.length,
    resolvedItems,
    unresolvedItems,
  };
}

module.exports = {
  extractUrlsFromText,
  parseMessageLinks,
};
