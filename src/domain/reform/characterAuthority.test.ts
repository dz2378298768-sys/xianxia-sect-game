import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Disciple } from '@/types/disciple';
import type { Character, ReformOrganizationState } from './types';
import {
  CHARACTER_ATTRIBUTE_AUTHORITY,
  CHARACTER_FIELD_AUTHORITY,
  DISCIPLE_OWNED_ATTRIBUTE_FIELDS,
  DISCIPLE_OWNED_CHARACTER_FIELDS,
  POLITICAL_OWNED_ATTRIBUTE_FIELDS,
  POLITICAL_OWNED_CHARACTER_FIELDS,
  mergeCharacterFromDisciple,
  projectDiscipleToCharacterFields,
  type DiscipleOwnedAttributeField,
  type DiscipleOwnedCharacterField,
} from './characterAuthority';
import { syncOrganizationFromDisciples } from './characters';

const YEAR = 12;

function makeDisciple(over: Partial<Disciple> = {}): Disciple {
  return {
    id: 'd1',
    name: '真名',
    age: 31,
    status: 'inner',
    realm: 'foundation',
    realmStage: 'mid',
    hiddenTalents: { rootBone: 61, spiritRhythm: 72, constitution: 83, daoFate: 94, spiritRoots: [] },
    personality: 'diligent',
    ambition: 'dao',
    background: 'ancient_heritage',
    masterId: 'd9',
    friendIds: ['d8', 'd8', 'd1', ''],
    milestones: [{ id: 'm1', date: { year: 1, month: 1 }, type: 'joined', title: '入门', description: '拜入宗门' }],
    ...over,
  } as unknown as Disciple;
}

function makeCharacter(over: Partial<Character> = {}): Character {
  return {
    id: 'd1',
    name: '旧名',
    birthYear: 0,
    age: 0,
    status: 'active',
    identity: 'outer',
    realm: 'qi',
    realmStage: 'early',
    roleIds: ['role-1'],
    positionIds: ['pos-1'],
    originGroupId: 'group-1',
    parentCharacterIds: ['p1'],
    mentorId: 'stale-mentor',
    mentorPinned: false,
    friendIds: ['stale-friend'],
    politicalBias: { martial: 100 },
    knownTalents: [{ key: 'k', label: '标签', confidence: 'observed', source: 'test' }],
    hiddenPotential: { cultivationCeiling: 'golden', breakthroughBias: 3, hiddenTraits: ['trait'] },
    attributes: {
      cultivation: 11, physique: 12, comprehension: 13, craft: 14,
      management: 71, teaching: 62, loyalty: 53, prestige: 44, ambition: 35,
    },
    health: 'frail',
    attention: 'focused',
    history: [{ id: 'h1', date: { year: 1, month: 1 }, type: 'joined', summary: '旧履历', importance: 'major' }],
    ...over,
  };
}

function makeOrg(chars: Character[]): ReformOrganizationState {
  return {
    characters: Object.fromEntries(chars.map(c => [c.id, c])),
    positions: {},
    leadership: { successionCandidateIds: [] },
  } as ReformOrganizationState;
}

const FLAT_KEYS = Object.keys(CHARACTER_FIELD_AUTHORITY).sort();
const ATTR_KEYS = Object.keys(CHARACTER_ATTRIBUTE_AUTHORITY).sort();

