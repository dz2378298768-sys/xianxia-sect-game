import type { SectLevel } from '@/types/game';
import type { ClockSnapshot } from '@/store/clockStore';
import type { GameState } from '@/store/gameStore';
import type { ReformSnapshot } from '@/store/reformStore';

/** 存档槽位数量 */
export const SAVE_SLOT_COUNT = 6;
/** 手动存档格式号。格式变更时旧存档直接拒绝读取，不做迁移。 */
export const CURRENT_SAVE_FORMAT_VERSION = 2;
export const UNSUPPORTED_SAVE_VERSION_MESSAGE = '存档版本不支持，请重开新档';
/** localStorage 键：存档槽位元数据 + 完整快照 */
const SLOTS_KEY = 'sect-save-slots';

/** 单个存档槽位的摘要信息（用于列表展示） */
export interface SaveSlotMeta {
  index: number;
  sectName: string;
  sectLevel: SectLevel;
  year: number;
  month: number;
  discipleCount: number;
  spiritStones: number;
  timestamp: number;
}

/** 存档内的完整游戏状态快照（读档侧按字段存在性逐项校验兜底） */
export type SaveSnapshot = Partial<GameState> & {
  reformSnapshot?: Partial<ReformSnapshot>;
};

/** 完整存档槽位：摘要 + 游戏状态快照 */
interface SaveSlot extends SaveSlotMeta {
  formatVersion?: number;
  /** 时钟日内进度快照。旧档缺失时读档方按月初暂停处理。 */
  clockSnapshot?: ClockSnapshot;
  snapshot: SaveSnapshot;
}

export type GameStateLike = {
  year: number;
  month: number;
  sectName?: string;
  sectLevel: SectLevel;
  reputation?: number;
  spiritStones: number;
  disciples: unknown[];
  buildings?: unknown[];
};

/** 从游戏状态提取存档摘要（纯函数，可独立测试） */
export function extractSlotMeta(state: GameStateLike, index = 0): SaveSlotMeta {
  return {
    index,
    sectName: state.sectName && state.sectName.trim() ? state.sectName.trim() : '修仙宗门',
    sectLevel: state.sectLevel,
    year: state.year,
    month: state.month,
    discipleCount: state.disciples.length,
    spiritStones: Math.floor(state.spiritStones),
    timestamp: Date.now(),
  };
}

/** 读取所有槽位的摘要（空槽位为 null），默认使用 localStorage */
export function getSlots(storage: Storage = getLocalStorage()): (SaveSlotMeta | null)[] {
  const raw = storage.getItem(SLOTS_KEY);
  if (!raw) return new Array(SAVE_SLOT_COUNT).fill(null);
  try {
    const arr = JSON.parse(raw) as (SaveSlot | null)[];
    // 补齐到 6 个槽位
    const result: (SaveSlotMeta | null)[] = new Array(SAVE_SLOT_COUNT).fill(null);
    for (let i = 0; i < SAVE_SLOT_COUNT && i < arr.length; i++) {
      if (arr[i]) {
        const { snapshot: _snapshot, ...meta } = arr[i]!;
        result[i] = meta;
      }
    }
    return result;
  } catch {
    return new Array(SAVE_SLOT_COUNT).fill(null);
  }
}

/** 保存当前游戏状态到指定槽位；clockSnapshot 传入时钟日内进度快照 */
export function saveToSlot(index: number, state: GameStateLike, storage: Storage = getLocalStorage(), clockSnapshot?: ClockSnapshot): void {
  if (index < 0 || index >= SAVE_SLOT_COUNT) return;
  const slots = readRawSlots(storage);
  const meta = extractSlotMeta(state, index);
  slots[index] = { ...meta, formatVersion: CURRENT_SAVE_FORMAT_VERSION, clockSnapshot, snapshot: JSON.parse(JSON.stringify(state)) };
  storage.setItem(SLOTS_KEY, JSON.stringify(slots));
}

export type LoadSlotResult =
  | { ok: true; snapshot: SaveSnapshot; clockSnapshot?: ClockSnapshot }
  | { ok: false; reason: 'empty' | 'unsupported_version' };

/** 从指定槽位加载状态；空槽与不支持的存档版本分别返回明确结果。 */
export function loadFromSlot(index: number, storage: Storage = getLocalStorage()): LoadSlotResult {
  const slots = readRawSlots(storage);
  const slot = slots[index];
  if (!slot) return { ok: false, reason: 'empty' };
  if (slot.formatVersion !== CURRENT_SAVE_FORMAT_VERSION) return { ok: false, reason: 'unsupported_version' };
  return { ok: true, snapshot: slot.snapshot, clockSnapshot: slot.clockSnapshot };
}

/** 删除指定槽位 */
export function deleteSlot(index: number, storage: Storage = getLocalStorage()): void {
  if (index < 0 || index >= SAVE_SLOT_COUNT) return;
  const slots = readRawSlots(storage);
  slots[index] = null;
  storage.setItem(SLOTS_KEY, JSON.stringify(slots));
}

/** 读取原始槽位数组（含快照） */
function readRawSlots(storage: Storage): (SaveSlot | null)[] {
  const raw = storage.getItem(SLOTS_KEY);
  if (!raw) return new Array(SAVE_SLOT_COUNT).fill(null);
  try {
    const arr = JSON.parse(raw) as (SaveSlot | null)[];
    const result: (SaveSlot | null)[] = new Array(SAVE_SLOT_COUNT).fill(null);
    for (let i = 0; i < SAVE_SLOT_COUNT && i < arr.length; i++) {
      result[i] = arr[i] ?? null;
    }
    return result;
  } catch {
    return new Array(SAVE_SLOT_COUNT).fill(null);
  }
}

/** 安全获取 localStorage（SSR/node 环境回退） */
function getLocalStorage(): Storage {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  // node 测试环境无 localStorage，返回抛错的占位（生产代码不会走到这里）
  throw new Error('localStorage 不可用');
}
