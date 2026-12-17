import type { Plugin } from 'vite'
import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { resolve, sep } from 'node:path'

// The dev server is reached through a high-latency tunnel where every revalidation costs a round trip.
// Asset references in prototype HTML carry a content hash (h=), so those URLs can be cached as immutable;
// any other request keeps Vite's default no-cache behaviour.
const immutable = 'public, max-age=31536000, immutable'
const reference = /\b(src|href|data-page-src)="([^"]+)"/g

export function prototypeCache(): Plugin {
  let publicDir = ''
  const known = new Map<string, { mtime: number; size: number; hash: string }>()

  function fileHash(file: string) {
    let stats
    try {
      stats = statSync(file)
    } catch {
      return null
    }
    if (!stats.isFile()) return null
    const cached = known.get(file)
    if (cached && cached.mtime === stats.mtimeMs && cached.size === stats.size) return cached.hash
    const hash = createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 12)
    known.set(file, { mtime: stats.mtimeMs, size: stats.size, hash })
    return hash
  }

  function publicFile(pathname: string) {
    let decoded
    try {
      decoded = decodeURIComponent(pathname)
    } catch {
      return null
    }
    const file = resolve(publicDir, '.' + decoded)
    return file.startsWith(publicDir + sep) ? file : null
  }

  function rewrite(html: string, documentPath: string) {
    return html.replace(reference, (match, name: string, value: string) => {
      if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(value)) return match
      const [address, fragment] = value.split('#', 2)
      const url = new URL(address.replace(/&amp;/g, '&'), 'http://localhost' + documentPath)
      if (url.searchParams.has('h') || !url.pathname.startsWith('/prototypes/') || url.pathname.endsWith('.html')) return match
      const file = publicFile(url.pathname)
      const hash = file && fileHash(file)
      if (!hash) return match
      const hashed = address + (address.includes('?') ? '&amp;' : '?') + 'h=' + hash
      return `${name}="${hashed}${fragment === undefined ? '' : '#' + fragment}"`
    })
  }

  return {
    name: 'prototype-cache',
    apply: 'serve',
    configResolved(config) {
      publicDir = resolve(config.publicDir)
    },
    transformIndexHtml: {
      order: 'post',
      handler: (html, context) => rewrite(html, context.path),
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (request.method !== 'GET' && request.method !== 'HEAD') return next()
        const url = new URL(request.url || '/', 'http://localhost')
        if (!url.pathname.startsWith('/prototypes/')) return next()
        const file = publicFile(url.pathname)
        if (!file) return next()
        if (!url.pathname.endsWith('.html')) {
          const hash = url.searchParams.get('h')
          // Sirv keeps a Cache-Control header that is already set on the response.
          if (hash && hash === fileHash(file)) response.setHeader('Cache-Control', immutable)
          return next()
        }
        let html
        try {
          html = rewrite(readFileSync(file, 'utf8'), url.pathname)
        } catch {
          return next()
        }
        const etag = 'W/"' + createHash('sha256').update(html).digest('hex').slice(0, 16) + '"'
        response.setHeader('Cache-Control', 'no-cache')
        response.setHeader('ETag', etag)
        if (request.headers['if-none-match'] === etag) {
          response.statusCode = 304
          return response.end()
        }
        response.setHeader('Content-Type', 'text/html;charset=utf-8')
        response.statusCode = 200
        response.end(request.method === 'HEAD' ? undefined : html)
      })
    },
  }
}
