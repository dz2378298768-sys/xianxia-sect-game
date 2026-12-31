import React, { useState } from 'react';
import { useGameStore } from '@/store/gameStore';
import { Compass, Shield, Swords, Award, Sparkles, Map } from 'lucide-react';
import { TalismanTypeNames, type TalismanType } from '@/types/talisman';
import { describeEncounterEffect, getEffectiveTalismanTactic, getTalismanUseAvailability } from '@/domain/craftingEffects';
import { useModalPause } from '@/hooks/useModalPause';

const encounterIcons = [Swords, Shield, Award, Sparkles, Map];

/**
 * 探索遭遇弹窗
 * 探索试炼过程中触发，玩家做出选择影响结果。
 * 背包里任何符箓都可以作为一次性战术使用，不同符箓效果不同。
 */
export const ExplorationEncounterModal: React.FC = () => {
  const pendingEncounters = useGameStore(s => s.pendingEncounters);
  const resolveEncounter = useGameStore(s => s.resolveExplorationEncounter);
  const inventory = useGameStore(s => s.talismanInventory);
  const refinedItems = useGameStore(s => s.refinedItems);
  const [selectedTalisman, setSelectedTalisman] = useState<TalismanType | null>(null);

  // 展示队列中的第一个遭遇
  const encounter = pendingEncounters.length > 0 ? pendingEncounters[0] : null;

  // 探索遭遇需要玩家决策，期间暂停时间
  useModalPause('exploration-encounter', !!encounter);

  if (!encounter) return null;

  // 可用符箓 = 普通库存 + 开光上品（上品优先被消耗）。此前只列普通库存，导致仅剩上品的符箓无处可用。
  const availableTalismans: { type: TalismanType; quantity: number; refined: number }[] = (() => {
    const byType = new globalThis.Map<TalismanType, { type: TalismanType; quantity: number; refined: number }>();
    for (const item of inventory) {
      if (item.quantity > 0) byType.set(item.type, { type: item.type, quantity: item.quantity, refined: 0 });
    }
    for (const [key, qty] of Object.entries(refinedItems)) {
      if (!key.startsWith('talisman:') || (qty ?? 0) <= 0) continue;
      const type = key.slice('talisman:'.length) as TalismanType;
      if (!TalismanTypeNames[type]) continue;
      const cur = byType.get(type);
      if (cur) cur.refined = qty;
      else byType.set(type, { type, quantity: 0, refined: qty });
    }
    return [...byType.values()];
  })();
  const chosen: TalismanType | null = selectedTalisman && availableTalismans.some(i => i.type === selectedTalisman)
    ? selectedTalisman
    : encounter.supportTalisman && availableTalismans.some(i => i.type === encounter.supportTalisman)
      ? encounter.supportTalisman
      : null;
  const chosenRefined = chosen ? (refinedItems[`talisman:${chosen}`] ?? 0) > 0 : false;
  const tactic = chosen ? getEffectiveTalismanTactic(chosen, chosenRefined) : undefined;

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/70 px-4">
      <div
        className="scroll-panel-dark slide-in-up max-w-md w-full p-4 flex flex-col gap-4"
        onClick={e => e.stopPropagation()}
      >
        <div className="text-center">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-full mb-2"
            style={{ background: 'rgba(56,189,248,0.15)' }}>
            <Compass size={20} className="text-sky-400" />
          </div>
          <h3 className="font-display text-base" style={{ color: 'var(--gold-200)' }}>
            {encounter.name}
          </h3>
        </div>

        <div className="text-xs leading-relaxed px-2 py-3 rounded"
          style={{ background: 'rgba(13,17,23,0.6)', border: '1px solid rgba(56,189,248,0.2)', color: 'var(--ink-200)' }}>
          {encounter.description}
        </div>

        {availableTalismans.length > 0 && (
          <div className="rounded p-2" style={{ background: 'rgba(13,17,23,0.45)', border: '1px solid rgba(251,191,36,0.2)' }}>
            <div className="text-[10px] mb-1.5" style={{ color: 'var(--ink-300)' }}>
              战术符箓 · 先选符再点下方带符按钮才消耗符箓（1 张），点普通选项不用符
            </div>
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setSelectedTalisman(null)}
                className="rounded border px-2 py-1 text-[10px]"
                style={{
                  borderColor: chosen ? 'rgba(148,163,184,0.3)' : 'rgba(251,191,36,0.6)',
                  color: chosen ? 'var(--ink-300)' : 'var(--gold-200)',
                }}
              >
                不用符
              </button>
              {availableTalismans.map(item => {
                const active = chosen === item.type;
                return (
                  <button
                    key={item.type}
                    type="button"
                    onClick={() => setSelectedTalisman(item.type)}
                    className="rounded border px-2 py-1 text-[10px] text-left"
                    style={{
                      borderColor: active ? 'rgba(251,191,36,0.8)' : 'rgba(148,163,184,0.25)',
                      background: active ? 'rgba(251,191,36,0.12)' : 'transparent',
                      color: active ? 'var(--gold-200)' : 'var(--ink-300)',
                    }}
                  >
                    {TalismanTypeNames[item.type]}×{item.quantity + item.refined}{item.refined > 0 ? '（含上品）' : ''} · {describeEncounterEffect(getEffectiveTalismanTactic(item.type, item.refined > 0 && item.quantity === 0))}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="space-y-2">
          {encounter.choices.map((choice, i) => {
            const Icon = encounterIcons[i % encounterIcons.length];
            const isHighRisk = choice.successChance < 0.4;
            const talismanAvailability = chosen ? getTalismanUseAvailability(tactic, choice.successChance) : null;
            const canUseTalisman = talismanAvailability?.canUse ?? false;
            const disabledReason = talismanAvailability?.reason ?? '';
            const boosted = talismanAvailability?.boosted ?? choice.successChance;

            return (
              <div key={i}>
                <button
                  onClick={() => resolveEncounter(i)}
                  className="w-full text-left p-3 rounded transition-all duration-200 hover:scale-[1.02] active:scale-[0.98]"
                  style={{
                    background: 'rgba(13,17,23,0.5)',
                    border: `1px solid ${isHighRisk ? 'rgba(239,68,68,0.3)' : 'rgba(56,189,248,0.25)'}`,
                  }}
                  onMouseEnter={e => {
                    e.currentTarget.style.borderColor = isHighRisk ? 'rgba(239,68,68,0.5)' : 'rgba(56,189,248,0.5)';
                    e.currentTarget.style.background = isHighRisk ? 'rgba(239,68,68,0.08)' : 'rgba(56,189,248,0.08)';
                  }}
                  onMouseLeave={e => {
                    e.currentTarget.style.borderColor = isHighRisk ? 'rgba(239,68,68,0.3)' : 'rgba(56,189,248,0.25)';
                    e.currentTarget.style.background = 'rgba(13,17,23,0.5)';
                  }}
                >
                  <div className="flex items-start gap-2">
                    <Icon size={14} className="text-sky-400 mt-0.5 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium" style={{ color: 'var(--gold-200)' }}>
                        {choice.label}
                      </div>
                      <div className="text-[10px] mt-0.5" style={{ color: 'var(--ink-300)' }}>
                        {choice.description}
                      </div>
                    </div>
                    <div className={`text-[10px] shrink-0 px-2 py-0.5 rounded ${
                      isHighRisk
                        ? 'bg-red-500/20 text-red-400'
                        : 'bg-green-500/20 text-green-400'
                    }`}>
                      {Math.round(choice.successChance * 100)}%
                    </div>
                  </div>
                </button>
                {chosen && (
                  <button
                    type="button"
                    disabled={!canUseTalisman}
                    className={`mt-1 w-full rounded border px-2 py-1 text-xs ${
                      canUseTalisman
                        ? 'border-amber-500/40 text-amber-200 hover:bg-amber-500/10'
                        : 'border-slate-600/30 text-slate-500 cursor-not-allowed opacity-70'
                    }`}
                    onClick={() => resolveEncounter(i, chosen)}
                  >
                    消耗 1 张{TalismanTypeNames[chosen]} · {tactic?.label ?? ''}
                    {boosted > choice.successChance ? ` · ${Math.round(boosted * 100)}%` : ''}
                    {!canUseTalisman && disabledReason ? ` · ${disabledReason}（已禁用）` : ''}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
