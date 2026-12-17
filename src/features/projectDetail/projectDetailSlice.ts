import { createSlice } from '@reduxjs/toolkit'
import type { PayloadAction } from '@reduxjs/toolkit'
import { KNOWLEDGE_SEED } from '@/features/knowledge/mock'
import type {
  AdaptationState,
  MetricThreshold,
  ProjectFile,
  RegulationCase,
  TestReport,
  TestTask,
} from './types'

const STORAGE_KEY = 'guiheng-project-detail'

interface ProjectDetailState {
  /** projectId → 附件列表 */
  files: Record<string, ProjectFile[]>
  /** projectId → 适配进度 */
  adaptation: Record<string, AdaptationState>
  /** projectId → 测试任务列表 */
  tasks: Record<string, TestTask[]>
  /** projectId → 指标阈值配置 */
  metricConfig: Record<string, MetricThreshold[]>
  /** projectId → 测试报告列表 */
  reports: Record<string, TestReport[]>
}

/** 默认指标阈值（指标全集待梳理后扩充） */
export const DEFAULT_METRICS: MetricThreshold[] = [
  { key: 'map50', name: 'mAP@0.5', comparator: 'gte', value: 0.75, unit: '', enabled: true },
  { key: 'map5095', name: 'mAP@0.5:0.95', comparator: 'gte', value: 0.5, unit: '', enabled: true },
  { key: 'degradation', name: '性能退化率', comparator: 'lte', value: 5, unit: '%', enabled: true },
  { key: 'latency', name: '推理延迟', comparator: 'lte', value: 50, unit: 'ms', enabled: true },
  { key: 'ood', name: 'OOD 检测率', comparator: 'lte', value: 3, unit: '%', enabled: false },
  { key: 'sigma', name: '扰动强度 σ', comparator: 'lte', value: 0.1, unit: '', enabled: false },
]

/** 预置演示数据：首个项目带 3 个任务和若干用例 */
function seedTasks(): Record<string, TestTask[]> {
  const regs = KNOWLEDGE_SEED
  return {
    'PRJ-2024-A1B2': [
      {
        id: 'TASK-SEED-01',
        name: '感知鲁棒性测试',
        createdAt: '2024-05-16T02:00:00.000Z',
        cases: [regs[0].cases[0], regs[0].cases[4], regs[3].cases[1]],
      },
      {
        id: 'TASK-SEED-02',
        name: '夜间场景测试',
        createdAt: '2024-05-20T09:30:00.000Z',
        cases: [regs[0].cases[4]],
      },
      {
        id: 'TASK-SEED-03',
        name: '极端天气测试',
        createdAt: '2024-06-02T07:10:00.000Z',
        cases: [regs[1].cases[1]],
      },
    ],
  }
}

/** 预置演示报告：首个项目 6 份（对齐原型图卡片数量） */
function seedReports(): Record<string, TestReport[]> {
  return {
    'PRJ-2024-A1B2': [
      {
        id: 'RPT-SEED-01',
        name: '感知鲁棒性测试报告',
        taskName: '感知鲁棒性测试',
        createdAt: '2024-06-28T09:30:00.000Z',
        format: 'PDF',
        size: 4.2 * 1024 * 1024,
      },
      {
        id: 'RPT-SEED-02',
        name: '夜间场景测试报告',
        taskName: '夜间场景测试',
        createdAt: '2024-06-20T14:12:00.000Z',
        format: 'PDF',
        size: 3.6 * 1024 * 1024,
      },
      {
        id: 'RPT-SEED-03',
        name: '极端天气测试报告',
        taskName: '极端天气测试',
        createdAt: '2024-06-15T08:45:00.000Z',
        format: 'PDF',
        size: 5.1 * 1024 * 1024,
      },
      {
        id: 'RPT-SEED-04',
        name: '鲁棒性回归周报 W26',
        taskName: '感知鲁棒性测试',
        createdAt: '2024-06-28T18:00:00.000Z',
        format: 'HTML',
        size: 0.8 * 1024 * 1024,
      },
      {
        id: 'RPT-SEED-05',
        name: '基准对比分析报告 v2.1.0',
        taskName: '感知鲁棒性测试',
        createdAt: '2024-06-10T11:20:00.000Z',
        format: 'PDF',
        size: 6.4 * 1024 * 1024,
      },
      {
        id: 'RPT-SEED-06',
        name: '极端天气复测报告',
        taskName: '极端天气测试',
        createdAt: '2024-06-30T03:15:00.000Z',
        format: 'PDF',
        size: 4.8 * 1024 * 1024,
      },
    ],
  }
}

