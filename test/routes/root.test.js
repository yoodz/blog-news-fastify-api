'use strict'

const { test } = require('node:test')
const assert = require('node:assert')

const Fastify = require('fastify')
const Root = require('../../routes/root')

test('health check route', async (t) => {
  // 只注册 root 路由，避免测试依赖 MongoDB 和定时任务
  const app = Fastify()
  t.after(() => app.close())

  app.register(Root)

  const res = await app.inject({ url: '/healthy' })

  assert.equal(res.statusCode, 200)
  assert.deepStrictEqual(res.json(), { status: 'ok' })
})
