import { useOutletContext } from 'react-router'
import { getCaseDetail } from '@/features/knowledge/mock'
import { useAppSelector } from '@/app/hooks'
import { selectLibs } from '@/features/knowledge/knowledgeSlice'
import type { RegulationCase } from '@/features/projectDetail/types'

/**
 * 测试内容：法规章节 / 法规原文 / 测试类别 / 测试编号 / 测试步骤 / 预期结果
 * 正式内容待 @李文雪 补充，当前按知识库中的法规模板合成
 */
export function ContentSection() {
  const { caze } = useOutletContext<{ caze: RegulationCase }>()
  const libs = useAppSelector(selectLibs)
  const detail = getCaseDetail(caze, libs)

  return (
    <section className="pd-card">
      <h3 className="pd-card__title">测试内容</h3>
      <div className="cs-fields">
        <div className="cs-field">
          <div className="cs-field__label">法规章节</div>
          <div className="cs-field__value">{detail.chapter}</div>
        </div>
        <div className="cs-field">
          <div className="cs-field__label">法规原文</div>
          <div className="cs-field__quote">{detail.originalText}</div>
        </div>
        <div className="cs-field">
          <div className="cs-field__label">测试类别</div>
          <div className="cs-field__value">{detail.category}</div>
        </div>
        <div className="cs-field">
          <div className="cs-field__label">测试编号</div>
          <div className="cs-field__value cs-field__value--mono">{caze.code}</div>
        </div>
        <div className="cs-field">
          <div className="cs-field__label">测试步骤</div>
          <ol className="cs-steps-list">
            {detail.steps.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </div>
        <div className="cs-field">
          <div className="cs-field__label">预期结果</div>
          <div className="cs-field__value">{detail.expected}</div>
        </div>
      </div>
    </section>
  )
}
