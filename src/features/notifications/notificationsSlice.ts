import { createSlice } from '@reduxjs/toolkit'
import type { PayloadAction } from '@reduxjs/toolkit'

export type NotificationType = 'task' | 'alert' | 'adapt' | 'report' | 'system'

export interface NotificationItem {
  id: string
  type: NotificationType
  title: string
  desc: string
  /** 展示用相对时间 */
  time: string
  read: boolean
}

const STORAGE_KEY = 'guiheng-notifications'

/** 预置演示通知（接 WebSocket 后由任务事件/告警事件驱动） */
const SEED: NotificationItem[] = [
  {
    id: 'n1',
    type: 'task',
    title: '「感知鲁棒性测试」执行完成',
    desc: '通过率 94.2%，测试报告已生成',
    time: '10 分钟前',
    read: false,
  },
  {
    id: 'n2',
    type: 'alert',
    title: '性能退化超阈值告警',
    desc: '极端天气场景退化率 -17.53%，已超过阈值 5%',
    time: '1 小时前',
    read: false,
  },
  {
    id: 'n3',
    type: 'adapt',
    title: '模型适配通过',
    desc: '配置规则 rules-v3.yaml 解析校验、沙箱预运行均通过',
    time: '2 小时前',
    read: false,
  },
  {
    id: 'n4',
    type: 'report',
    title: '报告已生成',
    desc: '《夜间场景测试报告》已生成，可前往结果与报告下载',
    time: '3 小时前',
    read: true,
  },
  {
    id: 'n5',
    type: 'system',
    title: '系统维护通知',
    desc: '平台将于本周六 02:00 - 04:00 停机维护',
    time: '昨天',
    read: true,
  },
]

function load(): NotificationItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return JSON.parse(raw) as NotificationItem[]
  } catch {
    /* 数据损坏时回退种子数据 */
  }
  return SEED
}

function persist(items: NotificationItem[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
  } catch {
    /* 存储不可用时静默降级 */
  }
}

interface NotificationsState {
  items: NotificationItem[]
}

const initialState: NotificationsState = { items: load() }

const notificationsSlice = createSlice({
  name: 'notifications',
  initialState,
  reducers: {
    markRead: (state, action: PayloadAction<string>) => {
      const item = state.items.find((n) => n.id === action.payload)
      if (item) item.read = true
      persist(state.items)
    },
    markAllRead: (state) => {
      state.items.forEach((n) => {
        n.read = true
      })
      persist(state.items)
    },
    clearAll: (state) => {
      state.items = []
      persist(state.items)
    },
  },
})

export const { markRead, markAllRead, clearAll } = notificationsSlice.actions
export default notificationsSlice.reducer

type RootWithNotifications = { notifications: NotificationsState }

export const selectNotifications = (state: RootWithNotifications) =>
  state.notifications.items
export const selectUnreadCount = (state: RootWithNotifications) =>
  state.notifications.items.filter((n) => !n.read).length
