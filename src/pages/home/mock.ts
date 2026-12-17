/**
 * 首页监控大屏 mock 数据
 * 一期前端独立交付；契约就绪后迁移至 RTK Query 服务端数据层
 */
export const dashboardMock = {
  /** 测试已运行时长基准（秒）：03天 09小时 17分 38秒 */
  runtimeBaseSec: 3 * 86400 + 9 * 3600 + 17 * 60 + 38,

  model: {
    name: 'BEVDet-Tiny v2.1.0',
    version: 'v2.1.0-240515',
    framework: 'PyTorch 2.2.1',
    dataset: 'NuScenes 1.0',
    coverage: '100%',
    connected: true,
  },

  task: {
    name: '自动驾驶感知模型鲁棒性测试',
    status: '运行中',
    progress: 68.268,
    done: '1,256 / 1,842',
    eta: '02:17:36',
    startedAt: '2024-05-15 08:30',
  },

  monitor: {
    ood: { label: 'OOD 检测率', value: '2.8%', delta: '0.6%', dir: 'down' as const, tone: 'info' as const },
    intensity: { label: '扰动强度', value: '0.080', delta: '0.012', dir: 'up' as const, tone: 'danger' as const },
    degradation: { label: '性能退化', value: '-17.53%', delta: '3.1%', dir: 'down' as const, tone: 'danger' as const },
  },

  /** 性能退化趋势（%） */
  trend: [
    { v: -2.1 }, { v: -4.6 }, { v: -6.2 }, { v: -5.4 }, { v: -7.8 },
    { v: -9.5 }, { v: -8.7 }, { v: -11.2 }, { v: -13.0 }, { v: -12.2 },
    { v: -15.1 }, { v: -17.5 },
  ],
  /** 退化告警阈值（%） */
  trendThreshold: -10,

  /** 扰动强度分布 */
  dist: [
    { v: 0.012 }, { v: 0.02 }, { v: 0.034 }, { v: 0.028 }, { v: 0.05 },
    { v: 0.062 }, { v: 0.085 }, { v: 0.07 }, { v: 0.12 }, { v: 0.15 },
    { v: 0.11 }, { v: 0.088 },
  ],
  /** 分布图中标红的起始下标（高强度退化区间） */
  distAccentFrom: 8,

  scenarios: [
    { key: 'city', name: '城市道路', value: '42.3%' },
    { key: 'highway', name: '高速公路', value: '42.3%' },
    { key: 'rural', name: '乡村公路', value: '42.3%' },
    { key: 'weather', name: '极端天气', value: '42.3%' },
    { key: 'night', name: '夜间场景', value: '42.3%' },
    { key: 'highway2', name: '高速公路', value: '42.3%' },
  ],
}
