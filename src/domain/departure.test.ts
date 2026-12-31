import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  MASTER_DIRECT_KICK_REASON,
  isMasterProtectedDisciple,
  pickDepartureInventories,
  planDiscipleDepartures,
  planReformDepartures,
} from './departure';
import { useReformStore } from '@/store/reformStore';
import { createInitialDisciple } from '@/utils/gameLogic';
import { ARTIFACT_CONFIGS } from '@/data/artifacts';
import { PILL_CONFIGS } from '@/data/pills';
import type { Disciple } from '@/types/disciple';
import type { Building } from '@/types/building';
import type { Trial } from '@/types/game';

function mkDisciple(id: string, patch: Partial<Disciple> = {}): Disciple {
  return {
    id,
    name: `弟子${id}`,
    age: 20,
    identity: 'disciple',
    masterId: null,
    daoPartnerId: null,
    rivalId: null,
    friendIds: [],
    apprenticeIds: [],
    assignedBuilding: null,
    managingBuilding: null,
    onTrialId: null,
    backpack: [],
    ...patch,
  } as unknown as Disciple;
}

describe('离场唯一管线 · 引用矩阵与任期闭环（契约 1）', () => {
  const cases = [
    { cause: '手动逐出', id: 'x', status: 'departed' as const, reclaim: true },
    { cause: '寿终/死亡', id: 'x', status: 'deceased' as const, reclaim: false },
    { cause: '叛逃流失', id: 'x', status: 'departed' as const, reclaim: false },
    { cause: '飞升离宗', id: 'x', status: 'ascended' as const, reclaim: true },
  ];

  const sampleArtifact = Object.keys(ARTIFACT_CONFIGS)[0] as Disciple['equippedArtifact'];
  const samplePill = Object.keys(PILL_CONFIGS)[0];

  for (const c of cases) {
    it(`${c.cause}：全量外键/岗位/试炼锁/遭遇/心愿/托付/行囊一次清净且不污染原对象`, () => {
      const departed = mkDisciple(c.id, {
        assignedBuilding: 'b1',
        equippedArtifact: sampleArtifact,
        backpack: [{ kind: 'pill', itemType: samplePill, quantity: 2 }],
      } as unknown as Partial<Disciple>);
      const stay = mkDisciple('stay', {
        masterId: c.id,
        daoPartnerId: c.id,
        rivalId: c.id,
        friendIds: [c.id, 'stay2'],
        apprenticeIds: [c.id],
        designatedHeirId: c.id,
        onTrialId: 't-exp',
      });
      const stay2 = mkDisciple('stay2', { friendIds: [c.id], onTrialId: 't-norm' });
      const input = {
        disciples: [departed, stay, stay2],
        buildings: [{
          id: 'b1', type: 'pill_hall', assignedDisciples: [c.id, 'stay'], managerId: c.id, managerLocked: true,
        } as unknown as Building],
        trials: [
          { id: 't-exp', type: 'explore_outer', status: 'in_progress', assignedDiscipleId: c.id, progress: 40 },
          { id: 't-norm', type: 'herb_gather', status: 'in_progress', assignedDiscipleId: c.id, progress: 55 },
        ] as unknown as Trial[],
        pendingEncounters: [
          { id: 'e1', trialId: 't-exp' },
          { id: 'e2', trialId: 't-other' },
        ] as never,
        followedDiscipleIds: [c.id, 'stay'],
        wishes: [{ id: 'w1', discipleId: c.id }, { id: 'w2', discipleId: 'stay' }] as never,
        entrustments: [
          { id: 'en1', holderId: c.id, targetId: 'stay' },
          { id: 'en2', holderId: 'stay', targetId: c.id },
          { id: 'en3', holderId: 'stay', targetId: 'stay2' },
        ] as never,
        inventories: {
          pillInventory: [], artifactInventory: [], talismanInventory: [], beastInventory: [],
          specialMaterials: {}, herbInventory: 0, ironInventory: 0, paperInventory: 0,
        },
      };

      const beforeSnap = JSON.stringify(input.buildings) + JSON.stringify(input.trials);
      const plan = planDiscipleDepartures(input, [c.id], { reclaimInventory: c.reclaim });

      expect(plan.disciples.map(d => d.id)).toEqual(['stay', 'stay2']);
      const s1 = plan.disciples[0];
      expect(s1.masterId).toBeNull();
      expect(s1.daoPartnerId).toBeNull();
      expect(s1.rivalId).toBeNull();
      expect(s1.friendIds).toEqual(['stay2']);
      expect(s1.apprenticeIds).toEqual([]);
      expect(s1.designatedHeirId).toBeUndefined();
      // 在途试炼被关闭时随行 onTrialId 同步解除；t-norm 也随队长离场关闭
      expect(s1.onTrialId).toBeNull();
      expect(plan.disciples[1].onTrialId).toBeNull();

      expect(plan.buildings[0].assignedDisciples).toEqual(['stay']);
      expect(plan.buildings[0].managerId).toBeNull();
      expect(plan.buildings[0].managerLocked).toBe(false);

      expect(plan.trials.some(t => t.id === 't-exp')).toBe(false);
      const norm = plan.trials.find(t => t.id === 't-norm');
      expect(norm).toMatchObject({ status: 'available', assignedDiscipleId: null, progress: 0 });
      expect(plan.closedTrialIds.sort()).toEqual(['t-exp', 't-norm']);
      expect(plan.pendingEncounters.map(e => e.id)).toEqual(['e2']);
      expect(plan.followedDiscipleIds).toEqual(['stay']);
      expect(plan.wishes.map(w => w.id)).toEqual(['w2']);
      expect(plan.entrustments.map(e => e.id)).toEqual(['en3']);

      if (c.reclaim) {
        const reclaimed = plan.inventories!.artifactInventory.reduce((n, a) => n + a.quantity, 0);
        const reclaimedPills = plan.inventories!.pillInventory.reduce((n, p) => n + p.quantity, 0);
        expect(reclaimed).toBe(1);
        expect(reclaimedPills).toBe(2);
        expect(input.inventories!.artifactInventory).toHaveLength(0); // 不污染调用方原数组
      } else {
        expect(plan.inventories).toEqual(input.inventories); // 月结自然离场不重复收行囊
      }
      expect(JSON.stringify(input.buildings) + JSON.stringify(input.trials)).toBe(beforeSnap);

      // 幂等：对同一批离场者再次执行不再产生二次效果
      const second = planDiscipleDepartures({ ...input, ...plan, inventories: plan.inventories }, [c.id], { reclaimInventory: c.reclaim });
      expect(second.disciples).toEqual(plan.disciples);
    });
  }

  it('掌门保护判定同时认主线 identity 与治理层 currentMasterCharacterId', () => {
    const m1 = mkDisciple('m1', { identity: 'master' } as Partial<Disciple>);
    const m2 = mkDisciple('m2');
    expect(isMasterProtectedDisciple(m1, undefined)).toBe(true);
    expect(isMasterProtectedDisciple(m2, 'm2')).toBe(true);
    expect(isMasterProtectedDisciple(m2, 'm1')).toBe(false);
    expect(MASTER_DIRECT_KICK_REASON.length).toBeGreaterThan(4);
  });

  it('pickDepartureInventories 从 GameState 扁平字段提取完整 8 类库存袋', () => {
    const flat = {
      pillInventory: [{ type: 'p', quantity: 1 }],
      artifactInventory: [{ type: 'a', quantity: 2 }],
      talismanInventory: [{ type: 't', quantity: 3 }],
      beastInventory: [{ type: 'b', quantity: 4 }],
      specialMaterials: { ore: 5 },
      herbInventory: 6,
      ironInventory: 7,
      paperInventory: 8,
    } as never;
    const bag = pickDepartureInventories(flat);
    expect(bag.herbInventory).toBe(6);
    expect(bag.paperInventory).toBe(8);
    expect(bag.pillInventory).toBe((flat as { pillInventory: unknown }).pillInventory);
  });

  it('planReformDepartures 对 positionIds 漏记的在任职位也强制写 endedAt，并安全归档掌门指针', () => {
    useReformStore.getState().resetForNewGame();
    const disciples = [
      { ...createInitialDisciple(), id: 'cm' },
      { ...createInitialDisciple(), id: 'dep' },
    ];
    useReformStore.getState().hydrateFromGame({ year: 1, month: 1, spiritStones: 1000, disciples });
    let org = useReformStore.getState().organization;
    const masterId = org.leadership.currentMasterCharacterId!;
    // 构造一条故意不挂进 character.positionIds 的在任职位
    const activePos = Object.values(org.positions)[0];
    const extraPos = {
      ...activePos,
      id: 'ghost-pos-unlinked',
      characterId: 'dep',
      startedAt: { year: 1, month: 1 },
      endedAt: undefined,
    };
    org = {
      ...org,
      characters: {
        ...org.characters,
        dep: { ...org.characters.dep, positionIds: [] },
      },
      positions: { ...org.positions, [extraPos.id]: extraPos },
    };

    const next = planReformDepartures(org, [
      { id: 'dep', status: 'departed', summary: '测试离场' },
      { id: masterId, status: 'deceased', summary: '测试寿终' },
    ], { year: 1, month: 3 });

    expect(next.positions['ghost-pos-unlinked'].endedAt).toEqual({ year: 1, month: 3 });
    expect(Object.values(next.positions).filter(p => (p.characterId === 'dep' || p.characterId === masterId) && !p.endedAt)).toHaveLength(0);
    expect(next.characters.dep.status).toBe('departed');
    expect(next.characters[masterId].status).toBe('deceased');
    expect(next.leadership.currentMasterCharacterId).toBeUndefined();
  });

  it('源码守卫：gameStore 不再手写 disciples.filter 按 id 删人，离场动作调用统一离场管线', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src/store/gameStore.ts'), 'utf-8');
    expect(src).not.toMatch(/disciples\s*:\s*(?:state\.)?disciples\.filter\(/);
    const pipeCalls = src.match(/planDiscipleDepartures\(/g) || [];
    expect(pipeCalls.length).toBeGreaterThanOrEqual(5); // kick / demote / natural / event / ascension
    expect(src).toContain('MASTER_DIRECT_KICK_REASON');
  });
});
