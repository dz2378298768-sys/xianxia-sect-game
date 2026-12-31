import { ADULT_AGE } from '@/utils/gameLogic';

/**
 * 派遣/探索资格唯一判定入口（契约 5 第 1 条）。
 *
 * store 的 action 与 UI 的候选人过滤共同调用这里的纯函数，
 * 禁止 UI 再手写第二份条件（历史上因此漏掉 ADULT_AGE 或 isLearningSecret）。
 */
export interface DispatchCandidate {
  age: number;
  onTrialId?: string | null;
  isBreakingThrough?: boolean;
  isLearningSecret?: boolean;
}

export interface EligibilityResult {
  ok: boolean;
  reason?: string;
}

interface EligibilityWording {
  minor: string;
  onTrial: string;
  breakthrough: string;
  learningSecret: string;
}

const TRIAL_WORDING: EligibilityWording = {
  minor: '未成年弟子尚不能外出试炼',
  onTrial: '该弟子正在执行其他试炼',
  breakthrough: '该弟子正在突破中',
  learningSecret: '该弟子正在学习秘籍',
};

const EXPLORE_WORDING: EligibilityWording = {
  minor: '未成年弟子尚不能外出探索',
  onTrial: '该弟子已在执行任务',
  breakthrough: '该弟子正在突破',
  learningSecret: '该弟子正在闭关学习秘籍，无法外出探索',
};

function checkCandidate(disciple: DispatchCandidate, wording: EligibilityWording): EligibilityResult {
  if (!Number.isFinite(disciple.age) || disciple.age < ADULT_AGE) return { ok: false, reason: wording.minor };
  if (disciple.onTrialId) return { ok: false, reason: wording.onTrial };
  if (disciple.isBreakingThrough) return { ok: false, reason: wording.breakthrough };
  if (disciple.isLearningSecret) return { ok: false, reason: wording.learningSecret };
  return { ok: true };
}

/** 普通试炼可派遣判定（成年、无在途试炼、非突破中、非学秘籍中） */
export function canDispatchTrial(disciple: DispatchCandidate): EligibilityResult {
  return checkCandidate(disciple, TRIAL_WORDING);
}

/** 探索领队可派遣判定（规则与试炼对齐，文案为探索语境） */
export function canExplore(disciple: DispatchCandidate): EligibilityResult {
  return checkCandidate(disciple, EXPLORE_WORDING);
}

/** 探索随行助手判定：与领队同一套状态门槛 */
export function canExploreAssistant(assistant: DispatchCandidate): EligibilityResult {
  return checkCandidate(assistant, EXPLORE_WORDING);
}
