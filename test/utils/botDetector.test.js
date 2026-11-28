'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { detectBot } = require('../../utils/botDetector');

const chromeUA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const browserHeaders = {
  'accept-language': 'zh-CN,zh;q=0.9',
  'sec-fetch-mode': 'cors'
};

test('空 UA 判定为爬虫', () => {
  assert.deepStrictEqual(detectBot('', {}), {
    isBot: true,
    botReason: 'empty-ua'
  });
});

test('正常浏览器判定为真人', () => {
  assert.deepStrictEqual(detectBot(chromeUA, browserHeaders), {
    isBot: false,
    botReason: null
  });
});

test('Googlebot 判定为爬虫', () => {
  const result = detectBot('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', browserHeaders);
  assert.strictEqual(result.isBot, true);
});

test('axios 判定为爬虫', () => {
  assert.strictEqual(detectBot('axios/1.6.0', {}).isBot, true);
});

test('python-requests 判定为爬虫', () => {
  assert.strictEqual(detectBot('python-requests/2.31.0', {}).isBot, true);
});

test('Java 客户端判定为爬虫', () => {
  assert.strictEqual(detectBot('Java/1.8.0_292', {}).isBot, true);
});

test('UA 含 JavaScript 不会误判为爬虫', () => {
  const result = detectBot(`${chromeUA} JavaScript`, browserHeaders);
  assert.strictEqual(result.isBot, false);
});

test('CUBOT 手机不会被误判为爬虫', () => {
  const cubotUA = 'Mozilla/5.0 (Linux; Android 9; CUBOT X19) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
  assert.strictEqual(detectBot(cubotUA, browserHeaders).isBot, false);
});

test('非浏览器 UA 判定为爬虫', () => {
  assert.deepStrictEqual(detectBot('CustomClient/1.0', {}), {
    isBot: true,
    botReason: 'not-browser-like'
  });
});

test('浏览器 UA 但缺少浏览器请求头判定为爬虫', () => {
  assert.deepStrictEqual(detectBot(chromeUA, {}), {
    isBot: true,
    botReason: 'missing-browser-headers'
  });
});
