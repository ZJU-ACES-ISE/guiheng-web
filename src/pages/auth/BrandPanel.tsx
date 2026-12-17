import camMark from '@/assets/cam-mark.png'

/**
 * 登录页左侧品牌视觉面板
 * 呼应原型首页的指标卡语言：LiDAR / CAM / ODD / 鲁棒性监测
 */
export function BrandPanel() {
  return (
    <div className="auth-brand">
      <div className="auth-brand__logo">
        <img className="auth-brand__logo-mark" src={camMark} width={54} height={35} alt="" />
        <div className="auth-brand__logo-name">规衡AI</div>
      </div>

      <div className="auth-brand__hero">
        <h2 className="auth-brand__title">
          让每一次模型测试
          <br />
          都<em>可追溯</em>、<em>可复核</em>、<em>可信赖</em>
        </h2>
        <p className="auth-brand__desc">
          面向智能驾驶与具身智能的鲁棒性测试平台，覆盖扰动注入、
          基准对比、证据链追溯与合规报告的全流程。
        </p>
        <div className="auth-brand__metrics">
          <div className="brand-metric">
            <div className="brand-metric__label">OOD 检测率</div>
            <div className="brand-metric__value">2.8%</div>
          </div>
          <div className="brand-metric">
            <div className="brand-metric__label">扰动强度</div>
            <div className="brand-metric__value">0.080</div>
          </div>
          <div className="brand-metric">
            <div className="brand-metric__label">性能退化</div>
            <div className="brand-metric__value brand-metric__value--down">
              -17.53%
            </div>
          </div>
          <div className="brand-metric">
            <div className="brand-metric__label">场景覆盖</div>
            <div className="brand-metric__value brand-metric__value--up">
              100%
            </div>
          </div>
        </div>
      </div>

      <div className="auth-brand__foot">
        © 2026 规衡AI · 鲁棒性测试与合规追溯平台
      </div>
    </div>
  )
}
