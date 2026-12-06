'use strict';

const { logger } = require('../utils/logger');

const BUILTIN_AGENT_PRESETS = [
  {
    slug: 'kakobuy',
    name: 'KakoBuy',
    domains: ['kakobuy.com', 'www.kakobuy.com', 'm.kakobuy.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.kakobuy.com/item?url={encodedUrl}',
    description: 'Preset KakoBuy',
    defaultEnabled: 1,
  },
  {
    slug: 'cnshopper',
    name: 'CNShopper',
    domains: ['cnshopper.com', 'www.cnshopper.com', 'm.cnshopper.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.cnshopper.com/item?url={encodedUrl}',
    description: 'Preset CNShopper',
    defaultEnabled: 1,
  },
  {
    slug: 'ossbuy',
    name: 'OSSBuy',
    domains: ['ossbuy.com', 'www.ossbuy.com', 'm.ossbuy.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.ossbuy.com/item?url={encodedUrl}',
    description: 'Preset OSSBuy',
    defaultEnabled: 1,
  },
  {
    slug: 'usfans',
    name: 'USFans',
    domains: ['usfans.com', 'www.usfans.com', 'm.usfans.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.usfans.com/product/{platform}/{id}',
    description: 'Preset USFans',
    defaultEnabled: 1,
  },
  {
    slug: 'hoobuy',
    name: 'Hoobuy',
    domains: ['hoobuy.com', 'www.hoobuy.com', 'm.hoobuy.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://hoobuy.com/product/{platform}/{id}',
    description: 'Preset Hoobuy',
    defaultEnabled: 0,
  },
  {
    slug: 'sugargoo',
    name: 'Sugargoo',
    domains: ['sugargoo.com', 'www.sugargoo.com', 'm.sugargoo.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.sugargoo.com/#/home/productDetail?productLink={encodedUrl}',
    description: 'Preset Sugargoo',
    defaultEnabled: 0,
  },
  {
    slug: 'pandabuy',
    name: 'Pandabuy',
    domains: ['pandabuy.com', 'www.pandabuy.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:product|item)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.pandabuy.com/product?url={encodedUrl}',
    description: 'Preset Pandabuy',
    defaultEnabled: 0,
  },
  {
    slug: 'lovegobuy',
    name: 'LoveGoBuy',
    domains: ['lovegobuy.com', 'www.lovegobuy.com', 'm.lovegobuy.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.lovegobuy.com/product?id={id}&shop_type={platform}',
    description: 'Preset LoveGoBuy',
    defaultEnabled: 0,
  },
  {
    slug: 'acbuy',
    name: 'ACBuy',
    domains: ['acbuy.com', 'www.acbuy.com', 'm.acbuy.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.acbuy.com/product?id={id}&source={platform}',
    description: 'Preset ACBuy',
    defaultEnabled: 0,
  },
  {
    slug: 'superbuy',
    name: 'Superbuy',
    domains: ['superbuy.com', 'www.superbuy.com', 'm.superbuy.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.superbuy.com/en/page/buy/?url={encodedUrl}',
    description: 'Preset Superbuy',
    defaultEnabled: 0,
  },
  {
    slug: 'basetao',
    name: 'Basetao',
    domains: ['basetao.com', 'www.basetao.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.basetao.com/best-taobao-agent-service/products/agent/{platform}/{id}.html',
    description: 'Preset Basetao',
    defaultEnabled: 0,
  },
  {
    slug: 'cssbuy',
    name: 'CSSBuy',
    domains: ['cssbuy.com', 'www.cssbuy.com', 'm.cssbuy.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.cssbuy.com/item-{platform}-{id}.html',
    description: 'Preset CSSBuy',
    defaultEnabled: 0,
  },
  {
    slug: 'oopbuy',
    name: 'Oopbuy',
    domains: ['oopbuy.com', 'www.oopbuy.com', 'm.oopbuy.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://oopbuy.com/goods/details?url={encodedUrl}',
    description: 'Preset Oopbuy',
    defaultEnabled: 0,
  },
];

const MIGRATIONS = [
  {
    version: 1,
    name: 'initial_schema_and_presets',
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS guild_configs (
          guild_id TEXT PRIMARY KEY,
          bot_enabled INTEGER NOT NULL DEFAULT 1,
          auto_detect INTEGER NOT NULL DEFAULT 1,
          auto_send_photos INTEGER NOT NULL DEFAULT 1,
          auto_publish INTEGER NOT NULL DEFAULT 1,
          language TEXT NOT NULL DEFAULT 'pl',
          duplicate_ttl_hours INTEGER NOT NULL DEFAULT 24,
          embed_color TEXT NOT NULL DEFAULT '#2563EB',
          embed_title TEXT NOT NULL DEFAULT 'Product {{product_id}}',
          embed_author TEXT NOT NULL DEFAULT 'Repscore.eu',
          embed_footer TEXT NOT NULL DEFAULT 'Repscore.eu — QC Search Engine',
          embed_icon_url TEXT NOT NULL DEFAULT '',
          embed_thumbnail_url TEXT NOT NULL DEFAULT '',
          show_provider INTEGER NOT NULL DEFAULT 1,
          show_photos_count INTEGER NOT NULL DEFAULT 1,
          show_batches INTEGER NOT NULL DEFAULT 1,
          show_sku INTEGER NOT NULL DEFAULT 1,
          show_weight INTEGER NOT NULL DEFAULT 1,
          show_preview INTEGER NOT NULL DEFAULT 1,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS monitored_channels (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          guild_id TEXT NOT NULL,
          channel_id TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          UNIQUE(guild_id, channel_id)
        );
        CREATE INDEX IF NOT EXISTS idx_monitored_channels_guild ON monitored_channels(guild_id);

        CREATE TABLE IF NOT EXISTS output_channels (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          guild_id TEXT NOT NULL,
          channel_id TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          UNIQUE(guild_id, channel_id)
        );
        CREATE INDEX IF NOT EXISTS idx_output_channels_guild ON output_channels(guild_id);

        CREATE TABLE IF NOT EXISTS enabled_platforms (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          guild_id TEXT NOT NULL,
          platform TEXT NOT NULL,
          enabled INTEGER NOT NULL DEFAULT 1,
          UNIQUE(guild_id, platform)
        );
        CREATE INDEX IF NOT EXISTS idx_enabled_platforms_guild ON enabled_platforms(guild_id);

        CREATE TABLE IF NOT EXISTS agents (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          domains_json TEXT NOT NULL,
          param_names_json TEXT NOT NULL,
          regex_pattern TEXT,
          convert_template TEXT,
          description TEXT NOT NULL DEFAULT '',
          is_preset INTEGER NOT NULL DEFAULT 1,
          default_enabled INTEGER NOT NULL DEFAULT 1,
          created_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS guild_agents (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          guild_id TEXT NOT NULL,
          agent_id INTEGER NOT NULL,
          enabled INTEGER NOT NULL DEFAULT 1,
          UNIQUE(guild_id, agent_id),
          FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_guild_agents_guild ON guild_agents(guild_id);

        CREATE TABLE IF NOT EXISTS custom_agents (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          guild_id TEXT NOT NULL,
          name TEXT NOT NULL,
          domains_json TEXT NOT NULL,
          param_names_json TEXT NOT NULL,
          regex_pattern TEXT,
          convert_template TEXT,
          enabled INTEGER NOT NULL DEFAULT 1,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_custom_agents_guild ON custom_agents(guild_id);

        CREATE TABLE IF NOT EXISTS processed_links (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          guild_id TEXT NOT NULL,
          platform TEXT NOT NULL,
          product_id TEXT NOT NULL,
          canonical_url TEXT NOT NULL,
          agent_name TEXT,
          qc_found INTEGER NOT NULL DEFAULT 0,
          photos_count INTEGER NOT NULL DEFAULT 0,
          detected_by_user_id TEXT,
          source_channel_id TEXT,
          output_message_id TEXT,
          detected_at INTEGER NOT NULL,
          expires_at INTEGER NOT NULL,
          UNIQUE(guild_id, platform, product_id)
        );
        CREATE INDEX IF NOT EXISTS idx_processed_links_guild_lookup ON processed_links(guild_id, platform, product_id);
        CREATE INDEX IF NOT EXISTS idx_processed_links_guild_expires ON processed_links(guild_id, expires_at);

        CREATE TABLE IF NOT EXISTS statistics (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          guild_id TEXT NOT NULL,
          metric_type TEXT NOT NULL,
          platform TEXT,
          agent_name TEXT,
          value INTEGER NOT NULL DEFAULT 1,
          created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_statistics_guild_time ON statistics(guild_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_statistics_guild_metric ON statistics(guild_id, metric_type);

        CREATE TABLE IF NOT EXISTS audit_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          guild_id TEXT NOT NULL,
          actor_id TEXT NOT NULL,
          action TEXT NOT NULL,
          details TEXT,
          created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_audit_logs_guild_time ON audit_logs(guild_id, created_at);
      `);

      const now = Date.now();
      const insertAgent = db.prepare(`
        INSERT OR IGNORE INTO agents (
          slug, name, domains_json, param_names_json, regex_pattern, convert_template, description, is_preset, default_enabled, created_at
        ) VALUES (
          @slug, @name, @domains_json, @param_names_json, @regex_pattern, @convert_template, @description, 1, @default_enabled, @created_at
        )
      `);

      for (const preset of BUILTIN_AGENT_PRESETS) {
        insertAgent.run({
          slug: preset.slug,
          name: preset.name,
          domains_json: JSON.stringify(preset.domains),
          param_names_json: JSON.stringify(preset.paramNames),
          regex_pattern: preset.regexPattern || null,
          convert_template: preset.convertTemplate || null,
          description: preset.description || '',
          default_enabled: preset.defaultEnabled ?? 1,
          created_at: now,
        });
      }
    },
  },
];

function runMigrations(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at INTEGER NOT NULL
    );
  `);

  const appliedRows = db.prepare('SELECT version FROM schema_migrations').all();
  const appliedSet = new Set(appliedRows.map((r) => r.version));

  for (const migration of MIGRATIONS) {
    if (appliedSet.has(migration.version)) {
      continue;
    }
    logger.info('MIGRATION', `Stosowanie migracji v${migration.version}: ${migration.name}`);
    const tx = db.transaction(() => {
      migration.up(db);
      db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(
        migration.version,
        migration.name,
        Date.now()
      );
    });
    tx();
    logger.info('MIGRATION', `Zastosowano migracje v${migration.version}`);
  }
}

module.exports = {
  runMigrations,
  BUILTIN_AGENT_PRESETS,
};
