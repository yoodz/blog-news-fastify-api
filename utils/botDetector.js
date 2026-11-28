'use strict';

/**
 * 访客类型识别
 *
 * 判定顺序：
 * 1. 空 UA -> 爬虫（正常浏览器一定会发送 UA）
 * 2. 命中自动化客户端特征 -> 爬虫
 * 3. 不像浏览器 -> 爬虫
 * 4. 像浏览器但缺少浏览器请求头 -> 爬虫
 * 5. 其余 -> 真人
 *
 * 注意：UA 可以伪造，这里只能识别“未伪装的自动化请求”。
 */

// 常见自动化客户端 / 爬虫特征
// 说明：java 使用词边界，避免命中 UA 中的 JavaScript；
//       bot 额外排除 CUBOT 手机品牌，避免误伤真实用户。
const BOT_UA_RE = /bot|crawler|spider|slurp|scrap(?:er|ing)?|archiver|curl\/|wget\/|python|\bjava\b|go-http-client|httpclient|okhttp|axios\/|node-fetch|undici|headless|phantomjs|selenium|puppeteer|playwright|facebookexternalhit|whatsapp|feedfetcher|feedburner|feedly|inoreader|newsblur|uptime/i;

// 手机品牌 CUBOT 的 UA 中包含 "BOT"，但不是爬虫
const BOT_FALSE_POSITIVE_RE = /\bcubot\b/i;

// 主流浏览器 UA 一定同时包含 Mozilla/5.0 和渲染引擎标识
const BROWSER_UA_RE = /\bmozilla\/5\.0\b/i;
const BROWSER_ENGINE_RE = /\b(?:chrome|chromium|crios|fxios|safari|firefox|edg|edgios|opr|opera|gecko)\//i;

/**
 * @param {string} userAgent
 * @param {Object} [headers] - 请求头，用于辅助判断
 * @returns {{ isBot: boolean, botReason: string|null }}
 */
function detectBot(userAgent, headers = {}) {
  const ua = String(userAgent || '').trim();

  if (!ua) {
    return { isBot: true, botReason: 'empty-ua' };
  }

  if (BOT_UA_RE.test(ua) && !BOT_FALSE_POSITIVE_RE.test(ua)) {
    return { isBot: true, botReason: 'bot-ua' };
  }

  const browserLike = BROWSER_UA_RE.test(ua) && BROWSER_ENGINE_RE.test(ua);
  if (!browserLike) {
    return { isBot: true, botReason: 'not-browser-like' };
  }

  // 真实浏览器通过 fetch/XHR 上报时，至少会带其中一个请求头。
  // 极端隐私浏览器可能全部缺失，这里作为可疑请求处理。
  const hasBrowserHeaders = Boolean(
    headers['accept-language'] ||
    headers['sec-fetch-mode'] ||
    headers['sec-fetch-site']
  );

  if (!hasBrowserHeaders) {
    return { isBot: true, botReason: 'missing-browser-headers' };
  }

  return { isBot: false, botReason: null };
}

module.exports = {
  detectBot
};
