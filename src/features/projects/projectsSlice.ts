import { createSlice } from '@reduxjs/toolkit'
import type { PayloadAction } from '@reduxjs/toolkit'
import type { Project } from './types'

/** 负责人/成员候选项（一期 mock，后续来自用户中心） */
export const MEMBER_CANDIDATES = [
  '刘倩倩',
  '张明',
  '王芳',
  '李强',
  '陈晨',
  '赵磊',
]

const STORAGE_KEY = 'guiheng-projects'

/** 预置演示项目 */
const MOCK_PROJECTS: Project[] = [
  {
    id: 'PRJ-2024-A1B2',
    name: '自动驾驶感知模型鲁棒性测试',
    startDate: '2024-05-15',
    endDate: '2024-08-15',
    owner: '刘倩倩',
    members: ['刘倩倩', '张明', '王芳', '李强'],
    status: 'in_progress',
    createdAt: '2024-05-15T08:30:00.000Z',
  },
  {
    id: 'PRJ-2024-C3D4',
    name: '激光雷达点云目标检测评估',
    startDate: '2024-06-01',
    endDate: '2024-09-30',
    owner: '张明',
    members: ['张明', '陈晨'],
    status: 'in_progress',
    createdAt: '2024-06-01T02:00:00.000Z',
  },
  {
    id: 'PRJ-2024-E5F6',
    name: '毫米波雷达抗干扰测试',
    startDate: '2024-09-10',
    endDate: '2024-12-31',
    owner: '王芳',
    members: ['王芳', '赵磊', '陈晨'],
    status: 'not_started',
    createdAt: '2024-08-20T09:12:00.000Z',
  },
  {
    id: 'PRJ-2024-G7H8',
    name: 'BEVDet-Tiny 基准复测',
    startDate: '2024-03-01',
    endDate: '2024-05-10',
    owner: '刘倩倩',
    members: ['刘倩倩', '李强'],
    status: 'completed',
    createdAt: '2024-02-28T06:45:00.000Z',
  },
  {
    id: 'PRJ-2024-I9J0',
    name: '极端天气场景感知退化分析',
    startDate: '2024-07-01',
    endDate: '2024-10-15',
    owner: '李强',
    members: ['李强', '张明', '赵磊'],
    status: 'paused',
    createdAt: '2024-06-25T11:20:00.000Z',
  },
]

function loadProjects(): Project[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return JSON.parse(raw) as Project[]
  } catch {
    /* 数据损坏时回退 mock */
  }
  return MOCK_PROJECTS
}

function persist(list: Project[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list))
  } catch {
    /* 存储不可用时静默降级 */
  }
}

interface ProjectsState {
  list: Project[]
}

const initialState: ProjectsState = {
  list: loadProjects(),
}

const projectsSlice = createSlice({
  name: 'projects',
  initialState,
  reducers: {
    addProject: (state, action: PayloadAction<Project>) => {
      state.list.unshift(action.payload)
      persist(state.list)
    },
    updateProject: (state, action: PayloadAction<Project>) => {
      const idx = state.list.findIndex((p) => p.id === action.payload.id)
      if (idx !== -1) state.list[idx] = action.payload
      persist(state.list)
    },
  },
})

export const { addProject, updateProject } = projectsSlice.actions
export default projectsSlice.reducer

export const selectProjects = (state: { projects: ProjectsState }) =>
  state.projects.list
