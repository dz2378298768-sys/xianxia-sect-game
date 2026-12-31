import React, { useState, useMemo } from 'react';
import { useGameStore } from '@/store/gameStore';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { SimpleAvatar, DiscipleAvatar } from '@/components/ui/Avatar';
import { DiscipleStatusNames, RealmOrder, getRealmDisplay } from '@/types/disciple';
import type { Disciple, DiscipleStatus } from '@/types/disciple';
import type { Building } from '@/types/building';
import { calculateDiscipleCombatPower } from '@/utils/gameLogic';
import { countVacantWorkPosts, RESIDENCE_TYPES_SET } from '@/domain/discipleAllocation';
import { Users, Building2, Shuffle, Crown, X, Check, Shield } from 'lucide-react';

import { buildingCapacity, buildingConfig, buildingName, lookupBuildingName } from '@/domain/buildingLookup';
type ViewMode = 'disciples' | 'buildings';

const DiscipleStatusDisplayNames: Record<string, string> = {
  servant: '杂役',
  outer: '外门',
  inner: '内门',
  core: '核心',
  elder: '长老',
};

const statusOrder: DiscipleStatus[] = ['mortal', 'servant', 'outer', 'inner', 'core', 'elder'];

function canDiscipleEnterBuilding(discipleStatus: DiscipleStatus, minStatus?: DiscipleStatus): boolean {
  if (!minStatus) return true;
  const discipleIndex = statusOrder.indexOf(discipleStatus);
  const minIndex = statusOrder.indexOf(minStatus);
  return discipleIndex >= minIndex;
}

function getRealmColor(realm: string): string {
  const colors: Record<string, string> = {
    mortal: 'text-gray-400',
    qi: 'text-blue-400',
    foundation: 'text-green-400',
    golden: 'text-yellow-400',
    nascent: 'text-purple-400',
    spirit: 'text-pink-400',
  };
  return colors[realm] || 'text-sect-jade';
}

function getTalentLevel(value: number): { level: string; color: string } {
  if (value >= 80) return { level: '绝世', color: 'text-sect-gold' };
  if (value >= 60) return { level: '优秀', color: 'text-sect-herb-light' };
  if (value >= 40) return { level: '普通', color: 'text-sect-jade' };
  if (value >= 20) return { level: '欠佳', color: 'text-gray-400' };
  return { level: '低劣', color: 'text-gray-500' };
}

