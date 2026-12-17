import { createSlice } from '@reduxjs/toolkit'
import type { PayloadAction } from '@reduxjs/toolkit'
import { KNOWLEDGE_SEED } from './mock'
import type { KnowledgeLib } from './types'
import type { RegulationCase } from '@/features/projectDetail/types'

const STORAGE_KEY = 'guiheng-knowledge'

interface KnowledgeState {
  libs: KnowledgeLib[]
}

function load(): KnowledgeState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return JSON.parse(raw) as KnowledgeState
  } catch {
    /* 数据损坏时回退种子数据 */
  }
  return { libs: KNOWLEDGE_SEED }
}

function persist(state: KnowledgeState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ libs: state.libs }))
  } catch {
    /* 存储不可用时静默降级 */
  }
}

const initialState: KnowledgeState = load()

const knowledgeSlice = createSlice({
  name: 'knowledge',
  initialState,
  reducers: {
    /** 新建知识库（用户创建的一律为可编辑、可删除的自定义库） */
    addLib: (state, action: PayloadAction<KnowledgeLib>) => {
      state.libs.push(action.payload)
      persist(state)
    },
    removeLib: (state, action: PayloadAction<{ libId: string }>) => {
      state.libs = state.libs.filter(
        (l) => l.id !== action.payload.libId || !l.deletable,
      )
      persist(state)
    },
    addCase: (
      state,
      action: PayloadAction<{ libId: string; caze: RegulationCase }>,
    ) => {
      const lib = state.libs.find((l) => l.id === action.payload.libId)
      if (!lib || lib.kind !== 'custom') return
      lib.cases.push(action.payload.caze)
      persist(state)
    },
    updateCase: (
      state,
      action: PayloadAction<{ libId: string; caze: RegulationCase }>,
    ) => {
      const lib = state.libs.find((l) => l.id === action.payload.libId)
      if (!lib || lib.kind !== 'custom') return
      const idx = lib.cases.findIndex((c) => c.id === action.payload.caze.id)
      if (idx !== -1) lib.cases[idx] = action.payload.caze
      persist(state)
    },
    removeCase: (
      state,
      action: PayloadAction<{ libId: string; caseId: string }>,
    ) => {
      const lib = state.libs.find((l) => l.id === action.payload.libId)
      if (!lib || lib.kind !== 'custom') return
      lib.cases = lib.cases.filter((c) => c.id !== action.payload.caseId)
      persist(state)
    },
    /** 上传导入用例：按编号去重，返回实际导入数由调用方计算 */
    importCases: (
      state,
      action: PayloadAction<{ libId: string; cases: RegulationCase[] }>,
    ) => {
      const lib = state.libs.find((l) => l.id === action.payload.libId)
      if (!lib || lib.kind !== 'custom') return
      const existing = new Set(lib.cases.map((c) => c.code))
      lib.cases.push(
        ...action.payload.cases.filter((c) => !existing.has(c.code)),
      )
      persist(state)
    },
  },
})

export const { addLib, removeLib, addCase, updateCase, removeCase, importCases } =
  knowledgeSlice.actions
export default knowledgeSlice.reducer

type RootWithKnowledge = { knowledge: KnowledgeState }

export const selectLibs = (state: RootWithKnowledge) => state.knowledge.libs
export const selectLib =
  (libId: string) => (state: RootWithKnowledge) =>
    state.knowledge.libs.find((l) => l.id === libId)
