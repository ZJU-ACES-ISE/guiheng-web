import { useState } from 'react'
import { Tabs } from 'antd'
import { LoginForm } from './LoginForm'
import { RegisterForm } from './RegisterForm'
import { BrandPanel } from './BrandPanel'
import './auth.css'

type AuthMode = 'login' | 'register'

/**
 * 认证页：统一蓝色背景内的品牌视觉和登录/注册卡片
 * 视觉对齐原型：浅灰底、白色柔和卡片、品牌蓝强调、中文工作台语境
 */
export function AuthPage() {
  const [mode, setMode] = useState<AuthMode>('login')

  return (
    <div className="auth-page">
      <div className="auth-layout">
        <BrandPanel />
        <div className="auth-panel">
          <div className="auth-card">
            <h1 className="auth-card__title">
              {mode === 'login' ? '欢迎回来' : '创建账号'}
            </h1>
            <p className="auth-card__subtitle">
              {mode === 'login'
                ? '登录规衡AI，继续你的鲁棒性测试任务'
                : '注册规衡AI账号，开始模型鲁棒性评估'}
            </p>
            <Tabs
              className="auth-tabs"
              activeKey={mode}
              onChange={(key) => setMode(key as AuthMode)}
              items={[
                { key: 'login', label: '登录' },
                { key: 'register', label: '注册' },
              ]}
            />
            {mode === 'login' ? (
              <LoginForm />
            ) : (
              <RegisterForm onSuccess={() => setMode('login')} />
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
