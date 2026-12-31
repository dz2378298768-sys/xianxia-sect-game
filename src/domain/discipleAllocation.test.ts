import { describe, it, expect } from 'vitest';
import type { Building } from '@/types/building';
import type { BuildingType } from '@/types/building';
import type { Disciple } from '@/types/disciple';
import { createInitialDisciple } from '@/utils/gameLogic';
import {
  applyDiscipleAssignment, batchAssignDisciples, fillVacantPosts, countVacantWorkPosts, RESIDENCE_TYPES_SET,
  removeDiscipleFromResidence,
} from './discipleAllocation';

let seq = 0;
function building(over: Partial<Building> & { id: string; type: BuildingType }): Building {
  return {
    name: over.id,
    level: 1,
    maxLevel: 3,
    status: 'active',
    baseOutput: {},
    baseMaintenanceCost: 0,
    upgradeCosts: [],
    elderBonus: 0,
    discipleCapacity: 3,
    assignedDisciples: [],
    managerId: null,
    description: '',
    category: 'production',
    primaryOutput: 'spiritStones',
    ...over,
  } as Building;
}

function disciple(over: Partial<Disciple> = {}): Disciple {
  const base = createInitialDisciple('outer', 'qi');
  seq += 1;
  return {
    ...base,
    id: over.id ?? `d${seq}`,
    name: over.name ?? `弟子${seq}`,
    age: 20,
    status: 'outer',
    assignedBuilding: null,
    ...over,
  };
}

describe('批量分配 · 单次分配语义', () => {
  it('分配工作堂：写入岗位与建筑名单，自动从旧工作堂撤下；重复分配无变化', () => {
    const a = disciple({ id: 'a', name: '甲' });
    const farm = building({ id: 'farm', type: 'spirit_farm' });
    const herb = building({ id: 'herb', type: 'herb_garden' });
    const r1 = applyDiscipleAssignment([a], [farm, herb], 'a', 'farm');
    expect(r1.ok && r1.changed).toBe(true);
    expect(r1.disciples[0].assignedBuilding).toBe('farm');
    expect(r1.buildings.find(b => b.id === 'farm')!.assignedDisciples).toEqual(['a']);

    const r2 = applyDiscipleAssignment(r1.disciples, r1.buildings, 'a', 'herb');
    expect(r2.buildings.find(b => b.id === 'farm')!.assignedDisciples).toEqual([]);
    expect(r2.buildings.find(b => b.id === 'herb')!.assignedDisciples).toEqual(['a']);
    expect(r2.disciples[0].assignedBuilding).toBe('herb');

    const r3 = applyDiscipleAssignment(r2.disciples, r2.buildings, 'a', 'herb');
    expect(r3.changed).toBe(false);
    expect(r3.disciples).toBe(r2.disciples);

    // 空字符串视为撤回岗位
    const r4 = applyDiscipleAssignment(r3.disciples, r3.buildings, 'a', '');
    expect(r4.disciples[0].assignedBuilding).toBeNull();
    expect(r4.buildings.find(b => b.id === 'herb')!.assignedDisciples).toEqual([]);
  });

  it('拒绝：身份门槛不足、席位已满、建筑不存在、弟子不存在', () => {
    const servant = disciple({ id: 's', status: 'servant' });
    const innerHall = building({ id: 'core_hall', type: 'lecture_hall', minDiscipleStatus: 'inner' });
    const r = applyDiscipleAssignment([servant], [innerHall], 's', 'core_hall');
    expect(r.ok).toBe(false);
    expect(r.reason).toContain('身份不足');
    expect(r.changed).toBe(false);

    const full = building({ id: 'full', type: 'spirit_farm', discipleCapacity: 1, assignedDisciples: ['x'] });
    const r2 = applyDiscipleAssignment([disciple({ id: 'a' })], [full], 'a', 'full');
    expect(r2.ok).toBe(false);
    expect(r2.reason).toContain('席位已满');

    expect(applyDiscipleAssignment([disciple({ id: 'a' })], [full], 'a', 'nowhere').ok).toBe(false);
    expect(applyDiscipleAssignment([], [full], 'ghost', 'full').reason).toContain('弟子不存在');
  });

  it('居所类分配只换房、不动工作岗位；居所满员拒绝', () => {
    const a = disciple({ id: 'a', assignedBuilding: 'farm' });
    const farm = building({ id: 'farm', type: 'spirit_farm', assignedDisciples: ['a'] });
    const outer1 = building({ id: 'res1', type: 'outer_residence', discipleCapacity: 1, assignedDisciples: ['a'] });
    const outer2 = building({ id: 'res2', type: 'outer_residence', discipleCapacity: 1 });
    const r = applyDiscipleAssignment([a], [farm, outer1, outer2], 'a', 'res2');
    expect(r.ok).toBe(true);
    expect(r.disciples[0].assignedBuilding).toBe('farm'); // 岗位不变
    expect(r.buildings.find(b => b.id === 'res1')!.assignedDisciples).toEqual([]);
    expect(r.buildings.find(b => b.id === 'res2')!.assignedDisciples).toEqual(['a']);
    expect(r.buildings.find(b => b.id === 'farm')!.assignedDisciples).toEqual(['a']);

    const occupied = building({ id: 'res3', type: 'outer_residence', discipleCapacity: 1, assignedDisciples: ['z'] });
    const full = applyDiscipleAssignment(r.disciples, [...r.buildings, occupied], 'a', 'res3');
    expect(full.ok).toBe(false);
    expect(full.reason).toContain('居所已满');
    expect(RESIDENCE_TYPES_SET.has('cave_mansion')).toBe(true);
  });
});

