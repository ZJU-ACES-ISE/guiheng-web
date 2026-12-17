export function authFailure(error: unknown, action: '登录' | '注册') {
  const failure = error as { status?: number | string; data?: { message?: string; code?: string } }
  if (failure?.status === 404 || failure?.data?.code === 'INTEGRATION_ROUTE_UNAVAILABLE')
    return '服务器尚未提供' + action + '服务。'
  if (action === '注册' && failure?.status === 409) return '这个邮箱已经注册。'
  if (failure?.status === 401 || failure?.status === 403)
    return action === '登录' ? '邮箱或密码有误，或账号暂无访问权限。' : '服务器拒绝注册。'
  return failure?.data?.message || action + '请求未完成，请稍后重试。'
}
