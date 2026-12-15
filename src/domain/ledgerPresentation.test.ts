import { describe, expect, it } from 'vitest';
import { eventLedgerText, ledgerReasonText, parseEventResolution } from './ledgerPresentation';
import type { LedgerEntry } from '@/types/ledger';
import type { LedgerPendingEvent } from '@/types/settlement';

const event = (overrides: Partial<LedgerPendingEvent> = {}): LedgerPendingEvent => ({
  id: 'evt:political:minor',
  templateId: 'political:minor',
  createdAt: { year: 1, month: 2 },
  status: 'pending',
  targetIds: [],
  choices: [{ id: 'ack', label: '知悉', hint: '弟子对宗门安排提出异议。' }],
  ...overrides,
});

describe('账本展示文案', () => {
  it('把旧版 JSON 处理结果还原为中文选项', () => {
    const raw = JSON.stringify({ choiceId: 'ack', label: '知悉', resultRefs: [] });
    expect(parseEventResolution(raw)).toEqual({ label: '知悉', choiceId: 'ack' });
    expect(eventLedgerText(event({ status: 'resolved', resolution: raw })).title).toBe('知悉');
  });

  it('普通中文结果原文展示，坏 JSON 不抛错', () => {
    expect(eventLedgerText(event({ resolution: '冲突已经化解。' })).title).toBe('冲突已经化解。');
    expect(eventLedgerText(event({ resolution: '{损坏数据' })).title).toBe('事件已处理');
  });

  it('未处理事件展示选项和提示，不泄漏模板编号', () => {
    expect(eventLedgerText(event())).toEqual({ title: '知悉', description: '弟子对宗门安排提出异议。' });
  });

  it('月报中的角色稳定 ID 替换为中文名', () => {
    const entry: LedgerEntry = {
      id: 'e1', settlementId: 's1', date: { year: 1, month: 1 },
      category: 'character', subjectId: 'character:d1', amount: 1,
      reason: '具名角色 character:d1 入册', source: 'rule',
    };
    const names = new Map([['character:d1', '林清竹']]);
    expect(ledgerReasonText(entry, names)).toBe('具名角色 林清竹 入册');
    expect(ledgerReasonText(entry, new Map())).toBe('具名角色 宗门弟子 入册');
  });
});