describe('批量分配 · 多人一次处理', () => {
  it('容量封顶：三人抢两席只成功两人，第三人记录「席位已满」；已在该堂者不重复占位', () => {
    const ds = [disciple({ id: 'a', name: '甲' }), disciple({ id: 'b', name: '乙' }), disciple({ id: 'c', name: '丙' })];
    const farm = building({ id: 'farm', type: 'spirit_farm', discipleCapacity: 2 });
    const res = batchAssignDisciples(ds, [farm], ['a', 'b', 'c'], 'farm');
    expect(res.assigned).toBe(2);
    expect(res.skipped).toHaveLength(1);
    expect(res.skipped[0]).toMatchObject({ discipleId: 'c', name: '丙', reason: '席位已满' });
    expect(res.buildings[0].assignedDisciples).toEqual(['a', 'b']);
    expect(res.disciples.find(d => d.id === 'c')!.assignedBuilding).toBeNull();

    const again = batchAssignDisciples(res.disciples, res.buildings, ['a', 'd'], 'farm');
    expect(again.assigned).toBe(0);
    expect(again.skipped.map(s => s.reason)).toEqual(['已在该堂', '弟子不存在']);
  });

  it('批量撤回：清空所选人员的工作岗位，但保留居所登记', () => {
    const a = disciple({ id: 'a', assignedBuilding: 'farm' });
    const b = disciple({ id: 'b', assignedBuilding: 'farm' });
    const farm = building({ id: 'farm', type: 'spirit_farm', assignedDisciples: ['a', 'b'] });
    const res = building({ id: 'res', type: 'outer_residence', assignedDisciples: ['a'] });
    const out = batchAssignDisciples([a, b], [farm, res], ['a', 'b'], null);
    expect(out.assigned).toBe(2);
    expect(out.disciples.every(d => d.assignedBuilding === null)).toBe(true);
    expect(out.buildings.find(x => x.id === 'farm')!.assignedDisciples).toEqual([]);
    expect(out.buildings.find(x => x.id === 'res')!.assignedDisciples).toEqual(['a']);
  });
});

