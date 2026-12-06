'use strict';

const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { isValidHttpUrl, normalizeHexColor, parseButtonEmoji } = require('../utils/validators');

const DEFAULT_AGENT_TEMPLATES = {
  kakobuy: 'https://item2.kakobuy.com/pages/goods-detail/goods-detail?url={encodedUrl}',
  acbuy: 'https://www.acbuy.com/product?id={id}&source={platform}',
  mulebuy: 'https://mulebuy.com/product/?id={id}&platform={platform}',
  oopbuy: 'https://www.oopbuy.com/product/2/{id}',
  usfans: 'https://usfans.com/product/3/{id}',
  litbuy: 'https://www.litbuy.com/product?url={encodedUrl}',
  cnshopper: 'https://www.cnshopper.com/item?url={encodedUrl}',
  ootdbuy: 'https://www.ootdbuy.com/goods/details?id={id}&channel={platform}',
  ponybuy: 'https://www.ponybuy.com/products/{platform}/{id}',
  superbuy: 'https://www.superbuy.com/en/page/buy/?url={encodedUrl}',
  sugargoo: 'https://www.sugargoo.com/#/home/productDetail?productLink={encodedUrl}',
  loongbuy: 'https://www.loongbuy.com/product-details?url={encodedUrl}',
  cssbuy: 'https://www.cssbuy.com/item-{platform}-{id}.html',
  gtbuy: 'https://www.gtbuy.com/product?url={encodedUrl}',
  wheebuy: 'https://www.wheebuy.com/product?url={encodedUrl}',
  hipobuy: 'https://www.hipobuy.com/product/{platform}/{id}',
  zentbuy: 'https://www.zentbuy.com/product?url={encodedUrl}',
  uidbuy: 'https://www.uidbuy.com/product?url={encodedUrl}',
  orientdig: 'https://orientdig.com/product/?shop_type={platform}&id={id}',
  joyagoo: 'https://joyagoo.com/product/?shop_type={platform}&id={id}',
  lovegobuy: 'https://www.lovegobuy.com/product?id={id}&shop_type={platform}',
  itaobuy: 'https://www.itaobuy.com/product?url={encodedUrl}',
  fishgoo: 'https://www.fishgoo.com/product?url={encodedUrl}',
  lolobuy: 'https://www.lolobuy.com/product?url={encodedUrl}',
  hubbuycn: 'https://www.hubbuycn.com/product?url={encodedUrl}',
};

function buildAgentTargetUrl(agent, item, convertedAgentsMap = null) {
  if (!agent || !item) return null;

  const slug = String(agent.slug || '').toLowerCase().trim();
  const rawUrl = item.canonicalUrl || item.canonical || item.rawUrl || '';

  // Wymuszenie docelowego formatu item2.kakobuy.com/pages/goods-detail/goods-detail?url=... dla KakoBuy
  if (slug === 'kakobuy' && rawUrl) {
    return `https://item2.kakobuy.com/pages/goods-detail/goods-detail?url=${encodeURIComponent(rawUrl)}`;
  }

  // 1. Jesli REPSAPI /v1/convert zwrocilo bezposredni link dla tego agenta, uzyj go w pierwszej kolejnosci
  if (convertedAgentsMap && slug && convertedAgentsMap[slug] && isValidHttpUrl(convertedAgentsMap[slug])) {
    return convertedAgentsMap[slug];
  }
  const platform = String(item.platform || '').toLowerCase();
  const productId = String(item.productId || item.id || '');

  const template =
    (agent.convertTemplate && String(agent.convertTemplate).trim()) ||
    (slug && DEFAULT_AGENT_TEMPLATES[slug]) ||
    null;

  if (!template || !rawUrl) return null;

  const built = template
    .replaceAll('{encodedUrl}', encodeURIComponent(rawUrl))
    .replaceAll('{url}', rawUrl)
    .replaceAll('{id}', encodeURIComponent(productId))
    .replaceAll('{platform}', encodeURIComponent(platform));

  return isValidHttpUrl(built) ? built : null;
}

/**
 * Buduje link do Repscore.eu z przekazanym adresem produktu:
 * https://www.repscore.eu/?url=<encodedUrl>
 */
function buildRepscoreQcUrl(canonicalOrRawUrl, baseUrl = 'https://www.repscore.eu') {
  const cleanBase = String(baseUrl || 'https://www.repscore.eu').trim().replace(/\/+$/, '');
  const target = String(canonicalOrRawUrl || '').trim();
  if (!target) return cleanBase;
  return `${cleanBase}/?url=${encodeURIComponent(target)}`;
}

/**
 * Buduje embed Link Convertera zgodny z ukladem ze zrzutu ekranu (bez naglowka "Wybierz agenta").
 */
function buildLinkConverterEmbed(guildCfg, convertResult) {
  const color = normalizeHexColor(guildCfg.converter_color || '#09090B', '#09090B');
  const headerName = (guildCfg.converter_brand_name || 'Repscore.eu · Link Converter').trim().slice(0, 256);
  const description = (
    guildCfg.converter_description || 'Otwórz produkt u wybranego agenta lub sprawdź jego zdjęcia QC.'
  )
    .trim()
    .slice(0, 4096);
  const footerText = (guildCfg.converter_footer || 'Repscore.eu · Linki zakupowe').trim().slice(0, 2048);

  const embed = new EmbedBuilder()
    .setColor(color)
    .setDescription(description)
    .setFooter({ text: footerText });

  if (headerName) {
    const authorOpts = { name: headerName };
    if (guildCfg.embed_icon_url && isValidHttpUrl(guildCfg.embed_icon_url)) {
      authorOpts.iconURL = guildCfg.embed_icon_url;
    }
    embed.setAuthor(authorOpts);
  }

  return embed;
}

