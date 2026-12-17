import { App, Button, Checkbox, Divider, Form, Input } from 'antd'
import { EnvelopeSimple, LockKey, GithubLogo, GoogleLogo } from '@phosphor-icons/react'
import { useLocation, useNavigate } from 'react-router'
import { useLoginMutation } from '@/features/auth/authApi'
import { authFailure } from '@/features/auth/failure'
import { setCredentials } from '@/features/auth/authSlice'
import { useAppDispatch } from '@/app/hooks'

interface LoginFormValues {
  email: string
  password: string
  remember: boolean
}

/**
 * 登录表单：Ant Design Form + 内置校验规则
 */
export function LoginForm() {
  const { message } = App.useApp()
  const navigate = useNavigate()
  const location = useLocation()
  const dispatch = useAppDispatch()
  const [login, { isLoading }] = useLoginMutation()

  const onFinish = async (values: LoginFormValues) => {
    try {
      const res = await login({
        email: values.email,
        password: values.password,
        remember: values.remember,
      }).unwrap()
      dispatch(setCredentials(res))
      message.success(`欢迎回来，${res.user.name}`)
      const from: unknown = location.state?.from
      const destination = typeof from === 'string' && from.startsWith('/') && !from.startsWith('//')
        ? from : '/workspace'
      navigate(destination, { replace: true })
    } catch (error) {
      message.error(authFailure(error, '登录'))
    }
  }

  return (
    <Form<LoginFormValues>
      className="auth-form"
      layout="vertical"
      size="large"
      requiredMark={false}
      initialValues={{ remember: true }}
      onFinish={onFinish}
    >
      <Form.Item
        name="email"
        label="邮箱"
        rules={[
          { required: true, message: '请输入邮箱' },
          { type: 'email', message: '邮箱格式不正确' },
        ]}
      >
        <Input
          prefix={<EnvelopeSimple size={18} />}
          placeholder="name@example.com"
          autoComplete="email"
        />
      </Form.Item>

      <Form.Item
        name="password"
        label="密码"
        rules={[
          { required: true, message: '请输入密码' },
          { min: 6, message: '密码至少 6 位' },
        ]}
      >
        <Input.Password
          prefix={<LockKey size={18} />}
          placeholder="请输入密码"
          autoComplete="current-password"
        />
      </Form.Item>

      <div className="auth-form__row">
        <Form.Item name="remember" valuePropName="checked" noStyle>
          <Checkbox>记住我</Checkbox>
        </Form.Item>
        <Button type="link" className="auth-form__link">
          忘记密码？
        </Button>
      </div>

      <Form.Item style={{ marginBottom: 12, marginTop: 8 }}>
        <Button
          type="primary"
          htmlType="submit"
          block
          loading={isLoading}
          className="auth-submit"
        >
          登 录
        </Button>
      </Form.Item>

      <Divider plain className="auth-divider">
        或使用以下方式
      </Divider>
      <div className="auth-third-party">
        <Button aria-label="GitHub 登录" icon={<GithubLogo size={22} />} />
        <Button aria-label="Google 登录" icon={<GoogleLogo size={22} />} />
      </div>
    </Form>
  )
}