describe('一键补位', () => {
  it('空岗计数只算启用中的工作堂（不含居所、藏经阁、停用建筑）', () => {
    const bs = [
      building({ id: 'farm', type: 'spirit_farm', discipleCapacity: 3, assignedDisciples: ['a'] }),
      building({ id: 'res', type: 'outer_residence', discipleCapacity: 5 }),
      building({ id: 'lib', type: 'secret_library', discipleCapacity: 4 }),
      building({ id: 'closed', type: 'pill_hall', status: 'closed', discipleCapacity: 3 }),
    ];
    expect(countVacantWorkPosts(bs)).toBe(2);
  });

  it('补位：闲置弟子按匹配填进空岗，不改动已有岗位者；老人与外出试炼者不参与', () => {
    const posted = disciple({ id: 'p', name: '在岗', assignedBuilding: 'farm' });
    const idle1 = disciple({ id: 'i1', name: '闲置甲' });
    const idle2 = disciple({ id: 'i2', name: '闲置乙' });
    const elder = disciple({ id: 'e', name: '长老', status: 'elder' });
    const young = disciple({ id: 'y', name: '稚子', age: 12 });
    const away = disciple({ id: 't', name: '外出', onTrialId: 'trial-1' });
    const farm = building({ id: 'farm', type: 'spirit_farm', name: '灵田', discipleCapacity: 2, assignedDisciples: ['p'] });
    const herb = building({ id: 'herb', type: 'herb_garden', name: '药园', discipleCapacity: 2 });
    const res = building({ id: 'res', type: 'outer_residence', name: '外门居所', discipleCapacity: 5 });
    const out = fillVacantPosts([posted, idle1, idle2, elder, young, away], [farm, herb, res]);
    expect(out.assignments).toHaveLength(2);
    expect(out.assignments.map(a => a.discipleId).sort()).toEqual(['i1', 'i2']);
    expect(out.disciples.find(d => d.id === 'p')!.assignedBuilding).toBe('farm');
    expect(out.disciples.find(d => d.id === 'e')!.assignedBuilding).toBeNull();
    expect(out.disciples.find(d => d.id === 'y')!.assignedBuilding).toBeNull();
    expect(out.disciples.find(d => d.id === 't')!.assignedBuilding).toBeNull();
    const filled = out.buildings.reduce((n, b) => n + (b.type === 'spirit_farm' || b.type === 'herb_garden' ? b.assignedDisciples.length : 0), 0);
    expect(filled).toBe(3);
    // 居所不被补位触碰
    expect(out.buildings.find(b => b.id === 'res')!.assignedDisciples).toEqual([]);
  });

  it('补位会清掉遗留在已停用堂口的旧登记，并且没有空岗时原样返回', () => {
    const d = disciple({ id: 'a', name: '甲', assignedBuilding: 'old' });
    const old = building({ id: 'old', type: 'spirit_mine', name: '旧矿', status: 'closed', assignedDisciples: ['a'] });
    const farm = building({ id: 'farm', type: 'spirit_farm', name: '灵田', discipleCapacity: 1 });
    const out = fillVacantPosts([d], [old, farm]);
    expect(out.assignments).toHaveLength(1);
    expect(out.buildings.find(b => b.id === 'old')!.assignedDisciples).toEqual([]);
    expect(out.buildings.find(b => b.id === 'farm')!.assignedDisciples).toEqual(['a']);
    expect(out.disciples[0].assignedBuilding).toBe('farm');

    const empty = fillVacantPosts(out.disciples, out.buildings);
    expect(empty.assignments).toHaveLength(0);
    expect(empty.disciples).toBe(out.disciples);
  });
});

describe('居所退宿 · removeDiscipleFromResidence', () => {
  it('从居所移出只动居所床位，不动工作岗位', () => {
    const d = disciple({ id: 'a', name: '甲', assignedBuilding: 'farm' });
    const res = building({ id: 'res', type: 'outer_residence', name: '外门居所', discipleCapacity: 5, assignedDisciples: ['a'] });
    const farm = building({ id: 'farm', type: 'spirit_farm', name: '灵田', assignedDisciples: ['a'] });
    const r = removeDiscipleFromResidence([d], [res, farm], 'a', 'res');
    expect(r.ok && r.changed).toBe(true);
    expect(r.buildings.find(b => b.id === 'res')!.assignedDisciples).toEqual([]);
    expect(r.buildings.find(b => b.id === 'farm')!.assignedDisciples).toEqual(['a']);
    expect(r.disciples[0].assignedBuilding).toBe('farm');
  });

  it('拒绝非居所目标；重复移出无变化', () => {
    const d = disciple({ id: 'a' });
    const farm = building({ id: 'farm', type: 'spirit_farm', assignedDisciples: ['a'] });
    const r = removeDiscipleFromResidence([d], [farm], 'a', 'farm');
    expect(r.ok).toBe(false);
    expect(r.changed).toBe(false);

    const res = building({ id: 'res', type: 'outer_residence', assignedDisciples: [] });
    const r2 = removeDiscipleFromResidence([d], [res], 'a', 'res');
    expect(r2.ok).toBe(true);
    expect(r2.changed).toBe(false);
  });

  it('旧存档把居所 id 写进 assignedBuilding 时顺手清掉', () => {
    const d = disciple({ id: 'a', assignedBuilding: 'inner' });
    const inner = building({ id: 'inner', type: 'inner_residence', name: '内门居所', assignedDisciples: ['a'] });
    const r = removeDiscipleFromResidence([d], [inner], 'a', 'inner');
    expect(r.disciples[0].assignedBuilding).toBeNull();
    expect(r.buildings[0].assignedDisciples).toEqual([]);
  });

  it('入住居所不覆盖工作岗位 assignedBuilding', () => {
    const d = disciple({ id: 'a', status: 'inner', assignedBuilding: 'farm' });
    const inner = building({ id: 'inner', type: 'inner_residence', name: '内门居所', discipleCapacity: 5 });
    const r = applyDiscipleAssignment([d], [inner], 'a', 'inner');
    expect(r.ok && r.changed).toBe(true);
    expect(r.buildings[0].assignedDisciples).toEqual(['a']);
    expect(r.disciples[0].assignedBuilding).toBe('farm');
  });
});
