import { describe, it, expect } from 'vitest';
import { buildRequirementReason } from './buildRequirements';
import type { BuildRequirementInput } from './buildRequirements';

const input = (over: Partial<BuildRequirementInput> = {}): BuildRequirementInput => ({
  sectLevel: 'founding',
  reputation: 0,
  buildings: [],
  ...over,
});

describe('buildRequirementReason 文案中文化', () => {
  it('建筑前置显示中文名而非内部 id（pill_hall → 丹堂）', () => {
    const reason = buildRequirementReason(
      { buildings: [{ type: 'pill_hall', level: 1 }] },
      input(),
    );
    expect(reason).toContain('丹堂');
    expect(reason).not.toMatch(/pill_hall|forge_hall|[a-z]+_[a-z]+/);
    expect(reason).toContain('升至 1 级');
  });

  it('宗门等级前置显示中文名（eternal → 万古长青）', () => {
    const reason = buildRequirementReason({ sectLevel: 'eternal' }, input());
    expect(reason).toContain('万古长青');
    expect(reason).not.toContain('eternal');
  });

  it('声望前置正常显示数字', () => {
    const reason = buildRequirementReason({ reputation: 300 }, input({ reputation: 120 }));
    expect(reason).toContain('300');
    expect(reason).toContain('120');
  });

  it('已满足前置返回 null', () => {
    expect(buildRequirementReason(
      { buildings: [{ type: 'pill_hall', level: 1 }] },
      input({ buildings: [{ type: 'pill_hall', level: 2 } as never] }),
    )).toBeNull();
  });

  it('未知建筑 id 兜底为中文，不泄漏英文', () => {
    const reason = buildRequirementReason(
      { buildings: [{ type: 'legacy_ghost_hall' as never, level: 1 }] },
      input(),
    );
    expect(reason).not.toContain('legacy_ghost_hall');
    expect(reason).toMatch(/[\u4e00-\u9fa5]/);
  });
});
