const dayjs = require('dayjs');
const utc = require('dayjs/plugin/utc');
const { sendBarkNotification } = require('@utils/notify');

dayjs.extend(utc);

const TIMEZONE_OFFSET = 8; // Asia/Shanghai (UTC+8)
const TOP_PAGE_LIMIT = 10;

/**
 * 每日访问统计报告任务
 * 每天早上 6 点执行
 * @param {Object} app - Fastify app instance
 */
const dailyVisitReport = async (app) => {
  try {
    console.log('开始统计访问记录');
    const logsCollection = app.mongo.db.collection('visits_logs');

    // 获取昨天的日期范围（固定东八区，不依赖服务器时区）
    const yesterday = dayjs().utcOffset(TIMEZONE_OFFSET).subtract(1, 'day');
    const startDate = yesterday.startOf('day').format('YYYY-MM-DD HH:mm');
    const endDate = yesterday.endOf('day').format('YYYY-MM-DD HH:mm');

    // 一次聚合同时得到总量、真人 UV 和页面 Top 10
    const [stats = { totals: [], uniqueVisitors: [], pages: [] }] = await logsCollection.aggregate([
      {
        $match: { minuteKey: { $gte: startDate, $lte: endDate } }
      },
      {
        $facet: {
          // 按爬虫/真人分组统计，保证 total = human + bot
          totals: [
            {
              $group: {
                _id: { $ifNull: ['$visitor.isBot', false] },
                count: { $sum: 1 }
              }
            }
          ],
          // 真人访客数（按 IP + UA 去重）
          uniqueVisitors: [
            { $match: { 'visitor.isBot': { $ne: true } } },
            {
              $group: {
                _id: {
                  ip: '$visitor.ip',
                  ua: '$visitor.userAgent'
                }
              }
            },
            { $count: 'count' }
          ],
          // 真人热门页面 Top 10（纯爬虫页面不进入榜单）
          pages: [
            {
              $group: {
                _id: {
                  slug: '$slug',
                  isBot: { $ifNull: ['$visitor.isBot', false] }
                },
                count: { $sum: 1 }
              }
            },
            {
              $group: {
                _id: '$_id.slug',
                humanCount: {
                  $sum: {
                    $cond: [{ $eq: ['$_id.isBot', false] }, '$count', 0]
                  }
                },
                botCount: {
                  $sum: {
                    $cond: [{ $eq: ['$_id.isBot', true] }, '$count', 0]
                  }
                }
              }
            },
            { $match: { humanCount: { $gt: 0 } } },
            { $sort: { humanCount: -1, botCount: -1 } },
            { $limit: TOP_PAGE_LIMIT }
          ]
        }
      }
    ]).toArray();

    const totalCount = stats.totals.reduce((sum, item) => sum + item.count, 0);
    const humanCount = stats.totals.find(item => item._id === false)?.count || 0;
    const botCount = totalCount - humanCount;
    const uniqueHumanCount = stats.uniqueVisitors[0]?.count || 0;
    const pageStats = stats.pages || [];

    // 构建推送消息
    let message = `📅 ${yesterday.format('YYYY-MM-DD')} 访问统计\n\n`;
    message += `👥 总访问(PV): ${totalCount} 次\n`;
    message += `🧑 真人访问: ${humanCount} 次 / ${uniqueHumanCount} 人(UV)\n`;
    message += `🤖 爬虫访问: ${botCount} 次\n\n`;
    message += `📊 真人热门页面 Top ${TOP_PAGE_LIMIT}:\n`;

    if (pageStats.length === 0) {
      message += '暂无真人访问记录\n';
    } else {
      pageStats.forEach((item, index) => {
        const slug = item._id === '/' ? '首页' : (item._id || '未知页面');
        message += `${index + 1}. ${slug}: 🧑${item.humanCount} 🤖${item.botCount}\n`;
      });
    }

    await sendBarkNotification('📊 每日访问报告', message);
    console.log('访问统计报告发送完成');

    return {
      totalCount,
      humanCount,
      botCount,
      uniqueHumanCount,
      pageStats
    };
  } catch (error) {
    console.error('访问统计报告生成失败:', error);
  }
};

module.exports = dailyVisitReport;