export const AllocationPanel: React.FC = () => {
  const {
    disciples, buildings,
    assignDiscipleToBuilding, removeDiscipleFromResidence, setBuildingManager,
    batchAssignDisciples, fillVacantPosts,
  } = useGameStore();
  
  const [viewMode, setViewMode] = useState<ViewMode>('buildings');
  const [selectedDisciple, setSelectedDisciple] = useState<string | null>(null);
  const [selectedBuildingForAssign, setSelectedBuildingForAssign] = useState<string | null>(null);
  const [selectedBuildingForManager, setSelectedBuildingForManager] = useState<string | null>(null);
  // 批量分配 / 一键补位
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [batchTarget, setBatchTarget] = useState('');
  const [batchMsg, setBatchMsg] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);
  const [autoMsg, setAutoMsg] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);
  
  const activeBuildings = useMemo(() => 
    buildings.filter(b => b.status === 'active'), 
  [buildings]);
  
  // 在岗弟子 = 岗位（assignedBuilding）指向一座真实存在的工作建筑；居所床位不算岗位
  const assignedDisciples = useMemo(() =>
    disciples.filter(d => {
      if (!d.assignedBuilding) return false;
      const b = buildings.find(x => x.id === d.assignedBuilding);
      return !!b && !RESIDENCE_TYPES_SET.has(b.type) && b.assignedDisciples.includes(d.id);
    }),
  [disciples, buildings]);
  
  const vacantPosts = useMemo(() => countVacantWorkPosts(buildings), [buildings]);
  const eligibleManagers = useMemo(() => {
    const goldenIndex = RealmOrder.indexOf('golden');
    return disciples.filter(d => RealmOrder.indexOf(d.realm) >= goldenIndex);
  }, [disciples]);
  const batchWorkBuildings = useMemo(() =>
    activeBuildings.filter(b =>
      buildingCapacity(b) > 0
      && b.type !== 'secret_library'
      && !RESIDENCE_TYPES_SET.has(b.type),
    ),
  [activeBuildings]);
  
  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setBatchMsg(null);
  };
  
  const handleAutoAssign = () => {
    const res = fillVacantPosts();
    setAutoMsg({ tone: res.ok ? 'ok' : 'warn', text: res.reason });
  };
  
  const handleBatchAssign = () => {
    if (selectedIds.size === 0) {
      setBatchMsg({ tone: 'warn', text: '尚未选择弟子' });
      return;
    }
    if (!batchTarget) {
      setBatchMsg({ tone: 'warn', text: '请先选择目标堂口' });
      return;
    }
    const res = batchAssignDisciples([...selectedIds], batchTarget);
    setBatchMsg({ tone: res.ok ? 'ok' : 'warn', text: res.reason });
    if (res.ok) setSelectedIds(new Set());
  };
  
  const handleBatchWithdraw = () => {
    if (selectedIds.size === 0) {
      setBatchMsg({ tone: 'warn', text: '尚未选择弟子' });
      return;
    }
    const res = batchAssignDisciples([...selectedIds], null);
    setBatchMsg({ tone: res.ok ? 'ok' : 'warn', text: res.reason });
    if (res.ok) setSelectedIds(new Set());
  };
  
  const handleAssign = (discipleId: string, buildingId: string) => {
    assignDiscipleToBuilding(discipleId, buildingId);
    setSelectedDisciple(null);
  };

  // 居所与工作堂口是两套事实：
  // - 居所成员只认 building.assignedDisciples（床位记录）
  // - 工作堂口成员只认 disciple.assignedBuilding（岗位记录）
  const isResidenceBuilding = (b: Building) => RESIDENCE_TYPES_SET.has(b.type);
  const membersOfBuilding = (building: Building): Disciple[] => isResidenceBuilding(building)
    ? disciples.filter(d => building.assignedDisciples.includes(d.id))
    : disciples.filter(d => d.assignedBuilding === building.id);
  const handleRemoveMember = (building: Building, discipleId: string) => {
    if (isResidenceBuilding(building)) removeDiscipleFromResidence(discipleId, building.id);
    else assignDiscipleToBuilding(discipleId, '');
  };
  const residenceOfDisciple = (disciple: Disciple) =>
    buildings.find(b => RESIDENCE_TYPES_SET.has(b.type) && b.assignedDisciples.includes(disciple.id));
  const workBuildingOfDisciple = (disciple: Disciple) => {
    if (!disciple.assignedBuilding) return null;
    const b = buildings.find(x => x.id === disciple.assignedBuilding);
    return b && !RESIDENCE_TYPES_SET.has(b.type) ? b : null;
  };
  
  const handleSetManager = (buildingId: string, discipleId: string | null) => {
    setBuildingManager(buildingId, discipleId);
    setSelectedBuildingForManager(null);
  };
  
  const selectedDiscipleData = disciples.find(d => d.id === selectedDisciple);
  const selectedBuildingForAssignData = buildings.find(b => b.id === selectedBuildingForAssign);
  const selectedBuildingForManagerData = buildings.find(b => b.id === selectedBuildingForManager);
  
  return (
    <div className="panel-sheet">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <p className="text-[11px] text-[var(--ink-400)]">
          在岗 {assignedDisciples.length} / 共 {disciples.length} 名弟子 · 工作空岗 {vacantPosts}
        </p>
        <Button 
          variant="gold" 
          size="sm"
          onClick={handleAutoAssign}
          disabled={vacantPosts === 0}
        >
          <Shuffle size={16} className="mr-1" />
          一键补位 ({vacantPosts})
        </Button>
      </div>
      {autoMsg && (
        <div className={`rounded-lg border px-2.5 py-1.5 text-[11px] ${
          autoMsg.tone === 'ok'
            ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'
            : 'border-amber-400/30 bg-amber-400/10 text-amber-200'
        }`}>
          {autoMsg.text}
        </div>
      )}
      
      <div className="flex gap-1.5">
        <button
          onClick={() => setViewMode('buildings')}
          className={`inline-flex items-center gap-1.5 px-3 min-h-[30px] rounded-full text-[11.5px] transition-colors ${
            viewMode === 'buildings'
              ? 'bg-[rgba(212,168,87,0.18)] text-[var(--gold-200)] border border-[rgba(212,168,87,0.45)]'
              : 'text-[var(--ink-300)] hover:text-[var(--ink-100)] border border-transparent'
          }`}
        >
          <Building2 size={14} />
          按建筑查看
        </button>
        <button
          onClick={() => setViewMode('disciples')}
          className={`inline-flex items-center gap-1.5 px-3 min-h-[30px] rounded-full text-[11.5px] transition-colors ${
            viewMode === 'disciples'
              ? 'bg-[rgba(212,168,87,0.18)] text-[var(--gold-200)] border border-[rgba(212,168,87,0.45)]'
              : 'text-[var(--ink-300)] hover:text-[var(--ink-100)] border border-transparent'
          }`}
        >
          <Users size={14} />
          按弟子查看
        </button>
      </div>
      
      {viewMode === 'disciples' && (
        <div className="space-y-2 rounded-lg border border-sect-gold/15 bg-black/20 p-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-[var(--ink-300)]">
              已选 <b className="text-[var(--gold-200)]">{selectedIds.size}</b> 人
            </span>
            <select
              aria-label="批量分配目标堂口"
              value={batchTarget}
              onChange={e => { setBatchTarget(e.target.value); setBatchMsg(null); }}
              className="h-8 min-w-0 flex-1 rounded border border-sect-gold/30 bg-[rgba(242,232,206,0.85)] px-1.5 text-[11px] text-sect-jade"
            >
              <option value="">— 选择目标堂口 —</option>
              {batchWorkBuildings.map(b => (
                <option key={b.id} value={b.id}>
                  {buildingName(b)}（{b.assignedDisciples.length}/{buildingCapacity(b)}）
                </option>
              ))}
            </select>
            <Button size="sm" variant="gold" disabled={selectedIds.size === 0} onClick={handleBatchAssign}>
              批量分配
            </Button>
            <Button size="sm" variant="outline" disabled={selectedIds.size === 0} onClick={handleBatchWithdraw}>
              批量撤回岗位
            </Button>
            {selectedIds.size > 0 && (
              <button
                type="button"
                className="text-[11px] text-[var(--ink-300)] underline"
                onClick={() => { setSelectedIds(new Set()); setBatchMsg(null); }}
              >
                清空选择
              </button>
            )}
          </div>
          <div className="text-[10px] text-[var(--ink-400)]">
            在下方弟子卡左上角勾选多人，可一次分配到同一堂口或批量撤回岗位；居所不会被批量改动。
          </div>
          {batchMsg && (
            <div className={`text-[11px] ${batchMsg.tone === 'ok' ? 'text-emerald-300' : 'text-amber-300'}`}>
              {batchMsg.text}
            </div>
          )}
        </div>
      )}
      
      {viewMode === 'buildings' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {activeBuildings.map(building => {
            const buildingDisciples = membersOfBuilding(building);
            const buildingIsResidence = isResidenceBuilding(building);
            const manager = building.managerId ? disciples.find(d => d.id === building.managerId) : null;
            
            return (
              <Card key={building.id} className="hover:border-sect-gold/40 transition-colors">
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-sect-gold/20">
                      <Building2 size={20} className="text-sect-gold" />
                    </div>
                    <div>
                      <h3 className="font-display text-sect-jade">
                        {buildingName(building)}
                      </h3>
                      <Badge variant="gold" size="sm">{building.level} 级</Badge>
                    </div>
                  </div>
                  {manager && (
                    <Badge variant="pill" className="flex items-center gap-1">
                      <Crown size={12} className="text-sect-gold" />
                      {manager.name}
                    </Badge>
                  )}
                </div>
                
                <div className="space-y-2 text-sm mb-4">
                  <div className="flex justify-between">
                    <span className="text-sect-jade/60">{buildingIsResidence ? '住户' : '弟子'}</span>
                    <span className="text-sect-jade">
                      {buildingDisciples.length} / {buildingCapacity(building)}
                    </span>
                  </div>
                  {buildingConfig(building).minDiscipleStatus && (
                    <div className="flex justify-between">
                      <span className="text-sect-jade/60 flex items-center gap-1">
                        <Shield size={14} /> 准入
                      </span>
                      <span className="text-sect-gold">
                        {DiscipleStatusDisplayNames[buildingConfig(building).minDiscipleStatus]}及以上
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-sect-jade/60">管理者</span>
                    <span className={manager ? 'text-sect-gold' : 'text-sect-jade/40'}>
                      {manager ? `${manager.name} (${DiscipleStatusNames[manager.status]})` : '未设置'}
                    </span>
                  </div>
                </div>
                
                {/* 已分配弟子列表 + 取消分配（需求2） */}
                {buildingDisciples.length > 0 && (
                  <div className="space-y-1.5 mt-3 pt-3 border-t border-sect-gold/10">
                    <div className="text-xs text-sect-jade/50 flex items-center gap-1">
                      <Users size={12} /> {buildingIsResidence ? '住户（点击移出居所）' : '已分配弟子（点击取消分配）'}
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto pr-1">
                      {buildingDisciples.map(d => (
                        <button
                          key={d.id}
                          onClick={() => handleRemoveMember(building, d.id)}
                          title={buildingIsResidence ? '点击将该弟子移出此居所' : '点击取消该弟子在此建筑的分配'}
                          className="group flex items-center gap-1 px-2 py-1 rounded bg-sect-gold/10 border border-sect-gold/20 hover:border-rose-500/50 hover:bg-rose-500/10 transition-colors"
                        >
                          <span className="text-xs text-sect-jade truncate max-w-[80px]">{d.name}</span>
                          <X size={12} className="text-sect-jade/40 group-hover:text-rose-300 shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1"
                    onClick={() => setSelectedBuildingForAssign(building.id)}
                  >
                    <Users size={14} className="mr-1" />
                    {buildingIsResidence ? '安排入住' : '分配弟子'}
                  </Button>
                  <Button
                    variant={manager ? 'gold' : 'ghost'}
                    size="sm"
                    onClick={() => setSelectedBuildingForManager(building.id)}
                    title={eligibleManagers.length === 0 ? '暂无内门及以上弟子可担任管理者' : '设置管理者'}
                  >
                    <Crown size={14} />
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {disciples.map(disciple => {
            const assignedBuilding = workBuildingOfDisciple(disciple);
            const residence = residenceOfDisciple(disciple);
            
            return (
              <Card 
                key={disciple.id} 
                className={`hover:border-sect-gold/40 transition-colors cursor-pointer ${selectedIds.has(disciple.id) ? 'ring-1 ring-sect-gold/50' : ''}`}
                onClick={() => setSelectedDisciple(disciple.id)}
              >
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    aria-label={`选择${disciple.name}`}
                    checked={selectedIds.has(disciple.id)}
                    onChange={() => toggleSelect(disciple.id)}
                    onClick={e => e.stopPropagation()}
                    className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-[var(--gold-200)]"
                  />
                  <SimpleAvatar seed={disciple.avatarSeed} size={40} status={disciple.status} realm={disciple.realm} name={disciple.name} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-display text-sect-jade truncate">
                        {disciple.name}
                      </span>
                      {disciple.managingBuilding && (
                        <Crown size={14} className="text-sect-gold" />
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5">
                      <Badge variant="default" size="sm">
                        {DiscipleStatusNames[disciple.status]}
                      </Badge>
                      <span className={`text-xs ${getRealmColor(disciple.realm)}`}>
                        {getRealmDisplay(disciple)}
                      </span>
                    </div>
                  </div>
                </div>
                
                <div className="mt-3 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-sect-jade/50">岗位</span>
                    <span className={assignedBuilding ? 'text-sect-jade' : 'text-sect-jade/40'}>
                      {lookupBuildingName(assignedBuilding?.type, '未分配')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sect-jade/50">居所</span>
                    <span className={residence ? 'text-sect-jade' : 'text-sect-jade/40'}>
                      {lookupBuildingName(residence?.type, '无床位')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sect-jade/50">灵韵</span>
                    <span className={getTalentLevel(disciple.hiddenTalents.spiritRhythm).color}>
                      {getTalentLevel(disciple.hiddenTalents.spiritRhythm).level}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sect-jade/50">贡献点</span>
                    <span className="text-sect-herb-light">
                      {Math.floor(disciple.contributionPoints)}
                    </span>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      
      {/* 分配弟子弹窗 */}
      <Modal
        isOpen={!!selectedBuildingForAssign}
        onClose={() => setSelectedBuildingForAssign(null)}
        title="分配弟子"
        size="lg"
      >
        {selectedBuildingForAssignData && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 p-3 rounded-lg bg-sect-ink-light/30">
              <div className="p-2 rounded-lg bg-sect-gold/20">
                <Building2 size={24} className="text-sect-gold" />
              </div>
              <div>
                <div className="font-display text-xl text-sect-gold">
                  {buildingName(selectedBuildingForAssignData)}
                </div>
                <div className="text-sm text-sect-jade/60">
                  容量：{selectedBuildingForAssignData.assignedDisciples.length} / {buildingCapacity(selectedBuildingForAssignData)}
                  {buildingConfig(selectedBuildingForAssignData).minDiscipleStatus && (
                    <span className="ml-2">
                      准入：{DiscipleStatusDisplayNames[buildingConfig(selectedBuildingForAssignData).minDiscipleStatus]}及以上
                    </span>
                  )}
                </div>
              </div>
            </div>
            
            <div>
              <h4 className="font-display text-sect-jade mb-3 flex items-center gap-2">
                <Users size={16} />
                {isResidenceBuilding(selectedBuildingForAssignData) ? '可安排入住的弟子' : '可分配弟子'}
              </h4>
              <div className="space-y-2 max-h-96 overflow-y-auto pr-2">
                {disciples
                  .filter(d => d.status !== 'elder')
                  .sort((a, b) => calculateDiscipleCombatPower(b) - calculateDiscipleCombatPower(a))
                  .map(disciple => {
                    const targetBuilding = selectedBuildingForAssignData;
                    const targetIsResidence = isResidenceBuilding(targetBuilding);
                    const isAssignedHere = targetIsResidence
                      ? targetBuilding.assignedDisciples.includes(disciple.id)
                      : disciple.assignedBuilding === targetBuilding.id;
                    const canEnter = canDiscipleEnterBuilding(
                      disciple.status as DiscipleStatus,
                      buildingConfig(selectedBuildingForAssignData).minDiscipleStatus
                    );
                    
                    return (
                      <div
                        key={disciple.id}
                        className={`flex items-center justify-between p-3 rounded-lg border transition-colors ${
                          !canEnter
                            ? 'border-gray-700/30 opacity-40'
                            : isAssignedHere
                            ? 'border-sect-gold/50 bg-sect-gold/10'
                            : 'border-sect-gold/20 hover:border-sect-gold/40 hover:bg-sect-ink-light/30 cursor-pointer'
                        }`}
                        onClick={() => {
                          if (!canEnter) return;
                          if (isAssignedHere) {
                            handleRemoveMember(targetBuilding, disciple.id);
                          } else {
                            assignDiscipleToBuilding(disciple.id, targetBuilding.id);
                          }
                        }}
                      >
                        <div className="flex items-center gap-3">
                          <SimpleAvatar seed={disciple.avatarSeed} size={40} status={disciple.status} realm={disciple.realm} name={disciple.name} />
                          <div>
                            <div className="font-display text-sect-jade text-sm">
                              {disciple.name}
                            </div>
                            <div className="text-xs text-sect-jade/50 flex items-center gap-2">
                              <Badge variant="default" size="sm">
                                {DiscipleStatusNames[disciple.status]}
                              </Badge>
                              <span className={getRealmColor(disciple.realm)}>
                                {getRealmDisplay(disciple)}
                              </span>
                              <span className="text-sect-gold/50">
                                战力 {Math.floor(calculateDiscipleCombatPower(disciple)).toLocaleString()}
                              </span>
                              {disciple.managingBuilding && (
                                <Crown size={12} className="text-sect-gold" />
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {isAssignedHere && (
                            <Badge variant="gold" size="sm">
                              <Check size={12} className="mr-1" />
                              {targetIsResidence ? '已入住' : '已分配'}
                            </Badge>
                          )}
                          {!canEnter && (
                            <span className="text-xs text-red-400/70">身份不足</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
        )}
      </Modal>
      
      {/* 设置管理者弹窗 */}
      <Modal
        isOpen={!!selectedBuildingForManager}
        onClose={() => setSelectedBuildingForManager(null)}
        title="设置管理者"
        size="md"
      >
        {selectedBuildingForManagerData && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 p-3 rounded-lg bg-sect-ink-light/30">
              <div className="p-2 rounded-lg bg-sect-gold/20">
                <Building2 size={24} className="text-sect-gold" />
              </div>
              <div>
                <div className="font-display text-xl text-sect-gold">
                  {buildingName(selectedBuildingForManagerData)}
                </div>
                <div className="text-sm text-sect-jade/60">
                  管理者可提升 {buildingName(selectedBuildingForManagerData)} 效率 30%+
                </div>
              </div>
            </div>
            
            <div>
              <h4 className="font-display text-sect-jade mb-3 flex items-center gap-2">
                <Users size={16} />
                选择管理者（需内门及以上）
              </h4>
              <div className="space-y-2 max-h-80 overflow-y-auto pr-2">
                {eligibleManagers.length === 0 ? (
                  <div className="text-center py-8 text-sect-jade/40">
                    暂无符合条件的弟子（需内门及以上）
                  </div>
                ) : (
                  eligibleManagers.map(disciple => {
                    const isCurrent = selectedBuildingForManagerData.managerId === disciple.id;
                    
                    return (
                      <div
                        key={disciple.id}
                        className={`flex items-center justify-between p-3 rounded-lg border transition-colors cursor-pointer ${
                          isCurrent
                            ? 'border-sect-gold/50 bg-sect-gold/10'
                            : 'border-sect-gold/20 hover:border-sect-gold/40 hover:bg-sect-ink-light/30'
                        }`}
                        onClick={() => handleSetManager(selectedBuildingForManagerData.id, disciple.id)}
                      >
                        <div className="flex items-center gap-3">
                          <SimpleAvatar seed={disciple.avatarSeed} size={40} status={disciple.status} realm={disciple.realm} name={disciple.name} />
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-display text-sect-jade">
                                {disciple.name}
                              </span>
                              {isCurrent && <Crown size={14} className="text-sect-gold" />}
                            </div>
                            <div className="flex items-center gap-2 mt-0.5">
                              <Badge variant="default" size="sm">
                                {DiscipleStatusNames[disciple.status]}
                              </Badge>
                              <span className={`text-xs ${getRealmColor(disciple.realm)}`}>
                                {getRealmDisplay(disciple)}
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-sect-jade/60">
                            贡献 {Math.floor(disciple.contributionPoints)}
                          </span>
                          {isCurrent && (
                            <Badge variant="gold" size="sm">
                              <Check size={12} className="mr-1" />
                              当前
                            </Badge>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
            
            {selectedBuildingForManagerData.managerId && (
              <Button 
                variant="ghost" 
                className="w-full"
                onClick={() => {
                  handleSetManager(selectedBuildingForManagerData.id, null);
                  setSelectedBuildingForManager(null);
                }}
              >
                <X size={14} className="mr-1" />
                取消管理者
              </Button>
            )}
          </div>
        )}
      </Modal>
      
      {/* 弟子详情弹窗（按弟子查看时点击） */}
      <Modal
        isOpen={!!selectedDisciple}
        onClose={() => setSelectedDisciple(null)}
        title="弟子分配"
        size="md"
      >
        {selectedDiscipleData && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 p-3 rounded-lg bg-sect-ink-light/30">
              <DiscipleAvatar seed={selectedDiscipleData.avatarSeed} size={48} status={selectedDiscipleData.status} realm={selectedDiscipleData.realm} name={selectedDiscipleData.name} />
              <div>
                <div className="font-display text-sect-gold">
                  {selectedDiscipleData.name}
                </div>
                <div className="flex items-center gap-2 mt-0.5">
                  <Badge variant="default" size="sm">
                    {DiscipleStatusNames[selectedDiscipleData.status]}
                  </Badge>
                  <span className={`text-sm ${getRealmColor(selectedDiscipleData.realm)}`}>
                    {getRealmDisplay(selectedDiscipleData)}
                  </span>
                </div>
              </div>
            </div>
            
            <div>
              <h4 className="font-display text-sect-jade mb-3 flex items-center gap-2">
                <Building2 size={16} />
                选择要分配的堂口
              </h4>
              <div className="space-y-2 max-h-80 overflow-y-auto pr-2">
                {activeBuildings
                  .filter(b => buildingCapacity(b) > 0)
                  .map(building => {
                    const buildingIsResidence = isResidenceBuilding(building);
                    const buildingDisciples = membersOfBuilding(building);
                    const isFull = buildingDisciples.length >= buildingCapacity(building);
                    const isCurrent = buildingIsResidence
                      ? building.assignedDisciples.includes(selectedDiscipleData.id)
                      : selectedDiscipleData.assignedBuilding === building.id;
                    const canEnter = canDiscipleEnterBuilding(
                      selectedDiscipleData.status as DiscipleStatus, 
                      buildingConfig(building).minDiscipleStatus
                    );
                    const handleRowClick = () => {
                      if (!canEnter) return;
                      if (isCurrent) {
                        // 居所：再点一次即退宿；工作堂口维持原语义（当前岗位点击无动作）
                        if (buildingIsResidence) handleRemoveMember(building, selectedDiscipleData.id);
                        return;
                      }
                      if (isFull) return;
                      handleAssign(selectedDiscipleData.id, building.id);
                    };
                    
                    return (
                      <div
                        key={building.id}
                        className={`flex items-center justify-between p-3 rounded-lg border transition-colors ${
                          !canEnter
                            ? 'border-gray-700/30 opacity-40'
                            : isCurrent
                            ? 'border-sect-gold/50 bg-sect-gold/10'
                            : isFull
                            ? 'border-gray-700/50 opacity-50'
                            : 'border-sect-gold/20 hover:border-sect-gold/40 hover:bg-sect-ink-light/30 cursor-pointer'
                        }`}
                        onClick={handleRowClick}
                        title={buildingIsResidence && isCurrent ? '点击移出该居所' : undefined}
                      >
                        <div className="flex items-center gap-3">
                          <Building2 size={18} className="text-sect-gold" />
                          <div>
                            <div className="font-display text-sect-jade text-sm">
                              {buildingName(building)}
                            </div>
                            <div className="text-xs text-sect-jade/50 flex items-center gap-2">
                              {buildingConfig(building).minDiscipleStatus && (
                                <span className="flex items-center gap-1">
                                  <Shield size={12} />
                                  准入：{DiscipleStatusDisplayNames[buildingConfig(building).minDiscipleStatus]}及以上
                                </span>
                              )}
                              {RealmOrder.indexOf(selectedDiscipleData.realm) >= RealmOrder.indexOf('golden') && (
                                <span className="text-sect-gold/70">可担任管理者</span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-sect-jade/60">
                            {buildingDisciples.length}/{buildingCapacity(building)}
                          </span>
                          {isCurrent && (
                            <Badge variant="gold" size="sm">
                              <Check size={12} className="mr-1" />
                              当前
                            </Badge>
                          )}
                          {isFull && !isCurrent && (
                            <Badge variant="default" size="sm">已满</Badge>
                          )}
                          {!canEnter && (
                            <Badge variant="default" size="sm" className="text-red-400/70">身份不足</Badge>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
            
            {selectedDiscipleData.assignedBuilding && workBuildingOfDisciple(selectedDiscipleData) && (
              <Button 
                variant="ghost" 
                className="w-full"
                onClick={() => {
                  handleAssign(selectedDiscipleData.id, '');
                  setSelectedDisciple(null);
                }}
              >
                <X size={14} className="mr-1" />
                取消分配（岗位）
              </Button>
            )}
            {(() => {
              const currentResidence = residenceOfDisciple(selectedDiscipleData);
              if (!currentResidence) return null;
              return (
                <Button
                  variant="ghost"
                  className="w-full"
                  onClick={() => {
                    removeDiscipleFromResidence(selectedDiscipleData.id, currentResidence.id);
                    setSelectedDisciple(null);
                  }}
                >
                  <X size={14} className="mr-1" />
                  移出居所（{buildingName(currentResidence)}）
                </Button>
              );
            })()}
          </div>
        )}
      </Modal>
    </div>
  );
};
