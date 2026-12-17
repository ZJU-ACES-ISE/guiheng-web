import type { Plugin } from 'vite'
import { legacyDocuments } from '../src/pages/prototype/legacyDocuments.js'

export function legacyPrototypeLinks(): Plugin {
  const root = '/prototypes/'
  return {
    name: 'legacy-prototype-links',
    configureServer(server) {
      server.middlewares.use(root, (request, response, next) => {
        if (request.method !== 'GET' && request.method !== 'HEAD') return next()
        const url = new URL(request.url || '/', 'http://localhost')
        let file: string
        try {
          file = decodeURIComponent(url.pathname.slice(1))
        } catch {
          return next()
        }
        const target = legacyDocuments.get(file)
        if (!target) return next()
        response.writeHead(302, { Location: root + target + url.search })
        response.end()
      })
    },
    generateBundle() {
      // Static hosts have no middleware. Retain query strings and snapshot fragments.
      for (const [old, file] of legacyDocuments) {
        const target = root + file
        this.emitFile({
          type: 'asset',
          fileName: 'prototypes/' + old,
          source: `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>页面已迁移</title><script>location.replace(${JSON.stringify(target)} + location.search + location.hash)</script><a href="${target}">打开页面</a></html>`,
        })
      }
    },
  }
}
