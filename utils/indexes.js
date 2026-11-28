'use strict';

/**
 * 启动时确保常用索引存在。
 *
 * 说明：
 * - createIndex 是幂等的，已存在的索引不会重复创建。
 * - 唯一索引可能因为历史脏数据创建失败，此时会回退为普通索引，
 *   避免应用启动失败，同时保证查询仍然走索引。
 * - 单个索引失败只记录日志，不影响其他索引和服务启动。
 */

async function createIndexSafe(app, collectionName, keys, options, fallbackOptions) {
  const collection = app.mongo.db.collection(collectionName);

  try {
    await collection.createIndex(keys, options);
    app.log.debug({ collection: collectionName, keys }, '索引已就绪');
    return;
  } catch (error) {
    if (fallbackOptions) {
      try {
        await collection.createIndex(keys, fallbackOptions);
        app.log.warn(
          { collection: collectionName, keys, err: error.message },
          '唯一索引创建失败（可能存在重复数据），已回退为普通索引'
        );
        return;
      } catch (fallbackError) {
        app.log.error(
          { collection: collectionName, keys, err: fallbackError.message },
          '索引创建失败'
        );
        return;
      }
    }

    app.log.error(
      { collection: collectionName, keys, err: error.message },
      '索引创建失败'
    );
  }
}

async function ensureIndexes(app) {
  // 文章：链接去重 + 按源和发布时间查询
  await createIndexSafe(app, 'article', { link: 1 }, { unique: true }, {});
  await createIndexSafe(app, 'article', { rssUrl: 1, pubDate: -1 });

  // RSS 源：地址去重 + 定时任务筛选
  await createIndexSafe(app, 'rss', { rssUrl: 1 }, { unique: true }, {});
  await createIndexSafe(app, 'rss', { deleted: 1, auditStatus: 1, init: 1 });

  // 访问计数：按 slug upsert
  await createIndexSafe(app, 'visits', { slug: 1 }, { unique: true }, {});

  // 请求日志：清理任务和列表分页都按时间过滤
  await createIndexSafe(app, 'request_logs', { timestamp: -1 });

  // 用户：登录/注册查重（email 为空的历史数据不参与唯一约束）
  await createIndexSafe(app, 'users', { username: 1 }, { unique: true }, {});
  await createIndexSafe(
    app,
    'users',
    { email: 1 },
    {
      unique: true,
      partialFilterExpression: { email: { $type: 'string', $gt: '' } }
    },
    { partialFilterExpression: { email: { $type: 'string', $gt: '' } } }
  );

  // 图片：列表按删除状态和创建时间分页
  await createIndexSafe(app, 'images', { deleted: 1, createdAt: -1 });

  // 系统配置：按 key 更新
  await createIndexSafe(app, 'config', { key: 1 }, { unique: true }, {});

  // 访问日志：统计查询依赖 minuteKey / slug
  await createIndexSafe(app, 'visits_logs', { minuteKey: 1 });
  await createIndexSafe(app, 'visits_logs', { slug: 1, minuteKey: -1 });

  // 显式配置 VISIT_LOG_RETENTION_DAYS 后才启用 TTL，避免误删历史数据
  const retentionDays = Number.parseInt(process.env.VISIT_LOG_RETENTION_DAYS || '0', 10);
  if (Number.isFinite(retentionDays) && retentionDays > 0) {
    await createIndexSafe(
      app,
      'visits_logs',
      { timestamp: 1 },
      {
        name: 'timestamp_ttl',
        expireAfterSeconds: retentionDays * 24 * 60 * 60
      }
    );
    app.log.info(`visits_logs TTL 已启用: ${retentionDays} 天`);
  }
}

module.exports = {
  ensureIndexes
};