function load(): ProjectDetailState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      // 兼容旧版本存储：缺省的字段回退默认值
      const parsed = JSON.parse(raw) as Partial<ProjectDetailState>
      return {
        files: parsed.files ?? {},
        adaptation: parsed.adaptation ?? {},
        tasks: parsed.tasks ?? {},
        metricConfig: parsed.metricConfig ?? {},
        reports: parsed.reports ?? seedReports(),
      }
    }
  } catch {
    /* 数据损坏时回退种子数据 */
  }
  return {
    files: {},
    adaptation: {},
    tasks: seedTasks(),
    metricConfig: {},
    reports: seedReports(),
  }
}

function persist(state: ProjectDetailState) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        files: state.files,
        adaptation: state.adaptation,
        tasks: state.tasks,
        metricConfig: state.metricConfig,
        reports: state.reports,
      }),
    )
  } catch {
    /* 存储不可用时静默降级 */
  }
}

const initialState: ProjectDetailState = load()

const projectDetailSlice = createSlice({
  name: 'projectDetail',
  initialState,
  reducers: {
    addFile: (
      state,
      action: PayloadAction<{ projectId: string; file: ProjectFile }>,
    ) => {
      const { projectId, file } = action.payload
      ;(state.files[projectId] ??= []).unshift(file)
      persist(state)
    },
    removeFile: (
      state,
      action: PayloadAction<{ projectId: string; fileId: string }>,
    ) => {
      const { projectId, fileId } = action.payload
      state.files[projectId] = (state.files[projectId] ?? []).filter(
        (f) => f.id !== fileId,
      )
      persist(state)
    },
    setAdaptation: (
      state,
      action: PayloadAction<{ projectId: string } & AdaptationState>,
    ) => {
      const { projectId, step, ruleFile } = action.payload
      state.adaptation[projectId] = { step, ruleFile }
      persist(state)
    },
    setMetricConfig: (
      state,
      action: PayloadAction<{ projectId: string; metrics: MetricThreshold[] }>,
    ) => {
      const { projectId, metrics } = action.payload
      state.metricConfig[projectId] = metrics
      persist(state)
    },
    removeReport: (
      state,
      action: PayloadAction<{ projectId: string; reportId: string }>,
    ) => {
      const { projectId, reportId } = action.payload
      state.reports[projectId] = (state.reports[projectId] ?? []).filter(
        (r) => r.id !== reportId,
      )
      persist(state)
    },
    addTask: (
      state,
      action: PayloadAction<{ projectId: string; task: TestTask }>,
    ) => {
      const { projectId, task } = action.payload
      ;(state.tasks[projectId] ??= []).push(task)
      persist(state)
    },
    removeTask: (
      state,
      action: PayloadAction<{ projectId: string; taskId: string }>,
    ) => {
      const { projectId, taskId } = action.payload
      state.tasks[projectId] = (state.tasks[projectId] ?? []).filter(
        (t) => t.id !== taskId,
      )
      persist(state)
    },
    addCases: (
      state,
      action: PayloadAction<{
        projectId: string
        taskId: string
        cases: RegulationCase[]
      }>,
    ) => {
      const { projectId, taskId, cases } = action.payload
      const task = (state.tasks[projectId] ?? []).find((t) => t.id === taskId)
      if (!task) return
      const existing = new Set(task.cases.map((c) => c.id))
      task.cases.push(...cases.filter((c) => !existing.has(c.id)))
      persist(state)
    },
    removeCase: (
      state,
      action: PayloadAction<{
        projectId: string
        taskId: string
        caseId: string
      }>,
    ) => {
      const { projectId, taskId, caseId } = action.payload
      const task = (state.tasks[projectId] ?? []).find((t) => t.id === taskId)
      if (!task) return
      task.cases = task.cases.filter((c) => c.id !== caseId)
      persist(state)
    },
  },
})

export const {
  addFile,
  removeFile,
  setAdaptation,
  setMetricConfig,
  addTask,
  removeTask,
  addCases,
  removeCase,
  removeReport,
} = projectDetailSlice.actions
export default projectDetailSlice.reducer

const EMPTY_FILES: ProjectFile[] = []
const EMPTY_TASKS: TestTask[] = []
const EMPTY_REPORTS: TestReport[] = []

type RootWithDetail = { projectDetail: ProjectDetailState }

export const selectFiles =
  (projectId: string) => (state: RootWithDetail) =>
    state.projectDetail.files[projectId] ?? EMPTY_FILES

export const selectAdaptation =
  (projectId: string) => (state: RootWithDetail): AdaptationState =>
    state.projectDetail.adaptation[projectId] ?? { step: 0 }

export const selectMetricConfig =
  (projectId: string) => (state: RootWithDetail): MetricThreshold[] =>
    state.projectDetail.metricConfig[projectId] ?? DEFAULT_METRICS

export const selectTasks =
  (projectId: string) => (state: RootWithDetail) =>
    state.projectDetail.tasks[projectId] ?? EMPTY_TASKS

export const selectReports =
  (projectId: string) => (state: RootWithDetail) =>
    state.projectDetail.reports[projectId] ?? EMPTY_REPORTS
