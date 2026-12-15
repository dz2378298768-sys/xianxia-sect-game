import type { LedgerEntry } from '@/types/ledger';
import type { LedgerPendingEvent } from '@/types/settlement';

/** 解析事件处理结果；兼容早期直接存入的 JSON 字符串。 */
export function parseEventResolution(raw?: string): { label: string; choiceId?: string } | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (value && typeof value === 'object' && 'label' in value) {
      const label = (value as { label?: unknown }).label;
      const choiceId = (value as { choiceId?: unknown }).choiceId;
      if (typeof label === 'string' && label.trim()) {
        return { label, choiceId: typeof choiceId === 'string' ? choiceId : undefined };
      }
    }
  } catch {
    // 普通中文结果文本无需解析。
  }
  return { label: raw.trimStart().startsWith('{') ? '事件已处理' : raw };
}

/** 事件账本只展示玩家可读文字，技术标识由可选的追溯区承载。 */
export function eventLedgerText(event: LedgerPendingEvent): { title: string; description?: string } {
  const resolution = parseEventResolution(event.resolution);
  if (resolution) return { title: resolution.label };
  const description = event.choices[0]?.hint;
  return {
    title: event.choices[0]?.label ?? '待决事件',
    description,
  };
}

/**
 * 月报原因中可能含角色稳定 ID；展示时替换为中文名。
 * 无名称时使用中性称呼，绝不把内部 ID 泄漏给玩家。
 */
export function ledgerReasonText(entry: LedgerEntry, names: ReadonlyMap<string, string>): string {
  if (!entry.subjectId) return entry.reason;
  const name = names.get(entry.subjectId) ?? '宗门弟子';
  return entry.reason.split(entry.subjectId).join(name);
}
