import { App, Button, Checkbox, Form, Input } from 'antd'
import { EnvelopeSimple, LockKey, User } from '@phosphor-icons/react'
import { z } from 'zod'
import { authFailure } from '@/features/auth/failure'
import { useRegisterMutation } from '@/features/auth/authApi'

const passwordSchema = z
  .string()
  .min(8, '密码至少 8 位')
  .regex(/[a-zA-Z]/, '需包含字母')
  .regex(/\d/, '需包含数字')

interface RegisterFormValues {
  name: string
  email: string
  password: string
  confirm: string
  agreement: boolean
}

interface RegisterFormProps {
  onSuccess: () => void
}

/**
 * 注册表单：Ant Design Form 承载布局与交互，
 * 密码强度规则使用 Zod 校验（演示 Schema 校验接入方式）
 */
export function RegisterForm({ onSuccess }: RegisterFormProps) {
  const { message } = App.useApp()
  const [register, { isLoading }] = useRegisterMutation()

  const onFinish = async (values: RegisterFormValues) => {
    try {
      await register({
        name: values.name,
        email: values.email,
        password: values.password,
      }).unwrap()
      message.success('注册成功，请使用新账号登录')
      onSuccess()
    } catch (error) {
      message.error(authFailure(error, '注册'))
    }
  }

  return (
    <Form<RegisterFormValues>
      className="auth-form"
      layout="vertical"
      size="large"
      requiredMark={false}
      onFinish={onFinish}
    >
      <Form.Item
        name="name"
        label="姓名"
        rules={[
          { required: true, message: '请输入姓名' },
          { min: 2, message: '姓名至少 2 个字符' },
        ]}
      >
        <Input
          prefix={<User size={18} />}
          placeholder="你的姓名或昵称"
          autoComplete="name"
        />
      </Form.Item>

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
          {
            validator: (_, value: string) => {
              if (!value) return Promise.resolve()
              const result = passwordSchema.safeParse(value)
              return result.success
                ? Promise.resolve()
                : Promise.reject(new Error(result.error.issues[0].message))
            },
          },
        ]}
      >
        <Input.Password
          prefix={<LockKey size={18} />}
          placeholder="至少 8 位，含字母和数字"
          autoComplete="new-password"
        />
      </Form.Item>

      <Form.Item
        name="confirm"
        label="确认密码"
        dependencies={['password']}
        rules={[
          { required: true, message: '请再次输入密码' },
          ({ getFieldValue }) => ({
            validator: (_, value) =>
              !value || getFieldValue('password') === value
                ? Promise.resolve()
                : Promise.reject(new Error('两次输入的密码不一致')),
          }),
        ]}
      >
        <Input.Password
          prefix={<LockKey size={18} />}
          placeholder="再次输入密码"
          autoComplete="new-password"
        />
      </Form.Item>

      <Form.Item
        name="agreement"
        valuePropName="checked"
        rules={[
          {
            validator: (_, value) =>
              value
                ? Promise.resolve()
                : Promise.reject(new Error('请先阅读并同意服务协议')),
          },
        ]}
        style={{ marginBottom: 12 }}
      >
        <Checkbox>
          <span style={{ fontSize: 13 }}>
            我已阅读并同意<a>《服务协议》</a>和<a>《隐私政策》</a>
          </span>
        </Checkbox>
      </Form.Item>

      <Form.Item style={{ marginBottom: 0 }}>
        <Button
          type="primary"
          htmlType="submit"
          block
          loading={isLoading}
          className="auth-submit"
        >
          注 册
        </Button>
      </Form.Item>
    </Form>
  )
}
