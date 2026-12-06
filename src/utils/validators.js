'use strict';

const { config } = require('../config');

function isValidHttpUrl(raw) {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (trimmed.length > 2048) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch (_) {
    return false;
  }
}

function isValidHexColor(value) {
  if (!value || typeof value !== 'string') return false;
  const cleaned = value.trim();
  return /^#?[0-9a-fA-F]{6}$/.test(cleaned);
}

function normalizeHexColor(value, fallback = config.defaultEmbedColor) {
  if (!isValidHexColor(value)) return fallback;
  const cleaned = value.trim();
  return cleaned.startsWith('#') ? cleaned.toUpperCase() : `#${cleaned.toUpperCase()}`;
}

/**
 * Waliduje emoji Discorda (<:name:id> lub <a:name:id>) lub pojedyncze emoji Unicode.
 */
function parseButtonEmoji(rawEmoji) {
  if (!rawEmoji || typeof rawEmoji !== 'string') return null;
  const trimmed = rawEmoji.trim();
  if (!trimmed) return null;

  const customMatch = trimmed.match(/^<(a?):([a-zA-Z0-9_]{2,32}):([0-9]{15,22})>$/);
  if (customMatch) {
    return {
      animated: Boolean(customMatch[1]),
      name: customMatch[2],
      id: customMatch[3],
      formatted: trimmed,
    };
  }

  // Tylko samo ID emoji (17-20 cyfr)
  if (/^[0-9]{17,20}$/.test(trimmed)) {
    return {
      animated: false,
      name: 'logo',
      id: trimmed,
      formatted: `<:logo:${trimmed}>`,
    };
  }

  // Proste emoji Unicode (bez tagow HTML/JS i bez dlugich ciagow tekstowych)
  if (trimmed.length <= 16 && !/[<>\s"']/.test(trimmed)) {
    return {
      name: trimmed,
      formatted: trimmed,
    };
  }

  return null;
}

function parseDomainList(rawInput) {
  if (!rawInput || typeof rawInput !== 'string') {
    return { valid: false, domains: [], error: 'Lista domen jest pusta.' };
  }
  const parts = rawInput
    .split(/[\n,;\s]+/)
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
    .map((item) => item.replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/\.+$/, ''));

  if (parts.length === 0) {
    return { valid: false, domains: [], error: 'Podaj co najmniej jedna poprawna domene.' };
  }
  if (parts.length > 15) {
    return { valid: false, domains: [], error: 'Maksymalnie 15 domen dla jednego agenta.' };
  }

  const domainRegex = /^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
  const unique = [];
  for (const d of parts) {
    if (!domainRegex.test(d)) {
      return { valid: false, domains: [], error: `Niepoprawna domena: ${d}` };
    }
    if (!unique.includes(d)) {
      unique.push(d);
    }
  }

  return { valid: true, domains: unique, error: null };
}

function parseParamNames(rawInput) {
  if (!rawInput || typeof rawInput !== 'string' || !rawInput.trim()) {
    return { valid: true, params: ['url', 'link', 'goodsUrl', 'itemUrl', 'target', 'raw_url'], error: null };
  }
  const parts = rawInput
    .split(/[\n,;\s]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length > 12) {
    return { valid: false, params: [], error: 'Maksymalnie 12 nazw parametrow.' };
  }

  const paramRegex = /^[a-zA-Z0-9_-]{1,40}$/;
  const unique = [];
  for (const p of parts) {
    if (!paramRegex.test(p)) {
      return { valid: false, params: [], error: `Niepoprawna nazwa parametru: ${p}` };
    }
    if (!unique.includes(p)) {
      unique.push(p);
    }
  }
  return { valid: true, params: unique, error: null };
}

