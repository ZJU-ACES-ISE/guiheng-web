import type { ThemeConfig } from 'antd'
import { tokens } from './tokens'

/**
 * Ant Design 品牌主题映射
 * 仅覆盖视觉层 Token，业务组件尽量使用 antd 默认行为
 */
export const antdTheme: ThemeConfig = {
  token: {
    colorPrimary: tokens.colorPrimary,
    colorInfo: tokens.colorPrimary,
    colorSuccess: tokens.colorSuccess,
    colorWarning: tokens.colorWarning,
    colorError: tokens.colorError,
    colorBgLayout: tokens.colorBgLayout,
    colorText: tokens.colorTextPrimary,
    colorTextSecondary: tokens.colorTextSecondary,
    colorTextTertiary: tokens.colorTextTertiary,
    colorBorder: tokens.colorBorder,
    colorBorderSecondary: tokens.colorBorder,
    borderRadius: tokens.radiusControl,
    fontFamily: tokens.fontFamily,
    fontSize: 14,
    controlHeight: 40,
  },
  components: {
    Button: {
      controlHeight: 40,
      fontWeight: 500,
      primaryShadow: '0 4px 12px rgba(46, 91, 255, 0.24)',
    },
    Input: {
      controlHeight: 40,
      activeShadow: '0 0 0 3px rgba(46, 91, 255, 0.12)',
    },
    Card: {
      borderRadiusLG: tokens.radiusCard,
      boxShadowTertiary: tokens.shadowCard,
    },
    Tabs: {
      itemSelectedColor: tokens.colorPrimary,
      inkBarColor: tokens.colorPrimary,
    },
  },
}
