import { Badge, Dropdown, Empty } from 'antd'
import {
  Bell,
  CheckCircle,
  Cube,
  FileText,
  Info,
  WarningCircle,
} from '@phosphor-icons/react'
import { useAppDispatch, useAppSelector } from '@/app/hooks'
import {
  clearAll,
  markAllRead,
  markRead,
  selectNotifications,
  selectUnreadCount,
} from '@/features/notifications/notificationsSlice'
import type { NotificationType } from '@/features/notifications/notificationsSlice'

const TYPE_META: Record<NotificationType, { Icon: typeof Info; color: string; bg: string }> = {
  task: { Icon: CheckCircle, color: '#059669', bg: 'rgba(5, 150, 105, 0.1)' },
  alert: { Icon: WarningCircle, color: '#D97706', bg: 'rgba(217, 119, 6, 0.1)' },
  adapt: { Icon: Cube, color: '#2E5BFF', bg: 'rgba(46, 91, 255, 0.09)' },
  report: { Icon: FileText, color: '#7C3AED', bg: 'rgba(124, 58, 237, 0.09)' },
  system: { Icon: Info, color: '#6B7280', bg: 'rgba(107, 114, 128, 0.1)' },
}

/**
 * 顶栏通知中心：铃铛 + 未读角标，点击弹出下拉通知面板
 * 支持单条已读 / 全部已读 / 清空；接 WebSocket 后由事件流驱动
 */
export function NotificationBell() {
  const dispatch = useAppDispatch()
  const items = useAppSelector(selectNotifications)
  const unread = useAppSelector(selectUnreadCount)

  const panel = (
    <div className="gh-notif">
      <div className="gh-notif__head">
        <span className="gh-notif__title">
          通知
          {unread > 0 && <span className="gh-notif__count">{unread} 条未读</span>}
        </span>
        {unread > 0 && (
          <button
            type="button"
            className="gh-notif__action"
            onClick={() => dispatch(markAllRead())}
          >
            全部已读
          </button>
        )}
      </div>

      <div className="gh-notif__list">
        {items.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="暂无通知"
            style={{ padding: '32px 0' }}
          />
        ) : (
          items.map((n) => {
            const meta = TYPE_META[n.type]
            const Icon = meta.Icon
            return (
              <button
                key={n.id}
                type="button"
                className={`gh-notif__item${n.read ? '' : ' gh-notif__item--unread'}`}
                onClick={() => dispatch(markRead(n.id))}
              >
                <span
                  className="gh-notif__icon"
                  style={{ color: meta.color, background: meta.bg }}
                >
                  <Icon size={17} weight="fill" />
                </span>
                <span className="gh-notif__main">
                  <span className="gh-notif__item-title">{n.title}</span>
                  <span className="gh-notif__desc">{n.desc}</span>
                  <span className="gh-notif__time">{n.time}</span>
                </span>
                {!n.read && <span className="gh-notif__dot" />}
              </button>
            )
          })
        )}
      </div>

      {items.length > 0 && (
        <div className="gh-notif__foot">
          <button
            type="button"
            className="gh-notif__action gh-notif__action--muted"
            onClick={() => dispatch(clearAll())}
          >
            清空通知
          </button>
        </div>
      )}
    </div>
  )

  return (
    <Dropdown
      trigger={['click']}
      placement="bottomRight"
      dropdownRender={() => panel}
    >
      <button type="button" className="gh-notif__trigger" aria-label="通知">
        <Badge count={unread} size="small" offset={[-2, 4]}>
          <Bell size={22} className="gh-header__bell" />
        </Badge>
      </button>
    </Dropdown>
  )
}
