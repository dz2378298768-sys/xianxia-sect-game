import type { WorldState } from '@/types/region';

export function captureWorldYear(world: WorldState) {
  return {
    seat: world.sectExiled ? '流亡' : world.regions.find(region => region.id === (world.sectRegionId ?? 'home'))?.name ?? '未记载',
    powers: world.powers.map(power => ({
      id: power.id, name: power.name, relation: power.relation,
      holdings: world.regions.filter(region => region.controlledBy === power.id).map(region => region.name),
    })),
    treaties: world.treaties.filter(treaty => treaty.breachState === 'valid' || treaty.breachState === 'strained').length,
    routes: world.tradeRoutes.filter(route => route.status === 'active').length,
  };
}

export type WorldYearReview = ReturnType<typeof captureWorldYear>;

export function describePowerChange(power: WorldYearReview['powers'][number], previous?: WorldYearReview['powers'][number]) {
  if (!previous) return '无上年记录';
  const gained = power.holdings.filter(name => !previous.holdings.includes(name));
  const lost = previous.holdings.filter(name => !power.holdings.includes(name));
  const delta = power.relation - previous.relation;
  return [
    gained.length ? `新据：${gained.join('、')}` : '',
    lost.length ? `失去：${lost.join('、')}` : '',
    delta ? `对本宗关系 ${delta > 0 ? '+' : ''}${delta}` : '',
  ].filter(Boolean).join(' · ') || '辖地与对本宗关系不变';
}
