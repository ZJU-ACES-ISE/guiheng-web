import { App, Button } from 'antd'
import { House, SquaresFour, BookOpen, Files, Gear, Bell } from '@phosphor-icons/react'
import { useLocation, useNavigate } from 'react-router'
import { Logo } from '@/components/brand/Logo'
import { selectCurrentUser } from '@/features/auth/authSlice'
import { useLogoutMutation } from '@/features/auth/authApi'
import { useAppSelector } from '@/app/hooks'
import { useState } from 'react'
import './app-header.css'

const NAV_ITEMS = [
  { key: '/home', label: '首页', icon: House, asset: 'home' },
  { key: '/workspace', label: '工作台', icon: SquaresFour, asset: 'workbench' },
  { key: '/knowledge', label: '知识库', icon: BookOpen, asset: 'knowledge' },
  { key: '/reports', label: '报告与结果', icon: Files, asset: 'reports' },
  { key: '/system', label: '系统管理', icon: Gear, asset: 'system' },
]

export function AppHeader() {
  const { message } = App.useApp()
  const navigate = useNavigate()
  const location = useLocation()
  const [logout, { isLoading: loggingOut }] = useLogoutMutation()
  const user = useAppSelector(selectCurrentUser)
  const [notifications, setNotifications] = useState(false)
  const onLogout = async () => {
    try {
      await logout().unwrap()
      message.success('已退出登录')
      navigate('/login', { replace: true })
    } catch {
      message.error('退出登录失败，请重试。')
    }
  }
  const activePath = location.pathname.startsWith('/workspace') ? '/workspace' : NAV_ITEMS.find((item) => location.pathname.startsWith(item.key))?.key ?? '/home'
  return (
    <header className="app-header title-spec-header">
      <div className="brand"><Logo /></div>
      <nav className="global-nav liquid-glass-nav" aria-label="全局导航">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon; const active = activePath === item.key
          return <button key={item.key} type="button" className={active ? 'selected' : ''} aria-current={active ? 'page' : undefined} onClick={() => navigate(item.key)}>
            <img className="title-nav-icon title-nav-default" src={`/prototype/title-bar/${item.asset}-default.svg`} width="24" height="24" alt="" />
            <img className="title-nav-icon title-nav-selected" src={`/prototype/title-bar/${item.asset}-selected.svg`} width="24" height="24" alt="" />
            <Icon className="title-nav-fallback" size={22} aria-hidden="true" /><span className="title-nav-label">{item.label}</span>
          </button>
        })}
      </nav>
      <div className="header-user">
        <button type="button" className="title-notification" aria-label="查看通知" onClick={() => setNotifications(!notifications)}><Bell size={22} /></button>
        {notifications && <div className="notification-popover"><strong>通知中心</strong><span>暂无新的系统通知</span></div>}
        <span className="avatar" aria-hidden="true" style={{ backgroundImage: 'url(/prototype/title-bar/user-avatar.png)' }}>{(user?.name ?? 'A')[0]}</span>
        <span id="roleName" title={user?.name}>{user?.name ?? user?.role}</span>
        <Button htmlType="button" disabled={loggingOut} onClick={onLogout}>退出登录</Button>
      </div>
    </header>
  )
}
