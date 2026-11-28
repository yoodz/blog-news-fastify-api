'use strict'

const dayjs = require('dayjs');
const utc = require('dayjs/plugin/utc');
const { detectBot } = require('@utils/botDetector');

dayjs.extend(utc);

const MAX_SLUG_LENGTH = 512;

module.exports = async function (fastify, opts) {

  fastify.get('/track-visit', async function (request, reply) {
    try {
      // 假设slug通过查询参数传递
      const { slug: rawSlug = '/' } = request.query;
      // 防止异常 slug 造成高基数或超长记录
      const slug = typeof rawSlug === 'string' && rawSlug.trim() && rawSlug.length <= MAX_SLUG_LENGTH
        ? rawSlug
        : '/';

      // 使用fastify.mongo获取集合
      const collection = fastify.mongo.db.collection('visits');

      // 更新访问量
      await collection.updateOne(
        { slug },
        { $inc: { count: 1 } }, // 增加访问量
        { upsert: true }        // 如果不存在则创建
      );

      // 写入详细访问记录（用于统计）
      const logsCollection = fastify.mongo.db.collection('visits_logs');
      // minuteKey 固定使用东八区，避免部署环境时区不同导致统计错位
      const minuteKey = dayjs().utcOffset(8).format('YYYY-MM-DD HH:mm');

      // 获取访问者信息（开启 trustProxy 后 request.ip 即真实客户端 IP）
      const ip = request.ip
        || request.headers['x-forwarded-for']?.split(',')[0]?.trim()
        || request.socket?.remoteAddress
        || '';
      const userAgent = request.headers['user-agent'] || '';
      const referer = request.headers['referer'] || '';
      const acceptLanguage = request.headers['accept-language'] || '';

      // 判断是否为爬虫（空 UA、自动化客户端、非浏览器 UA 均视为爬虫）
      const { isBot, botReason } = detectBot(userAgent, request.headers);

      await logsCollection.insertOne({
        slug,
        timestamp: new Date(),
        minuteKey,
        visitor: {
          ip,
          userAgent,
          referer,
          acceptLanguage,
          isBot,
          botReason
        }
      });

      let resultCount;
      const formattedObject = {};

      if (slug === '/') {
        // 获取所有访问量数据
        const resultCountList = await collection.find({}).toArray();

        resultCountList.forEach(item => {
          formattedObject[item.slug] = item.count;
        });
      } else {
        // 获取特定slug的访问量
        resultCount = await collection.findOne({ slug });
      }

      // 返回成功响应
      return reply
        .code(200)
        .header('Content-Type', 'application/json')
        .send({
          slug,
          count: resultCount ? resultCount.count : 0,
          formattedObject
        });

    } catch (err) {
      // 返回错误响应
      return reply
        .code(500)
        .header('Content-Type', 'application/json')
        .send({ error: err.message });
    }
  });
}