/**
 * Buduje wiersze przyciskow dla Link Convertera:
 * - po max 2 przyciski agentow w wierszu (ButtonStyle.Link) z opcjonalnym logo/emoji
 * - na dole przycisk linkowy "🔍 Sprawdź QC" kierujacy na https://www.repscore.eu/?url=...
 */
function buildLinkConverterComponents({ activeAgents, convertResult, qcFinderCfg }) {
  const rows = [];
  let currentRow = new ActionRowBuilder();

  const canonicalOrRaw = convertResult.canonical || convertResult.rawUrl || '';
  const itemContext = {
    platform: convertResult.platform,
    productId: convertResult.id,
    canonicalUrl: canonicalOrRaw,
    rawUrl: convertResult.rawUrl || canonicalOrRaw,
  };

  for (const agent of activeAgents || []) {
    if (!agent || agent.enabled === false) continue;
    // Zostaw 5. wiersz dla przycisku "Sprawdź QC"
    if (rows.length >= 4) break;

    const targetUrl = buildAgentTargetUrl(agent, itemContext, convertResult.agents || null);
    if (!targetUrl) continue;

    const btn = new ButtonBuilder()
      .setLabel(String(agent.name).slice(0, 80))
      .setStyle(ButtonStyle.Link)
      .setURL(targetUrl);

    if (agent.logoEmoji) {
      const parsedEmoji = parseButtonEmoji(agent.logoEmoji);
      if (parsedEmoji) {
        btn.setEmoji(parsedEmoji.id ? { id: parsedEmoji.id, name: parsedEmoji.name, animated: parsedEmoji.animated } : parsedEmoji.name);
      }
    }

    currentRow.addComponents(btn);

    if (currentRow.components.length === 2) {
      rows.push(currentRow);
      currentRow = new ActionRowBuilder();
    }
  }

  if (currentRow.components.length > 0 && rows.length < 4) {
    rows.push(currentRow);
  }

  // Przycisk "Sprawdź QC" na dole przenoszacy na https://www.repscore.eu/?url=...
  const qcUrl = buildRepscoreQcUrl(
    canonicalOrRaw,
    (qcFinderCfg && qcFinderCfg.target_base_url) || 'https://www.repscore.eu'
  );
  if (isValidHttpUrl(qcUrl) && rows.length < 5) {
    const qcBtn = new ButtonBuilder()
      .setLabel(String((qcFinderCfg && qcFinderCfg.button_label) || 'Sprawdź QC').slice(0, 80))
      .setStyle(ButtonStyle.Link)
      .setURL(qcUrl);

    const qcEmojiRaw = (qcFinderCfg && qcFinderCfg.logo_emoji) || '🔍';
    const parsedQcEmoji = parseButtonEmoji(qcEmojiRaw);
    if (parsedQcEmoji) {
      qcBtn.setEmoji(
        parsedQcEmoji.id
          ? { id: parsedQcEmoji.id, name: parsedQcEmoji.name, animated: parsedQcEmoji.animated }
          : parsedQcEmoji.name
      );
    }

    rows.push(new ActionRowBuilder().addComponents(qcBtn));
  }

  return rows;
}

/**
 * Buduje wiersze przyciskow pod embedem QC Finder (przyciski agentow + przycisk otwarcia galerii QC).
 */
function buildQcMessageComponents({ activeAgents, qcItem, galleryButton = null }) {
  const rows = [];
  let currentRow = new ActionRowBuilder();

  for (const agent of activeAgents || []) {
    if (!agent || agent.enabled === false) continue;
    if (rows.length >= 4) break;

    const targetUrl = buildAgentTargetUrl(agent, qcItem, null);
    if (!targetUrl) continue;

    const btn = new ButtonBuilder()
      .setLabel(String(agent.name).slice(0, 80))
      .setStyle(ButtonStyle.Link)
      .setURL(targetUrl);

    if (agent.logoEmoji) {
      const parsedEmoji = parseButtonEmoji(agent.logoEmoji);
      if (parsedEmoji) {
        btn.setEmoji(parsedEmoji.id ? { id: parsedEmoji.id, name: parsedEmoji.name, animated: parsedEmoji.animated } : parsedEmoji.name);
      }
    }

    currentRow.addComponents(btn);

    if (currentRow.components.length === 2) {
      rows.push(currentRow);
      currentRow = new ActionRowBuilder();
    }
  }

  if (currentRow.components.length > 0 && rows.length < 4) {
    rows.push(currentRow);
  }

  if (galleryButton && rows.length < 5) {
    rows.push(new ActionRowBuilder().addComponents(galleryButton));
  }

  return rows;
}

module.exports = {
  DEFAULT_AGENT_TEMPLATES,
  buildAgentTargetUrl,
  buildRepscoreQcUrl,
  buildLinkConverterEmbed,
  buildLinkConverterComponents,
  buildQcMessageComponents,
};
