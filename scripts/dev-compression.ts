import type { Plugin } from 'vite'
import type { ServerResponse } from 'node:http'
import { createGzip, type Gzip } from 'node:zlib'

// The dev server is reached through a slow SSH tunnel; gzip text responses (prototype assets, modules, API JSON).
const compressible = /javascript|css|html|json|svg|text\//

export function devCompression(): Plugin {
  return {
    name: 'dev-compression',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((request, response: ServerResponse, next) => {
        if (request.method !== 'GET' || request.headers.range || !/\bgzip\b/.test(String(request.headers['accept-encoding'] || ''))) return next()
        const write = response.write.bind(response) as (...args: unknown[]) => boolean
        const end = response.end.bind(response) as (...args: unknown[]) => ServerResponse
        const writeHead = response.writeHead.bind(response) as (...args: unknown[]) => ServerResponse
        let gzip: Gzip | null = null
        let decided = false
        const decide = () => {
          if (decided) return
          decided = true
          const type = String(response.getHeader('Content-Type') || '')
          const length = Number(response.getHeader('Content-Length') || 0)
          if (response.getHeader('Content-Encoding') || [204, 304].includes(response.statusCode) || !compressible.test(type) || (length && length < 1024)) return
          response.removeHeader('Content-Length')
          response.setHeader('Content-Encoding', 'gzip')
          response.setHeader('Vary', 'Accept-Encoding')
          gzip = createGzip({ level: 6 })
          gzip.on('data', chunk => write(chunk))
          gzip.on('end', () => end())
        }
        response.writeHead = ((status: number, ...rest: unknown[]) => {
          const headers = rest.find(item => item && typeof item === 'object')
          if (Array.isArray(headers)) decided = true
          else if (headers) for (const [key, value] of Object.entries(headers)) response.setHeader(key, value as string)
          response.statusCode = status
          decide()
          return Array.isArray(headers) ? writeHead(status, ...rest) : writeHead(status)
        }) as ServerResponse['writeHead']
        response.write = ((chunk: unknown, ...rest: unknown[]) => {
          decide()
          if (!gzip) return write(chunk, ...rest)
          // Report success so piped sources keep flowing; the gzip stream buffers and drains into the response.
          gzip.write(chunk as Buffer, ...(rest as []))
          return true
        }) as ServerResponse['write']
        response.end = ((chunk?: unknown, ...rest: unknown[]) => {
          decide()
          if (!gzip) return end(chunk, ...rest)
          const callback = [chunk, ...rest].find(item => typeof item === 'function') as (() => void) | undefined
          if (callback) response.once('finish', callback)
          const encoding = typeof rest[0] === 'string' ? (rest[0] as BufferEncoding) : undefined
          if (chunk && typeof chunk !== 'function') {
            if (encoding) gzip.end(chunk as Buffer, encoding)
            else gzip.end(chunk as Buffer)
          } else gzip.end()
          return response
        }) as ServerResponse['end']
        next()
      })
    },
  }
}
