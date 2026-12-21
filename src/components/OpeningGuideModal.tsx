import React, { useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { useUIStore } from '@/store/uiStore';
import { useGameStore } from '@/store/gameStore';
import { useReformStore } from '@/store/reformStore';
import { populationTotal } from '@/domain/reform/population';
import { SectIcon } from '@/components/icons/SectIcons';
import { DISCIPLE_STIPEND_BASE } from '@/domain/balance';

const STEP_COUNT = 4;

/** 月俸原始基准从数值域读取，显示全宗统一按 1/3 折算前的口径。 */
const MONTHLY_STIPEND = [
  { name: '杂役', status: 'servant' as const },
  { name: '外门', status: 'outer' as const },
  { name: '内门', status: 'inner' as const },
  { name: '核心', status: 'core' as const },
  { name: '长老', status: 'elder' as const },
].map(row => ({ name: row.name, value: String(DISCIPLE_STIPEND_BASE[row.status]) }));

/**
 * 新手引导（分四步）
 * 开局时替代原先的单屏「灵石之道」说明：先讲目标与核心循环，再讲时间与事件节奏，
 * 然后是收支模型，最后给出可立即执行的开局三事。
 */
export const OpeningGuideModal: React.FC = () => {
  const { showOpeningGuide, setShowOpeningGuide, requestView } = useUIStore();
  const spiritStones = useGameStore(s => s.spiritStones);
  const reputation = useGameStore(s => s.reputation);
  const discipleCount = useGameStore(s => s.disciples.length);
  const population = useReformStore(s => s.population);
  const ordinaryPopulation = population.reduce((sum, group) => sum + populationTotal(group), 0);
  const [step, setStep] = useState(0);

  // 引导期间由 Modal 统一暂停时间：开局不会边看说明边掉月结算
  if (!showOpeningGuide) return null;

  const close = () => {
    setStep(0);
    setShowOpeningGuide(false);
  };

  /** 关闭引导并直达对应分区的首要操作页 */
  const goPanel = (panel: 'people' | 'territory' | 'sect', tab?: string) => {
    close();
    const defaultTab = panel === 'people' ? 'disciples' : panel === 'territory' ? 'space' : 'economy';
    requestView({ panel, tab: tab ?? defaultTab });
  };

  const steps: React.ReactNode[] = [
    // 第 1 步：目标与核心循环
    <div className="space-y-3">
      <p className="text-[12.5px] text-[var(--ink-200)] leading-relaxed">
        你接手的是一座初立的小宗：山门刚成，门下 {discipleCount} 名弟子、{ordinaryPopulation} 名普通劳力在册，百业待兴。
        在宗务查看下次晋升条件，<b className="text-[var(--gold-200)]">把宗门一路晋升成仙门大宗</b>——弟子可以飞升离宗，宗门由后辈继续经营。
      </p>

      <div className="guide-loop">
        {[
          { icon: 'disciple', label: '招收弟子', desc: '人是一切根本' },
          { icon: 'building', label: '兴建堂口', desc: '堂口才有产出' },
          { icon: 'group', label: '分派差事', desc: '人尽其用' },
          { icon: 'gem', label: '月入灵石', desc: '滚起雪球' },
        ].map((item, i) => (
          <React.Fragment key={item.label}>
            <div className="guide-loop-node">
              <SectIcon name={item.icon as never} size={16} strokeWidth={1.8} />
              <span className="guide-loop-label">{item.label}</span>
              <span className="guide-loop-desc">{item.desc}</span>
            </div>
            {i < 3 && <span className="guide-loop-arrow">›</span>}
          </React.Fragment>
        ))}
      </div>

      <div className="guide-stat-row">
        <div className="guide-stat">
          <span className="guide-stat-label">当前灵石</span>
          <b className="guide-stat-value">{spiritStones}</b>
        </div>
        <div className="guide-stat">
          <span className="guide-stat-label">当前声望</span>
          <b className="guide-stat-value">{reputation}</b>
        </div>
        <div className="guide-stat">
          <span className="guide-stat-label">门下弟子</span>
          <b className="guide-stat-value">{discipleCount}</b>
        </div>
      </div>

      <p className="guide-tip">
        灵石是唯一的硬通货，声望决定宗门能晋升到哪一级。两者都在
        <b className="text-[var(--gold-200)]"> 顶栏 </b>
        实时显示。
      </p>
    </div>,

    // 第 2 步：时间与事件节奏
    <div className="space-y-3">
      <p className="text-[12.5px] text-[var(--ink-200)] leading-relaxed">
        时间自动流逝：<b className="text-[var(--gold-200)]">1 秒 = 1 日，30 日 = 1 个月</b>。
        顶栏时间条右侧的金色圆键是暂停键——随时按，先想清楚再让它继续走。
      </p>

      <div className="grid grid-cols-2 gap-2">
        <div className="guide-card">
          <div className="guide-card-title"><SectIcon name="trendUp" size={13} strokeWidth={1.9} />倍速</div>
          <p className="guide-card-text">一倍、二倍、四倍速度可随时切换，节奏稳了再加速。时间条会显示当月走到了哪一天。</p>
        </div>
        <div className="guide-card">
          <div className="guide-card-title"><SectIcon name="scroll" size={13} strokeWidth={1.9} />月报</div>
          <p className="guide-card-text">每月结算后，机要房「报告」会亮起红点；点开看收入、支出与弟子变化，是调经营的主要依据。报告不会自动弹出打断你。</p>
        </div>
        <div className="guide-card">
          <div className="guide-card-title"><SectIcon name="crystal" size={13} strokeWidth={1.9} />事件</div>
          <p className="guide-card-text">异闻、建筑变故、弟子结交随时可能发生，不再只在月末。异闻先进「异闻」等待处理。</p>
        </div>
        <div className="guide-card">
          <div className="guide-card-title"><SectIcon name="warning" size={13} strokeWidth={1.9} />抉择</div>
          <p className="guide-card-text">遇到分支抉择时时间会自动暂停，选完才继续，不用担心错过。</p>
        </div>
      </div>

      <p className="guide-tip guide-tip-danger">
        经营失败会灭宗：连续赤字、负债过多，宗门会被逐出仙道。撑不住时先暂停，砍掉亏钱的堂口。
      </p>
    </div>,

    // 第 3 步：收支模型
    <div className="space-y-3">
      <p className="text-[12.5px] text-[var(--ink-200)] leading-relaxed">
        弟子月俸按身份计入全宗支出，月底将全宗基数统一按 1/3 折算后取整；下表列的是折算前基准。建筑产出、岗位人手与物资生产共同影响收支，扩张前先看月报。
      </p>

      <div className="guide-stipend">
        {MONTHLY_STIPEND.map(s => (
          <div key={s.name} className="guide-stipend-item">
            <span className="guide-stipend-name">{s.name}</span>
            <b className="guide-stipend-value">{s.value}</b>
            <span className="guide-stipend-unit">灵石/月</span>
          </div>
        ))}
      </div>

      <div className="space-y-2">
        {[
          { t: '口粮与生产建筑', d: '口粮由人口治理中的普通劳力务农；领地地图上的药园产灵草、灵材作坊产玄铁与灵纸，供炼丹、炼器和制符。' },
          { t: '对外事务', d: '在「四方·区域」管理外部势力与正式契约；到「四方·试炼活动」派弟子参加试炼和宗门大比。' },
          { t: '坊市出货', d: '把富余的丹药、法器、符箓拿到坊市卖掉，周转现金流。' },
        ].map((row, i) => (
          <div key={row.t} className="guide-row">
            <span className="guide-row-index">{i + 1}</span>
            <div className="min-w-0">
              <div className="guide-row-title">{row.t}</div>
              <p className="guide-row-desc">{row.d}</p>
            </div>
          </div>
        ))}
      </div>

      <p className="guide-tip">
        开山第一年有<b className="text-[var(--gold-200)]">「开山贺仪」</b>兜底：前 6 个月每月 +90 灵石、后 6 个月每月 +50 灵石，第 13 个月起停止。
        别把贺仪当长久收入——先派弟子驻守杂役堂等产出堂口，让堂口跑出正收益、拿利润去招人。正邪度也别乱掉——
        屠戮、辱他宗会招来正道联军，每年只自然回升 1 点。
      </p>
    </div>,

    // 第 4 步：开局三事
    <div className="space-y-3">
      <p className="text-[12.5px] text-[var(--ink-200)] leading-relaxed">
        前三步知道就够了，接下来按这三件事开局，宗门就能转起来。
      </p>

      <div className="space-y-2">
        <button className="guide-action" onClick={() => goPanel('people')}>
          <span className="guide-action-index">1</span>
          <span className="guide-action-body">
            <b className="guide-action-title">招收第一批弟子</b>
            <span className="guide-action-desc">在「弟子」面板招 2-3 名，够填满一座堂口即可</span>
          </span>
          <SectIcon name="arrowRight" size={14} strokeWidth={2} />
        </button>
        <button className="guide-action" onClick={() => goPanel('people', 'reform')}>
          <span className="guide-action-index">2</span>
          <span className="guide-action-body">
            <b className="guide-action-title">建起能赚钱的堂口</b>
            <span className="guide-action-desc">在「人口治理」给普通劳力排务农班次保障口粮；宗门设施在领地地图建造，过月后核对月报</span>
          </span>
          <SectIcon name="arrowRight" size={14} strokeWidth={2} />
        </button>
        <button className="guide-action" onClick={() => goPanel('territory', 'buildings')}>
          <span className="guide-action-index">3</span>
          <span className="guide-action-body">
            <b className="guide-action-title">查看建筑用途并分配弟子</b>
            <span className="guide-action-desc">建筑清单可查看各设施职责；再到「弟子分配」安排专职弟子，普通劳力班次在「人口治理」调整</span>
          </span>
          <SectIcon name="arrowRight" size={14} strokeWidth={2} />
        </button>
      </div>

      <p className="guide-tip">
        主线任务会一路提示下一步该做什么，卡住时先看「任务」面板。
      </p>
    </div>,
  ];

  const isLast = step === STEP_COUNT - 1;

  return (
    <Modal
      isOpen={showOpeningGuide}
      onClose={close}
      title="宗门初立 · 引路篇"
      size="lg"
      footer={
        <div className="flex flex-col gap-2">
          {/* 步骤指示固定在底部，长页面也不影响点下一步 */}
          <div className="flex items-center gap-2">
            <span className="guide-step-badge">第 {step + 1} / {STEP_COUNT} 步</span>
            <div className="guide-step-dots">
              {Array.from({ length: STEP_COUNT }).map((_, i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={`第 ${i + 1} 步`}
                  onClick={() => setStep(i)}
                  className={`guide-step-dot ${i === step ? 'guide-step-dot-active' : ''}`}
                />
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={close}
              className="text-[11px] text-[var(--ink-400)] hover:text-[var(--ink-200)] transition-colors"
            >
              跳过引导
            </button>
            <div className="flex items-center gap-2">
              {step > 0 && (
                <Button variant="ghost" size="sm" onClick={() => setStep(s => s - 1)}>
                  上一步
                </Button>
              )}
              {isLast ? (
                <Button variant="gold" size="sm" onClick={close}>
                  开始经营
                </Button>
              ) : (
                <Button variant="gold" size="sm" onClick={() => setStep(s => Math.min(STEP_COUNT - 1, s + 1))}>
                  下一步
                </Button>
              )}
            </div>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        {steps[step]}
      </div>
    </Modal>
  );
};
