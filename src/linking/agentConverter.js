'use strict';

const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { isValidHttpUrl } = require('../utils/validators');

const DEFAULT_AGENT_TEMPLATES = {
  kakobuy: 'https://www.kakobuy.com/item?url={encodedUrl}',
  cnshopper: 'https://www.cnshopper.com/item?url={encodedUrl}',
  ossbuy: 'https://www.ossbuy.com/item?url={encodedUrl}',
  usfans: 'https://www.usfans.com/product/{platform}/{id}',
  hoobuy: 'https://hoobuy.com/product/{platform}/{id}',
  sugargoo: 'https://www.sugargoo.com/#/home/productDetail?productLink={encodedUrl}',
  pandabuy: 'https://www.pandabuy.com/product?url={encodedUrl}',
  lovegobuy: 'https://www.lovegobuy.com/product?id={id}&shop_type={platform}',
  acbuy: 'https://www.acbuy.com/product?id={id}&source={platform}',
  superbuy: 'https://www.superbuy.com/en/page/buy/?url={encodedUrl}',
  basetao: 'https://www.basetao.com/best-taobao-agent-service/products/agent/{platform}/{id}.html',
  cssbuy: 'https://www.cssbuy.com/item-{platform}-{id}.html',
  oopbuy: 'https://oopbuy.com/goods/details?url={encodedUrl}',
};

function buildAgentTargetUrl(agent, qcItem) {
  if (!agent || !qcItem) return null;

  const rawUrl = qcItem.canonicalUrl || qcItem.rawUrl || '';
  const platform = String(qcItem.platform || '').toLowerCase();
  const productId = String(qcItem.productId || '');

  const template =
    (agent.convertTemplate && String(agent.convertTemplate).trim()) ||
    (agent.slug && DEFAULT_AGENT_TEMPLATES[agent.slug]) ||
    null;

  if (!template || !rawUrl) return null;

  const built = template
    .replaceAll('{encodedUrl}', encodeURIComponent(rawUrl))
    .replaceAll('{url}', rawUrl)
    .replaceAll('{id}', encodeURIComponent(productId))
    .replaceAll('{platform}', encodeURIComponent(platform));

  return isValidHttpUrl(built) ? built : null;
}

function buildQcMessageComponents({ activeAgents, qcItem, galleryButton = null }) {
  const rows = [];
  let currentRow = new ActionRowBuilder();

  for (const agent of activeAgents || []) {
    if (!agent || agent.enabled === false) continue;
    if (rows.length >= 4) break;

    const targetUrl = buildAgentTargetUrl(agent, qcItem);
    if (!targetUrl) continue;

    currentRow.addComponents(
      new ButtonBuilder()
        .setLabel(String(agent.name).slice(0, 80))
        .setStyle(ButtonStyle.Link)
        .setURL(targetUrl)
    );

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
  buildQcMessageComponents,
};