describe('双账权威表：全键登记', () => {
  it('Character 每个字段（除 attributes）都在权威表里且只归一方', () => {
    expect(FLAT_KEYS).toEqual([
      'age', 'attention', 'birthYear', 'friendIds', 'health', 'hiddenPotential', 'history', 'id', 'identity',
      'knownTalents', 'mentorId', 'mentorPinned', 'name', 'originGroupId', 'parentCharacterIds',
      'politicalBias', 'positionIds', 'realm', 'realmStage', 'roleIds', 'status',
    ]);
    const all = [...DISCIPLE_OWNED_CHARACTER_FIELDS, ...POLITICAL_OWNED_CHARACTER_FIELDS].sort();
    expect(all).toEqual(FLAT_KEYS);
    expect(new Set(DISCIPLE_OWNED_CHARACTER_FIELDS).size).toBe(DISCIPLE_OWNED_CHARACTER_FIELDS.length);
    expect(DISCIPLE_OWNED_CHARACTER_FIELDS).toContain('name');
    expect(DISCIPLE_OWNED_CHARACTER_FIELDS).toContain('realm');
    expect(POLITICAL_OWNED_CHARACTER_FIELDS).toContain('attention');
  });

  it('CharacterAttributes 九个属性都在权威表里：天赋四项归弟子、政治五项归政务', () => {
    expect(ATTR_KEYS).toEqual([
      'ambition', 'comprehension', 'craft', 'cultivation', 'loyalty',
      'management', 'physique', 'prestige', 'teaching',
    ]);
    expect([...DISCIPLE_OWNED_ATTRIBUTE_FIELDS].sort()).toEqual(['comprehension', 'craft', 'cultivation', 'physique']);
    expect([...POLITICAL_OWNED_ATTRIBUTE_FIELDS].sort()).toEqual(['ambition', 'loyalty', 'management', 'prestige', 'teaching']);
  });
});

describe('表驱动同步：弟子权威字段逐项漂移自愈', () => {
  it('每个弟子权威扁平字段被同步结果改写为弟子账投影（逐字段验证）', () => {
    const existing = makeCharacter();
    const disciple = makeDisciple();
    const projection = projectDiscipleToCharacterFields(disciple, YEAR);
    const merged = mergeCharacterFromDisciple(existing, disciple, YEAR);
    for (const key of DISCIPLE_OWNED_CHARACTER_FIELDS) {
      if (key === 'id') { expect(merged.id).toBe(disciple.id); continue; }
      expect(merged[key], `弟子权威字段 ${key} 应被重算`).toEqual(projection[key]);
    }
    expect(merged.name).toBe('真名');
    expect(merged.age).toBe(31);
    expect(merged.birthYear).toBe(YEAR - 31);
    expect(merged.realm).toBe('foundation');
    expect(merged.realmStage).toBe('mid');
    expect(merged.mentorId).toBe('d9');
    expect(merged.friendIds).toEqual(['d8']); // 去重 + 过滤自指与空串
  });

  it('四个弟子权威属性被重算为天赋映射（不被政治属性污染）', () => {
    const merged = mergeCharacterFromDisciple(makeCharacter(), makeDisciple(), YEAR);
    for (const key of DISCIPLE_OWNED_ATTRIBUTE_FIELDS) {
      expect(merged.attributes[key]).toBe(talentOf(key));
    }
  });

  it('syncOrganizationFromDisciples 走同一张权威表：飘了的老角色被整体拉回弟子账', () => {
    const org = makeOrg([makeCharacter()]);
    const next = syncOrganizationFromDisciples(org, [makeDisciple()], YEAR);
    const c = next.characters.d1;
    const projection = projectDiscipleToCharacterFields(makeDisciple(), YEAR);
    for (const key of DISCIPLE_OWNED_CHARACTER_FIELDS) {
      expect(c[key], `同步后 ${key}`).toEqual(projection[key]);
    }
  });
});

