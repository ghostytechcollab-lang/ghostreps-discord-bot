'use strict';

const { logger } = require('../utils/logger');

// Pelna lista agentow wspieranych przez REPSAPI.pl (/v1/convert)
const BUILTIN_AGENT_PRESETS = [
  {
    slug: 'kakobuy',
    name: 'KakoBuy',
    domains: ['kakobuy.com', 'www.kakobuy.com', 'item2.kakobuy.com', 'm.kakobuy.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://item2.kakobuy.com/pages/goods-detail/goods-detail?url={encodedUrl}',
    description: 'REPSAPI Link Converter: KakoBuy',
    defaultEnabled: 1,
  },
  {
    slug: 'cnshopper',
    name: 'CNShopper',
    domains: ['cnshopper.com', 'www.cnshopper.com', 'm.cnshopper.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.cnshopper.com/item?url={encodedUrl}',
    description: 'REPSAPI Link Converter: CNShopper',
    defaultEnabled: 1,
  },
  {
    slug: 'usfans',
    name: 'USFans',
    domains: ['usfans.com', 'www.usfans.com', 'm.usfans.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688|1|2|3)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://usfans.com/product/3/{id}',
    description: 'REPSAPI Link Converter: USFans',
    defaultEnabled: 1,
  },
  {
    slug: 'acbuy',
    name: 'ACBuy',
    domains: ['acbuy.com', 'www.acbuy.com', 'm.acbuy.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.acbuy.com/product?id={id}&source={platform}',
    description: 'REPSAPI Link Converter: ACBuy',
    defaultEnabled: 0,
  },
  {
    slug: 'oopbuy',
    name: 'OopBuy',
    domains: ['oopbuy.com', 'www.oopbuy.com', 'm.oopbuy.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688|1|2|3)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.oopbuy.com/product/2/{id}',
    description: 'REPSAPI Link Converter: OopBuy',
    defaultEnabled: 0,
  },
  {
    slug: 'mulebuy',
    name: 'Mulebuy',
    domains: ['mulebuy.com', 'www.mulebuy.com', 'm.mulebuy.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://mulebuy.com/product/?id={id}&platform={platform}',
    description: 'REPSAPI Link Converter: Mulebuy',
    defaultEnabled: 0,
  },
  {
    slug: 'litbuy',
    name: 'LitBuy',
    domains: ['litbuy.com', 'www.litbuy.com', 'm.litbuy.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.litbuy.com/product?url={encodedUrl}',
    description: 'REPSAPI Link Converter: LitBuy',
    defaultEnabled: 0,
  },
  {
    slug: 'ootdbuy',
    name: 'OOTDBuy',
    domains: ['ootdbuy.com', 'www.ootdbuy.com', 'm.ootdbuy.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.ootdbuy.com/goods/details?id={id}&channel={platform}',
    description: 'REPSAPI Link Converter: OOTDBuy',
    defaultEnabled: 0,
  },
  {
    slug: 'ponybuy',
    name: 'PonyBuy',
    domains: ['ponybuy.com', 'www.ponybuy.com', 'm.ponybuy.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.ponybuy.com/products/{platform}/{id}',
    description: 'REPSAPI Link Converter: PonyBuy',
    defaultEnabled: 0,
  },
  {
    slug: 'superbuy',
    name: 'Superbuy',
    domains: ['superbuy.com', 'www.superbuy.com', 'm.superbuy.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.superbuy.com/en/page/buy/?url={encodedUrl}',
    description: 'REPSAPI Link Converter: Superbuy',
    defaultEnabled: 0,
  },
  {
    slug: 'sugargoo',
    name: 'Sugargoo',
    domains: ['sugargoo.com', 'www.sugargoo.com', 'm.sugargoo.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target', 'productLink'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.sugargoo.com/#/home/productDetail?productLink={encodedUrl}',
    description: 'REPSAPI Link Converter: Sugargoo',
    defaultEnabled: 0,
  },
  {
    slug: 'loongbuy',
    name: 'LoongBuy',
    domains: ['loongbuy.com', 'www.loongbuy.com', 'm.loongbuy.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.loongbuy.com/product-details?url={encodedUrl}',
    description: 'REPSAPI Link Converter: LoongBuy',
    defaultEnabled: 0,
  },
  {
    slug: 'cssbuy',
    name: 'CSSBuy',
    domains: ['cssbuy.com', 'www.cssbuy.com', 'm.cssbuy.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688|micro)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.cssbuy.com/item-{platform}-{id}.html',
    description: 'REPSAPI Link Converter: CSSBuy',
    defaultEnabled: 0,
  },
  {
    slug: 'gtbuy',
    name: 'GTBuy',
    domains: ['gtbuy.com', 'www.gtbuy.com', 'm.gtbuy.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.gtbuy.com/product?url={encodedUrl}',
    description: 'REPSAPI Link Converter: GTBuy',
    defaultEnabled: 0,
  },
  {
    slug: 'wheebuy',
    name: 'WheeBuy',
    domains: ['wheebuy.com', 'www.wheebuy.com', 'm.wheebuy.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.wheebuy.com/product?url={encodedUrl}',
    description: 'REPSAPI Link Converter: WheeBuy',
    defaultEnabled: 0,
  },
  {
    slug: 'hipobuy',
    name: 'HipoBuy',
    domains: ['hipobuy.com', 'www.hipobuy.com', 'm.hipobuy.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.hipobuy.com/product/{platform}/{id}',
    description: 'REPSAPI Link Converter: HipoBuy',
    defaultEnabled: 0,
  },
  {
    slug: 'zentbuy',
    name: 'ZentBuy',
    domains: ['zentbuy.com', 'www.zentbuy.com', 'm.zentbuy.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.zentbuy.com/product?url={encodedUrl}',
    description: 'REPSAPI Link Converter: ZentBuy',
    defaultEnabled: 0,
  },
  {
    slug: 'uidbuy',
    name: 'UIDBuy',
    domains: ['uidbuy.com', 'www.uidbuy.com', 'm.uidbuy.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.uidbuy.com/product?url={encodedUrl}',
    description: 'REPSAPI Link Converter: UIDBuy',
    defaultEnabled: 0,
  },
  {
    slug: 'orientdig',
    name: 'OrientDig',
    domains: ['orientdig.com', 'www.orientdig.com', 'm.orientdig.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://orientdig.com/product/?shop_type={platform}&id={id}',
    description: 'REPSAPI Link Converter: OrientDig',
    defaultEnabled: 0,
  },
  {
    slug: 'joyagoo',
    name: 'JoyaGoo',
    domains: ['joyagoo.com', 'www.joyagoo.com', 'm.joyagoo.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://joyagoo.com/product/?shop_type={platform}&id={id}',
    description: 'REPSAPI Link Converter: JoyaGoo',
    defaultEnabled: 0,
  },
  {
    slug: 'lovegobuy',
    name: 'LoveGoBuy',
    domains: ['lovegobuy.com', 'www.lovegobuy.com', 'm.lovegobuy.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.lovegobuy.com/product?id={id}&shop_type={platform}',
    description: 'REPSAPI Link Converter: LoveGoBuy',
    defaultEnabled: 0,
  },
  {
    slug: 'itaobuy',
    name: 'iTaoBuy',
    domains: ['itaobuy.com', 'www.itaobuy.com', 'm.itaobuy.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.itaobuy.com/product?url={encodedUrl}',
    description: 'REPSAPI Link Converter: iTaoBuy',
    defaultEnabled: 0,
  },
  {
    slug: 'fishgoo',
    name: 'Fishgoo',
    domains: ['fishgoo.com', 'www.fishgoo.com', 'm.fishgoo.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.fishgoo.com/product?url={encodedUrl}',
    description: 'REPSAPI Link Converter: Fishgoo',
    defaultEnabled: 0,
  },
  {
    slug: 'lolobuy',
    name: 'LoloBuy',
    domains: ['lolobuy.com', 'www.lolobuy.com', 'm.lolobuy.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.lolobuy.com/product?url={encodedUrl}',
    description: 'REPSAPI Link Converter: LoloBuy',
    defaultEnabled: 0,
  },
  {
    slug: 'hubbuycn',
    name: 'Hubbuycn',
    domains: ['hubbuycn.com', 'www.hubbuycn.com', 'm.hubbuycn.com'],
    paramNames: ['url', 'link', 'goodsUrl', 'itemUrl', 'raw_url', 'target'],
    regexPattern: '/(?:item|goods|product)/(?:(?<platform>weidian|taobao|1688)/)?(?<id>[a-zA-Z0-9_-]{4,40})',
    convertTemplate: 'https://www.hubbuycn.com/product?url={encodedUrl}',
    description: 'REPSAPI Link Converter: Hubbuycn',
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
          converter_enabled INTEGER NOT NULL DEFAULT 1,
          converter_brand_name TEXT NOT NULL DEFAULT 'Repscore.eu · Link Converter',
          converter_description TEXT NOT NULL DEFAULT 'Otwórz produkt u wybranego agenta lub sprawdź jego zdjęcia QC.',
          converter_footer TEXT NOT NULL DEFAULT 'Repscore.eu · Linki zakupowe',
          converter_color TEXT NOT NULL DEFAULT '#09090B',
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

        CREATE TABLE IF NOT EXISTS converter_monitored_channels (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          guild_id TEXT NOT NULL,
          channel_id TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          UNIQUE(guild_id, channel_id)
        );
        CREATE INDEX IF NOT EXISTS idx_conv_monitored_guild ON converter_monitored_channels(guild_id);

        CREATE TABLE IF NOT EXISTS converter_output_channels (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          guild_id TEXT NOT NULL,
          channel_id TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          UNIQUE(guild_id, channel_id)
        );
        CREATE INDEX IF NOT EXISTS idx_conv_output_guild ON converter_output_channels(guild_id);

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

        CREATE TABLE IF NOT EXISTS guild_agent_buttons (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          guild_id TEXT NOT NULL,
          agent_slug TEXT NOT NULL,
          enabled INTEGER NOT NULL DEFAULT 1,
          sort_order INTEGER NOT NULL DEFAULT 0,
          UNIQUE(guild_id, agent_slug)
        );
        CREATE INDEX IF NOT EXISTS idx_guild_agent_buttons_guild ON guild_agent_buttons(guild_id);

        CREATE TABLE IF NOT EXISTS custom_agent_logos (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          guild_id TEXT NOT NULL,
          agent_slug TEXT NOT NULL,
          emoji_value TEXT NOT NULL DEFAULT '',
          emoji_id TEXT,
          logo_url TEXT NOT NULL DEFAULT '',
          updated_at INTEGER NOT NULL,
          UNIQUE(guild_id, agent_slug)
        );
        CREATE INDEX IF NOT EXISTS idx_custom_agent_logos_guild ON custom_agent_logos(guild_id);

        CREATE TABLE IF NOT EXISTS qc_finder_configs (
          guild_id TEXT PRIMARY KEY,
          logo_emoji TEXT NOT NULL DEFAULT '🔍',
          logo_emoji_id TEXT,
          logo_url TEXT NOT NULL DEFAULT '',
          button_label TEXT NOT NULL DEFAULT 'Sprawdź QC',
          target_base_url TEXT NOT NULL DEFAULT 'https://www.repscore.eu',
          updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS custom_agents (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          guild_id TEXT NOT NULL,
          name TEXT NOT NULL,
          domains_json TEXT NOT NULL,
          param_names_json TEXT NOT NULL,
          regex_pattern TEXT,
          convert_template TEXT,
          logo_emoji TEXT NOT NULL DEFAULT '',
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

        CREATE TABLE IF NOT EXISTS tracking_configs (
          guild_id TEXT PRIMARY KEY,
          enabled INTEGER NOT NULL DEFAULT 1,
          panel_channel_id TEXT NOT NULL DEFAULT '',
          panel_message_id TEXT NOT NULL DEFAULT '',
          delivery_mode TEXT NOT NULL DEFAULT 'channel',
          language TEXT NOT NULL DEFAULT 'pl',
          brand_name TEXT NOT NULL DEFAULT 'Repscore.eu',
          footer_text TEXT NOT NULL DEFAULT '© Repscore.eu',
          panel_title TEXT NOT NULL DEFAULT '🗺️ × TRACKING!',
          panel_description TEXT NOT NULL DEFAULT '',
          button_label TEXT NOT NULL DEFAULT '📍 Sprawdź paczkę',
          embed_color TEXT NOT NULL DEFAULT '#09090B',
          icon_url TEXT NOT NULL DEFAULT '',
          updated_at INTEGER NOT NULL
        );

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
  {
    version: 2,
    name: 'verification_welcome_moderation_embed_tracking_history',
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS tracking_history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          guild_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          tracking_number TEXT NOT NULL,
          found INTEGER NOT NULL DEFAULT 0,
          stage TEXT,
          status_text TEXT,
          checked_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_tracking_history_guild_time ON tracking_history(guild_id, checked_at);
        CREATE INDEX IF NOT EXISTS idx_tracking_history_num ON tracking_history(tracking_number);

        CREATE TABLE IF NOT EXISTS verify_configs (
          guild_id TEXT PRIMARY KEY,
          enabled INTEGER NOT NULL DEFAULT 0,
          channel_id TEXT NOT NULL DEFAULT '',
          message_id TEXT NOT NULL DEFAULT '',
          role_id TEXT NOT NULL DEFAULT '',
          embed_title TEXT NOT NULL DEFAULT 'Verification Required',
          embed_description TEXT NOT NULL DEFAULT 'Click the button below and solve a simple math challenge to get verified.',
          button_label TEXT NOT NULL DEFAULT 'Verify',
          embed_color TEXT NOT NULL DEFAULT '#09090B',
          updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS verification_records (
          guild_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          role_id TEXT,
          verified_at INTEGER NOT NULL,
          PRIMARY KEY (guild_id, user_id)
        );
        CREATE INDEX IF NOT EXISTS idx_verification_records_guild ON verification_records(guild_id);

        CREATE TABLE IF NOT EXISTS welcome_configs (
          guild_id TEXT PRIMARY KEY,
          enabled INTEGER NOT NULL DEFAULT 0,
          channel_id TEXT NOT NULL DEFAULT '',
          thumbnail_url TEXT NOT NULL DEFAULT '',
          welcome_message TEXT NOT NULL DEFAULT 'Welcome to {server}! Feel free to explore our channels and stay awhile.',
          embed_color TEXT NOT NULL DEFAULT '#09090B',
          updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS moderation_warnings (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          guild_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          moderator_id TEXT NOT NULL,
          reason TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_mod_warnings_guild_user ON moderation_warnings(guild_id, user_id);

        CREATE TABLE IF NOT EXISTS moderation_history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          guild_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          moderator_id TEXT NOT NULL,
          action TEXT NOT NULL,
          reason TEXT NOT NULL,
          duration_ms INTEGER,
          created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_mod_history_guild_time ON moderation_history(guild_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_mod_history_guild_user ON moderation_history(guild_id, user_id);

        CREATE TABLE IF NOT EXISTS feature_configs (
          guild_id TEXT PRIMARY KEY,
          mod_log_channel_id TEXT NOT NULL DEFAULT '',
          branding_enabled INTEGER NOT NULL DEFAULT 1,
          branding_remove_overlays INTEGER NOT NULL DEFAULT 1,
          updated_at INTEGER NOT NULL
        );
      `);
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
