import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import type { YakuId } from '../engine/types';
import { YAKU_NAMES } from '../engine/yaku';

/** 補助輪レベル（docs/SPEC.md §5.1） */
export type AssistLevel = 'full' | 'hint' | 'off';
export const ASSIST_LEVELS: readonly AssistLevel[] = ['full', 'hint', 'off'];

interface ProgressData {
  readonly clearedStages: readonly number[];
  /** 和了した役ごとの回数（ドラを除く） */
  readonly yakuCounts: Partial<Record<YakuId, number>>;
  readonly assistLevel: AssistLevel;
  readonly showBadge: boolean;
}

interface ProgressStore extends ProgressData {
  clearStage: (stageId: number) => void;
  recordYaku: (ids: readonly YakuId[]) => void;
  setAssistLevel: (level: AssistLevel) => void;
  setShowBadge: (show: boolean) => void;
  /** 学習の記録だけを消す。表示設定は残す */
  resetProgress: () => void;
}

const DEFAULTS: ProgressData = { clearedStages: [], yakuCounts: {}, assistLevel: 'full', showBadge: true };

/** プライベートモードや容量超過で例外になっても、アプリは保存なしで動き続ける */
const safeStorage: StateStorage = {
  getItem: (name) => {
    try {
      return localStorage.getItem(name);
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    try {
      localStorage.setItem(name, value);
    } catch {
      // 保存できない環境では記録を諦める
    }
  },
  removeItem: (name) => {
    try {
      localStorage.removeItem(name);
    } catch {
      // 同上
    }
  },
};

/** 保存値を検証し、不正な項目だけ初期値に戻す */
function sanitize(raw: unknown): ProgressData {
  if (typeof raw !== 'object' || raw === null) return DEFAULTS;
  const data = raw as Record<string, unknown>;
  const counts = typeof data.yakuCounts === 'object' && data.yakuCounts !== null ? data.yakuCounts : {};
  return {
    clearedStages: Array.isArray(data.clearedStages)
      ? data.clearedStages.filter((id): id is number => Number.isInteger(id))
      : DEFAULTS.clearedStages,
    yakuCounts: Object.fromEntries(
      Object.entries(counts).filter(([id, n]) => Object.hasOwn(YAKU_NAMES, id) && Number.isInteger(n) && n > 0),
    ),
    assistLevel: ASSIST_LEVELS.find((level) => level === data.assistLevel) ?? DEFAULTS.assistLevel,
    showBadge: typeof data.showBadge === 'boolean' ? data.showBadge : DEFAULTS.showBadge,
  };
}

export const useProgressStore = create<ProgressStore>()(
  persist(
    (set) => ({
      ...DEFAULTS,
      clearStage: (stageId) =>
        set((s) => ({ clearedStages: [...new Set([...s.clearedStages, stageId])].sort((a, b) => a - b) })),
      recordYaku: (ids) =>
        set((s) => {
          const yakuCounts = { ...s.yakuCounts };
          for (const id of ids) if (id !== 'dora') yakuCounts[id] = (yakuCounts[id] ?? 0) + 1;
          return { yakuCounts };
        }),
      setAssistLevel: (assistLevel) => set({ assistLevel }),
      setShowBadge: (showBadge) => set({ showBadge }),
      resetProgress: () => set({ clearedStages: [], yakuCounts: {} }),
    }),
    {
      name: 'janstep-progress',
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      partialize: ({ clearedStages, yakuCounts, assistLevel, showBadge }): ProgressData => ({
        clearedStages, yakuCounts, assistLevel, showBadge,
      }),
      merge: (persisted, current) => ({ ...current, ...sanitize(persisted) }),
    },
  ),
);
