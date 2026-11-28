'use strict'

// 配置路径别名
const moduleAlias = require('module-alias');
moduleAlias.addAliases({
  '@utils': __dirname + '/utils',
  '@tasks': __dirname + '/tasks',
});

require('dotenv').config();
const path = require('node:path')
const AutoLoad = require('@fastify/autoload')
const cron = require('node-cron');
const fastifyMongo = require('@fastify/mongodb');
const { rssUpdate, dailyVisitReport, cleanupRequestLogs } = require('@tasks');
const fastifyCors = require('@fastify/cors');
const fastifyJwt = require('@fastify/jwt');

// Pass --options via CLI arguments in command to enable these options.
const options = {}

module.exports = async function (app, opts) {
  // Place here your custom code!
  // Do not touch the following lines
  // cron.schedule('0 6 * * *', async () => rssUpdate(app), {
  //   scheduled: true,
  //   named: 'rssUpdate',
  //   timezone: "Asia/Shanghai"
  // });

  // 仅在生产环境执行每日访问报告
  if (process.env.NODE_ENV === 'production') {
    cron.schedule('0 6 * * *', async () => dailyVisitReport(app), {
      scheduled: true,
      named: 'dailyVisitReport',
      timezone: "Asia/Shanghai"
    });
  }

  // 每天凌晨2点清理旧请求日志
  cron.schedule('0 2 * * *', async () => cleanupRequestLogs(app), {
    scheduled: true,
    named: 'cleanupRequestLogs',
    timezone: "Asia/Shanghai"
  });

  app.register(fastifyCors, {
    origin: (origin, cb) => {
      // 开发调试阶段或者其他项目的开发环境，直接允许
      if (!origin || process.env.NODE_ENV === 'development' || origin?.includes('localhost') || origin?.includes('afunny.top') || origin?.includes('goagix.com') || origin?.includes('192.168.31') || origin?.includes('127.0.0.1')) {
        cb(null, true);
        return;
      }
      cb(new Error('Not allowed by CORS'), false);
    },
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true
  });

  // 注册 JWT 插件
  app.register(fastifyJwt, {
    secret: process.env.JWT_SECRET || 'blog-news-secret-key-2024'
  });

  // 注册 MongoDB（必须在 plugins 之前，因为 requestLogger 需要）
  const mongoUrl = `mongodb://${process.env.MONGODB_USER}:${process.env.MONGODB_PASSWORD}@${process.env.MONGODB_HOST}:${process.env.MONGODB_PORT}/${process.env.MONGODB_DATABASE}`;
  app.register(fastifyMongo, {
    url: mongoUrl,
    forceClose: true
  });

  // 确保访问日志索引存在（缺失时每日统计会退化为全表扫描）
  app.addHook('onReady', async () => {
    try {
      const visitsLogs = app.mongo.db.collection('visits_logs');
      await visitsLogs.createIndex({ minuteKey: 1 });
      await visitsLogs.createIndex({ slug: 1, minuteKey: -1 });

      // 显式配置 VISIT_LOG_RETENTION_DAYS 后才启用 TTL，避免误删历史数据
      const retentionDays = Number.parseInt(process.env.VISIT_LOG_RETENTION_DAYS || '0', 10);
      if (Number.isFinite(retentionDays) && retentionDays > 0) {
        await visitsLogs.createIndex(
          { timestamp: 1 },
          { name: 'timestamp_ttl', expireAfterSeconds: retentionDays * 24 * 60 * 60 }
        );
        app.log.info(`visits_logs TTL 已启用: ${retentionDays} 天`);
      }
    } catch (err) {
      app.log.error({ err }, '创建 visits_logs 索引失败');
    }
  });

  // This loads all plugins defined in plugins
  // those should be support plugins that are reused
  // through your application
  app.register(AutoLoad, {
    dir: path.join(__dirname, 'plugins'),
    options: Object.assign({}, opts)
  })

  // This loads all plugins defined in routes
  // define your routes in one of these
  app.register(async function (prefixedApp) {
    prefixedApp.register(AutoLoad, {
      dir: path.join(__dirname, 'routes'),
      options: Object.assign({}, opts)
    });
  }, { prefix: '/blogNewsApi' }); // 全局路由前缀
}

module.exports.options = options
