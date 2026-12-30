const { getDefaultConfig } = require('expo/metro-config')

const config = getDefaultConfig(__dirname)
config.resolver.assetExts.push('glb')
// Native Fiber patches Three's texture loader. GLTFLoader must use the same instance.
config.resolver.resolveRequest = (context, name, platform) => {
  if (name === 'three' && platform !== 'web') {
    return { type: 'sourceFile', filePath: require.resolve('three') }
  }
  return context.resolveRequest(context, name, platform)
}
// Local preview only. Forward bearer tokens only for the two fixed account routes.
const { Readable } = require('node:stream')
const { pipeline } = require('node:stream/promises')
const routes = new Map([
  ['/api/market/tools', 'GET'],
  ['/api/market/tools/batch', 'GET'],
  ['/api/market/tools/random', 'GET'],
  ['/api/chat', 'POST'],
  ['/api/mobile/auth', 'POST'],
  ['/api/mobile/pocket', 'POST'],
  ['/api/aliyun/tts', 'POST'],
  ['/api/aliyun/nls-token', 'GET'],
])
const enhance = config.server.enhanceMiddleware
config.server.enhanceMiddleware = (middleware, server) => {
  const next = enhance ? enhance(middleware, server) : middleware
  return async (req, res, done) => {
    if (!req.url?.startsWith('/api/')) return next(req, res, done)
    const url = new URL(req.url, 'http://localhost')
    const { host, origin } = req.headers
    if (
      !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ||
      (origin && origin !== 'http://' + host) ||
      req.headers['sec-fetch-site'] === 'cross-site'
    ) {
      res.writeHead(403)
      return res.end()
    }
    if (routes.get(url.pathname) !== req.method) {
      res.writeHead(404)
      return res.end()
    }
    const mobile = url.pathname.startsWith('/api/mobile/')
    const target = new URL(
      url.pathname,
      mobile && process.env.DORA_LOCAL_API === '1'
        ? 'http://127.0.0.1:3104'
        : 'https://dorapocket.nirvazure.cn',
    )
    for (const k of ['q', 'ids'])
      if (url.searchParams.has(k)) target.searchParams.set(k, url.searchParams.get(k).slice(0, 700))
    const ctrl = new AbortController()
    const timer = setTimeout(
      () => ctrl.abort(),
      url.pathname === '/api/chat' ? 90000 : mobile ? 24000 : 12000,
    )
    res.on('close', () => ctrl.abort())
    try {
      let body
      if (req.method === 'POST') {
        if (!req.headers['content-type']?.startsWith('application/json')) {
          res.writeHead(415)
          return res.end()
        }
        const parts = []
        let length = 0
        for await (const chunk of req) {
          length += chunk.length
          if (length > 16384) {
            res.writeHead(413)
            return res.end()
          }
          parts.push(chunk)
        }
        body = Buffer.concat(parts)
      }
      const r = await fetch(target, {
        method: req.method,
        body,
        headers: body
          ? {
              'Content-Type': 'application/json',
              ...(mobile && req.headers.authorization
                ? { Authorization: req.headers.authorization }
                : {}),
            }
          : {},
        signal: ctrl.signal,
        redirect: 'error',
      })
      if (!r.ok || !r.body) {
        res.writeHead(r.ok ? 502 : r.status)
        return res.end('{}')
      }
      res.writeHead(200, {
        'Content-Type': r.headers.get('content-type') || 'application/json',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      })
      await pipeline(Readable.fromWeb(r.body), res)
    } catch {
      if (!res.headersSent) res.writeHead(502)
      if (!res.destroyed) res.end()
    } finally {
      clearTimeout(timer)
    }
  }
}
module.exports = config
