import React from 'react';
import { useGameStore } from '@/store/gameStore';
import { Swords, Scale, UserCheck, UserX } from 'lucide-react';
import { useModalPause } from '@/hooks/useModalPause';
import { getResourceAffordability } from '@/domain/resourceGuards';

const choiceIcons = [Swords, Scale, UserCheck, UserX];

/**
 * 分支选择事件弹窗
 * 每月有概率弹出，玩家做出选择后影响灵石/声望/正邪度
 */
export const ChoiceEventModal: React.FC = () => {
  const choiceEvent = useGameStore(s => s.choiceEvent);
  const reportView = useGameStore(s => s.reportView);
  const spiritStones = useGameStore(s => s.spiritStones);
  const reputation = useGameStore(s => s.reputation);
  const resolveChoiceEvent = useGameStore(s => s.resolveChoiceEvent);

  // 分支选择需要玩家决策，期间暂停时间
  useModalPause('choice-event', !!choiceEvent && !reportView);

  // 报告弹窗优先展示，分支事件等报告关闭后再出现，避免同时弹出
  if (!choiceEvent || reportView) return null;

  const handleChoice = (index: number) => {
    resolveChoiceEvent(index);
  };

  // 默认选项：配置里标记的下标，缺省取第一项；弹窗里打「默认」标记并支持一键采用
  const defaultIndex = Math.min(choiceEvent.defaultIndex ?? 0, choiceEvent.choices.length - 1);
  // 资源可负担性与 store 共用闸门（契约 7.2 / 7.4）：付不起的选项禁用并明示原因
  const affordances = choiceEvent.choices.map(c => getResourceAffordability(spiritStones, reputation, c.effects));
  const safeQuickIndex = affordances[defaultIndex]?.ok
    ? defaultIndex
    : affordances.findIndex(a => a.ok);
  const allUnaffordable = safeQuickIndex < 0;
  const quickIndex = allUnaffordable ? defaultIndex : safeQuickIndex;
  const quickChoice = choiceEvent.choices[quickIndex];

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 px-4"
      onClick={() => {}} // 不允许点击外部关闭，必须做选择
    >
      <div
        className="scroll-panel-dark slide-in-up max-w-md w-full p-4 flex flex-col gap-4"
        onClick={e => e.stopPropagation()}
      >
        <div className="text-center">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-full mb-2"
            style={{ background: 'rgba(176,138,74,0.16)' }}>
            <Swords size={20} style={{ color: 'var(--ui-bronze)' }} />
          </div>
          <h3 className="font-display text-base" style={{ color: 'var(--ui-ink)' }}>
            {choiceEvent.title}
          </h3>
        </div>

        <div className="text-xs leading-relaxed px-2 py-3 rounded"
          style={{ background: 'var(--ui-paper-light)', border: '1px solid var(--ui-divider)', color: 'var(--ui-ink)' }}>
          {choiceEvent.description}
        </div>

        <div className="space-y-2">
          {choiceEvent.choices.map((choice, i) => {
            const Icon = choiceIcons[i % choiceIcons.length];
            const afford = affordances[i];
            const effectsText = [];
            if (choice.effects.spiritStoneChange) effectsText.push(`${choice.effects.spiritStoneChange > 0 ? '+' : ''}${choice.effects.spiritStoneChange}灵石`);
            if (choice.effects.reputationChange) effectsText.push(`${choice.effects.reputationChange > 0 ? '+' : ''}${choice.effects.reputationChange}声望`);
            if (choice.effects.karmaChange) effectsText.push(`正邪度${choice.effects.karmaChange > 0 ? '+' : ''}${choice.effects.karmaChange}`);
            if (choice.effects.satisfactionChange) effectsText.push(`满意度${choice.effects.satisfactionChange > 0 ? '+' : ''}${choice.effects.satisfactionChange}`);

            return (
              <button
                key={i}
                disabled={!afford.ok}
                onClick={() => handleChoice(i)}
                className="w-full text-left p-3 rounded transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100"
                style={{
                  background: 'var(--ui-paper)',
                  border: '1px solid var(--ui-divider)',
                }}
                onMouseEnter={e => { if (afford.ok) { e.currentTarget.style.borderColor = 'var(--ui-cinnabar)'; e.currentTarget.style.background = 'var(--ui-paper-light)'; } }}
                onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--ui-divider)'; e.currentTarget.style.background = 'var(--ui-paper)'; }}
              >
                <div className="flex items-start gap-2">
                  <Icon size={14} style={{ color: 'var(--ui-bronze)' }} className="mt-0.5 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium" style={{ color: 'var(--ui-ink)' }}>
                      {choice.label}
                      {i === defaultIndex && (
                        <span className="ml-1.5 align-middle text-[9px] px-1 py-0.5 rounded"
                          style={{ border: '1px solid var(--ui-bronze)', color: 'var(--ui-bronze)' }}>
                          默认
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] mt-0.5" style={{ color: 'var(--ui-ink-soft)' }}>
                      {choice.description}
                    </div>
                    {effectsText.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {effectsText.map((text, j) => (
                          <span
                            key={j}
                            className="px-1.5 py-0.5 rounded text-[9px]"
                            style={{
                              background: 'rgba(113,141,122,0.16)',
                              border: '1px solid rgba(113,141,122,0.35)',
                              color: 'var(--ui-ink)',
                            }}
                          >
                            {text}
                          </span>
                        ))}
                      </div>
                    )}
                    {afford && !afford.ok && (
                      <div className="text-[10px] mt-1" style={{ color: 'var(--ui-cinnabar)' }}>
                        {afford.reason}
                      </div>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* 一键采用可负担的默认/首选项；全部付不起时保留兜底出口（store 钳制不会欠债），避免卡死 */}
        <button
          type="button"
          onClick={() => handleChoice(quickIndex)}
          className="w-full text-[10.5px] py-1.5 rounded transition-colors"
          style={{ border: '1px dashed var(--ui-bronze)', color: 'var(--ui-ink-soft)' }}
        >
          {allUnaffordable
            ? `资源不足，以现有余量处理（${quickChoice.label}，不会欠债）`
            : `按${quickIndex === defaultIndex ? '默认' : '可负担'}选项处理（${quickChoice.label}）`}
        </button>
      </div>
    </div>
  );
};