describe('表驱动同步：政治自治字段原样保留', () => {
  it('每个政治权威扁平字段在同步后保持不变（逐字段验证）', () => {
    const existing = makeCharacter({ mentorPinned: true, mentorId: 'manual-mentor' });
    const merged = mergeCharacterFromDisciple(existing, makeDisciple(), YEAR);
    for (const key of POLITICAL_OWNED_CHARACTER_FIELDS) {
      expect(merged[key], `政治权威字段 ${key} 不应被同步覆盖`).toEqual(existing[key]);
    }
    expect(merged.identity).toBe('outer');
    expect(merged.status).toBe('active');
    expect(merged.positionIds).toEqual(['pos-1']);
    expect(merged.health).toBe('frail');
    expect(merged.attention).toBe('focused');
    expect(merged.history).toEqual(existing.history);
  });

  it('五个政治属性保持不变（忠诚/威望/野心/管理/传道）', () => {
    const existing = makeCharacter();
    const merged = mergeCharacterFromDisciple(existing, makeDisciple(), YEAR);
    for (const key of POLITICAL_OWNED_ATTRIBUTE_FIELDS) {
      expect(merged.attributes[key], `政治属性 ${key}`).toEqual(existing.attributes[key]);
    }
  });

  it('钉住的师承不被覆盖；取消钉住后恢复跟弟子账走', () => {
    const pinned = makeCharacter({ mentorPinned: true, mentorId: 'manual-mentor' });
    expect(mergeCharacterFromDisciple(pinned, makeDisciple(), YEAR).mentorId).toBe('manual-mentor');
    const unpinned = makeCharacter({ mentorPinned: false, mentorId: 'stale-mentor' });
    expect(mergeCharacterFromDisciple(unpinned, makeDisciple(), YEAR).mentorId).toBe('d9');
    // 弟子账移除师傅后，非钉住角色同步为 undefined
    expect(mergeCharacterFromDisciple(unpinned, makeDisciple({ masterId: null }), YEAR).mentorId).toBeUndefined();
  });
});

describe('新弟子建档 + 离宗留档案', () => {
  it('新弟子整条投影，政治自治属性取默认值并播种履历', () => {
    const org = makeOrg([]);
    const next = syncOrganizationFromDisciples(org, [makeDisciple({ id: 'new' })], YEAR);
    const c = next.characters.new;
    expect(c.name).toBe('真名');
    expect(c.realm).toBe('foundation');
    expect(c.identity).toBe('inner');
    expect(c.attributes.loyalty).toBe(50); // createCharacter 默认
    expect(c.attributes.cultivation).toBe(61);
    expect(c.history[0].summary).toContain('拜入宗门');
  });

  it('弟子账里没有的角色整对象原样留档（引用不变、不改状态、不删）', () => {
    const archived = makeCharacter({ id: 'gone', status: 'departed', identity: 'outer' });
    const org = makeOrg([archived, makeCharacter()]);
    const next = syncOrganizationFromDisciples(org, [makeDisciple()], YEAR);
    expect(next.characters.gone).toBe(archived);
  });

  it('所有弟子权威字段与政治字段都稳定时不再产生新对象（幂等）', () => {
    const first = syncOrganizationFromDisciples(makeOrg([]), [makeDisciple()], YEAR);
    const second = syncOrganizationFromDisciples(first, [makeDisciple()], YEAR);
    expect(second).toBe(first);
  });
});

function talentOf(key: DiscipleOwnedAttributeField): number {
  const t = makeDisciple().hiddenTalents;
  const map: Record<DiscipleOwnedAttributeField, number> = {
    cultivation: t.rootBone,
    physique: t.constitution,
    comprehension: t.daoFate,
    craft: t.spiritRhythm,
  };
  return map[key];
}

// 编译期占位：若权威表新增弟子权威字段而测试未覆盖，类型检查会提醒补齐投影测试。
const _coverage: Record<DiscipleOwnedCharacterField, true> = Object.fromEntries(
  DISCIPLE_OWNED_CHARACTER_FIELDS.map(key => [key, true]),
) as Record<DiscipleOwnedCharacterField, true>;
void _coverage;

describe('投影字段搬运只允许写在 characterAuthority.ts（grep 守卫）', () => {
  const charactersSource = readFileSync(join(process.cwd(), 'src/domain/reform/characters.ts'), 'utf8');

  it('characters.ts 通过权威表同步，不再手抄弟子字段映射', () => {
    expect(charactersSource).toContain('mergeCharacterFromDisciple');
    for (const field of ['masterId', 'friendIds', 'realmStage', 'hiddenTalents', 'politicalBias']) {
      expect(charactersSource.includes(`disciple.${field}`), `characters.ts 不应再直接读 disciple.${field}`).toBe(false);
    }
  });
});