function validateSafeRegex(pattern) {
  if (!pattern || typeof pattern !== 'string' || !pattern.trim()) {
    return { valid: true, regex: null, error: null };
  }
  const trimmed = pattern.trim();
  if (trimmed.length > 240) {
    return { valid: false, regex: null, error: 'Wzorzec regex jest zbyt dlugi (max 240 znakow).' };
  }

  const nestedQuantifierRisk = /(\([^()]*[+*?{][^()]*\))[+*?{]|([+*?])\s*\2|(\([^()]*\|[^()]*\))[+*?{]/;
  if (nestedQuantifierRisk.test(trimmed)) {
    return {
      valid: false,
      regex: null,
      error: 'Wzorzec regex moze powodowac nadmierne obciazenie (potencjalny ReDoS). Uprosc wyrazenie.',
    };
  }

  try {
    const regex = new RegExp(trimmed, 'i');
    return { valid: true, regex, error: null };
  } catch (err) {
    return { valid: false, regex: null, error: `Bledny wzorzec regex: ${err.message}` };
  }
}

function validateConvertTemplate(rawTemplate) {
  if (!rawTemplate || typeof rawTemplate !== 'string' || !rawTemplate.trim()) {
    return { valid: true, template: null, error: null };
  }
  const trimmed = rawTemplate.trim();
  if (trimmed.length > 500) {
    return { valid: false, template: null, error: 'Szablon linku agenta jest zbyt dlugi (max 500 znakow).' };
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    return { valid: false, template: null, error: 'Szablon linku agenta musi zaczynac sie od https:// lub http://.' };
  }
  const sampleTest = trimmed
    .replaceAll('{encodedUrl}', encodeURIComponent('https://weidian.com/item.html?itemID=7779617259'))
    .replaceAll('{url}', 'https://weidian.com/item.html?itemID=7779617259')
    .replaceAll('{id}', '7779617259')
    .replaceAll('{platform}', 'weidian');

  if (!isValidHttpUrl(sampleTest)) {
    return { valid: false, template: null, error: 'Szablon linku po podstawieniu danych nie tworzy poprawnego adresu URL.' };
  }
  return { valid: true, template: trimmed, error: null };
}

function runRegexSafely(regex, input, maxInputLength = 1024) {
  if (!regex || typeof input !== 'string') return null;
  const bounded = input.length > maxInputLength ? input.slice(0, maxInputLength) : input;
  try {
    return regex.exec(bounded);
  } catch (_) {
    return null;
  }
}

function validateAgentInput({ name, domainsRaw, paramsRaw, regexRaw, convertTemplateRaw }) {
  const cleanName = typeof name === 'string' ? name.trim() : '';
  if (cleanName.length < 2 || cleanName.length > 40) {
    return { valid: false, error: 'Nazwa agenta musi miec od 2 do 40 znakow.' };
  }
  if (!/^[a-zA-Z0-9._\- ]+$/.test(cleanName)) {
    return { valid: false, error: 'Nazwa agenta zawiera niedozwolone znaki.' };
  }

  const domCheck = parseDomainList(domainsRaw);
  if (!domCheck.valid) {
    return { valid: false, error: domCheck.error };
  }

  const paramCheck = parseParamNames(paramsRaw);
  if (!paramCheck.valid) {
    return { valid: false, error: paramCheck.error };
  }

  const regexCheck = validateSafeRegex(regexRaw);
  if (!regexCheck.valid) {
    return { valid: false, error: regexCheck.error };
  }

  const tplCheck = validateConvertTemplate(convertTemplateRaw);
  if (!tplCheck.valid) {
    return { valid: false, error: tplCheck.error };
  }

  const defaultTemplate = `https://${domCheck.domains[0]}/item?url={encodedUrl}`;

  return {
    valid: true,
    data: {
      name: cleanName,
      domains: domCheck.domains,
      paramNames: paramCheck.params,
      regexPattern: regexRaw && regexRaw.trim() ? regexRaw.trim() : null,
      convertTemplate: tplCheck.template || defaultTemplate,
    },
  };
}

module.exports = {
  isValidHttpUrl,
  isValidHexColor,
  normalizeHexColor,
  parseButtonEmoji,
  parseDomainList,
  parseParamNames,
  validateSafeRegex,
  validateConvertTemplate,
  runRegexSafely,
  validateAgentInput,
};
