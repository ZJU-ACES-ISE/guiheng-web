import { legacyDocuments } from './legacyDocuments.js'

/** V3.0 reference documents and their canonical application routes. */
export const prototypePages = {
  '/home': { title: '首页', file: 'home.html' },
  '/history': { title: '历史运行与结果对比', file: 'history.html' },
  '/testing': { title: '数据集与仿真测试', file: 'testing.html' },
  '/workspace': { title: '工作台', file: 'workspace.html' },
  '/tasks': { title: '项目测试配置', file: 'workspace.html' },
  '/projects': { title: '项目信息与用例', file: 'projects.html' },
  '/configuration': { title: '测试配置', file: 'configuration.html' },
  '/execution': { title: '统一测试执行', file: 'execution.html' },
  '/models': { title: '模型与契约校验', file: 'models.html' },
  '/reports': { title: '报告与结果', file: 'reports.html' },
  '/knowledge': { title: '知识库与测试用例', file: 'knowledge.html' },
  '/system': { title: '系统管理', file: 'system.html' },
} as const

export type PrototypePath = keyof typeof prototypePages
export const prototypeRoot = '/prototypes/'

export function isPrototypePath(path: string): path is PrototypePath {
  return Object.hasOwn(prototypePages, path)
}

function queryString(params: URLSearchParams) {
  params.sort()
  const query = params.toString()
  return query ? `?${query}` : ''
}

/** Compare routes without the source's cache revision or the implicit hall view. */
export function canonicalRoute(href: string, origin: string): string {
  const url = new URL(href, origin)
  url.searchParams.delete('ui')
  if (url.pathname === '/workspace' && url.searchParams.get('view') === 'hall') {
    url.searchParams.delete('view')
  }
  return url.pathname + queryString(url.searchParams) + url.hash
}

export function documentURL(href: string, origin: string): string | null {
  const url = new URL(href, origin)
  if (url.origin !== origin || !isPrototypePath(url.pathname)) return null
  if (url.pathname === '/projects' && !url.searchParams.has('project')) {
    const project = url.searchParams.get('expand')
    if (project) {
      url.searchParams.set('project', project)
      url.searchParams.set('view', 'setup')
      url.searchParams.delete('expand')
    } else {
      url.pathname = '/workspace'
    }
  }
  const page = prototypePages[url.pathname as PrototypePath]
  if (url.pathname === '/workspace') url.searchParams.set('view', 'hall')
  return new URL(prototypeRoot + page.file + url.search + url.hash, origin).href
}

/** Only recognized same-origin source documents can change the application route. */
export function applicationRoute(href: string, origin: string): string | null {
  let url: URL
  let path: string
  try {
    url = new URL(href, origin)
    path = decodeURIComponent(url.pathname)
  } catch {
    return null
  }
  if (url.origin !== origin || !path.startsWith(prototypeRoot)) return null
  const requested = path.slice(prototypeRoot.length)
  const file = legacyDocuments.get(requested) ?? requested
  if (file === 'project-list.html') {
    return canonicalRoute('/workspace' + url.search + url.hash, origin)
  }
  let route = Object.entries(prototypePages).find(([, page]) => page.file === file)?.[0]
  if (!route) return null
  if (file === prototypePages['/workspace'].file) {
    route = url.searchParams.get('view') === 'hall' ? '/workspace' : '/tasks'
  }
  return canonicalRoute(route + url.search + url.hash, origin)
}
