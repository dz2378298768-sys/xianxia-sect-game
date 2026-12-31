import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useGameStore } from '@/store/gameStore';
import { useUIStore } from '@/store/uiStore';
import { SectIcon } from '@/components/icons/SectIcons';
import { getSlots, SAVE_SLOT_COUNT, type SaveSlotMeta } from '@/utils/saveSlots';
import { isMusicEnabled, isSfxEnabled, setMusicEnabled, setSfxEnabled } from '@/utils/audio';
import { useModalPause } from '@/hooks/useModalPause';
import { useOverlayModal } from '@/hooks/useOverlayModal';

type SystemVariant = 'inline' | 'rail';

/**
 * 系统机关：存档、兑换、引导、音画设置、返回主菜单。
 * 同一套逻辑同时服务紧凑顶栏与桌面右侧机关匣，避免两套状态各自漂移。
 */
export const SystemMenu: React.FC<{ variant?: SystemVariant }> = ({ variant = 'inline' }) => {
  const {
    setReturnToMenuConfirm, saveToSlot, loadFromSlot, redeemCodeUsed,
    useRedeemCode: redeemCode,
  } = useGameStore();
  const { setShowOpeningGuide } = useUIStore();

  const [menuOpen, setMenuOpen] = useState(false);
  const [showSavePicker, setShowSavePicker] = useState(false);
  const [slots, setSlots] = useState<(SaveSlotMeta | null)[]>(new Array(SAVE_SLOT_COUNT).fill(null));
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [showRedeemCode, setShowRedeemCode] = useState(false);
  const [redeemInput, setRedeemInput] = useState('');
  const [redeemResult, setRedeemResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [musicOn, setMusicOn] = useState(isMusicEnabled());
  const [sfxOn, setSfxOn] = useState(isSfxEnabled());

  const refreshSlots = () => setSlots(getSlots());
  useEffect(() => { refreshSlots(); }, [showSavePicker]);

  // 关闭函数必须直写 setState：禁止自引用（曾因 useCallback 自递归导致弹窗永远关不掉，阶段 10 修复）
  const closeSavePicker = useCallback(() => setShowSavePicker(false), []);
  const closeRedeemCode = useCallback(() => { setShowRedeemCode(false); setRedeemResult(null); }, []);
  const closeSettings = useCallback(() => setShowSettings(false), []);

  useModalPause('system-save', showSavePicker);
  useModalPause('system-redeem', showRedeemCode);
  useModalPause('system-settings', showSettings);
  // 自绘弹窗同样接入共享浮层栈：ESC 只关栈顶，不穿透关掉底层 activePanel（契约 8.1）
  useOverlayModal(showSavePicker, closeSavePicker);
  useOverlayModal(showRedeemCode, closeRedeemCode);
  useOverlayModal(showSettings, closeSettings);

  const showSaveToast = (msg: string, ms = 3600) => {
    setSaveToast(msg);
    window.setTimeout(() => setSaveToast(null), ms);
  };

  const handleSave = (slotIndex: number) => {
    const r = saveToSlot(slotIndex);
    if (!r || r.ok === false) {
      const reason = r && r.ok === false ? r.reason : '未知原因';
      showSaveToast(reason);
      return;
    }
    refreshSlots();
    closeSavePicker();
    showSaveToast(`已保存到第 ${slotIndex + 1} 号存档位`, 2000);
  };

  // 局内读档必须真正调 store action（契约 8.1 / 新 Bug #1）
  const handleLoad = (slotIndex: number) => {
    const ok = loadFromSlot(slotIndex);
    if (!ok) {
      showSaveToast('读取失败：存档损坏或版本不受支持');
      return;
    }
    closeSavePicker();
  };

  const menuItems = (
    <>
      <button className="system-menu-item" onClick={() => { setMenuOpen(false); setShowSavePicker(true); }}>
        保存 / 读取
      </button>
      <button className="system-menu-item" onClick={() => { setMenuOpen(false); setShowRedeemCode(true); }} disabled={redeemCodeUsed}>
        兑换码{redeemCodeUsed ? '（已使用）' : ''}
      </button>
      <button className="system-menu-item" onClick={() => { setMenuOpen(false); setShowOpeningGuide(true); }}>
        引路篇
      </button>
      <button className="system-menu-item" onClick={() => { setMenuOpen(false); setShowSettings(true); }}>
        设置
      </button>
      <div className="system-menu-divider" />
      <button className="system-menu-item system-menu-item-danger" onClick={() => { setMenuOpen(false); setReturnToMenuConfirm(true); }}>
        返回主菜单
      </button>
    </>
  );

  return (
    <>
      <div className={variant === 'rail' ? 'system-rail' : 'system-inline'}>
        <button
          className={variant === 'rail' ? 'system-rail-trigger' : 'system-inline-trigger'}
          onClick={() => setMenuOpen(v => !v)}
          title="机关设置"
          aria-expanded={menuOpen}
        >
          <SectIcon name="list" size={variant === 'rail' ? 16 : 15} strokeWidth={1.8} />
          {variant === 'rail' ? (
            <span className="system-rail-trigger-label">
              <b>机关匣</b>
              <small>存档 · 音画 · 引导</small>
            </span>
          ) : null}
        </button>

        {menuOpen && (
          <div className="system-menu-popover">
            {menuItems}
          </div>
        )}
        {saveToast && <div className="system-save-toast">{saveToast}</div>}
      </div>

      {/* 弹窗必须 portal 到 body：桌面右侧栏 .desktop-right-rail 带 transform，
          会把 position:fixed 的全屏遮罩困在栏内（实测只盖住右侧 292px）。 */}
      {createPortal(<>
      {showSavePicker && (
        <div className="system-modal-backdrop" onClick={() => closeSavePicker()}>
          <div className="system-modal system-modal-save" onClick={e => e.stopPropagation()}>
            <div className="system-modal-head">
              <h3>存档 / 读取</h3>
              <button onClick={() => closeSavePicker()}>关闭</button>
            </div>
            {slots.map((slot, i) => (
              <div key={i} className="system-save-slot">
                <div className="min-w-0 flex-1">
                  <div className="system-save-slot-title">存档位 {i + 1}</div>
                  {slot ? (
                    <div className="system-save-slot-meta">
                      {slot.sectName} · 第{slot.year}年{slot.month}月 · {slot.sectLevel}
                    </div>
                  ) : (
                    <div className="system-save-slot-empty">空</div>
                  )}
                </div>
                <div className="flex gap-1 ml-2">
                  <button className="btn-ink text-[10px] px-2 py-1" onClick={() => handleSave(i)}>保存</button>
                  {slot && (
                    <button className="btn-ink text-[10px] px-2 py-1" onClick={() => handleLoad(i)}>读取</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {showRedeemCode && (
        <div className="system-modal-backdrop" onClick={() => { closeRedeemCode(); }}>
          <div className="system-modal" onClick={e => e.stopPropagation()}>
            <div className="system-modal-head">
              <h3>兑换码</h3>
              <button onClick={() => { closeRedeemCode(); }}>关闭</button>
            </div>
            <input
              className="system-input"
              placeholder="输入兑换码"
              value={redeemInput}
              onChange={e => setRedeemInput(e.target.value)}
            />
            {redeemResult && (
              <div className={`system-hint ${redeemResult.ok ? 'is-ok' : 'is-bad'}`}>{redeemResult.msg}</div>
            )}
            <div className="flex gap-2">
              <button className="btn-ink flex-1 text-xs" onClick={() => {
                const result = redeemCode(redeemInput);
                setRedeemResult({ ok: result.ok, msg: result.reason || (result.ok ? '兑换成功' : '兑换失败') });
                setRedeemInput('');
              }}>兑换</button>
              <button className="btn-ink flex-1 text-xs" onClick={() => { closeRedeemCode(); }}>取消</button>
            </div>
          </div>
        </div>
      )}

      {showSettings && (
        <div className="system-modal-backdrop" onClick={() => closeSettings()}>
          <div className="system-modal" onClick={e => e.stopPropagation()}>
            <div className="system-modal-head">
              <h3>设置</h3>
              <button onClick={() => closeSettings()}>关闭</button>
            </div>
            <div className="system-setting-row">
              <div>
                <div className="system-setting-title">背景音乐</div>
                <div className="system-setting-desc">两首修仙配乐循环播放</div>
              </div>
              <button
                className={`system-switch ${musicOn ? 'is-on' : ''}`}
                onClick={() => { const next = !musicOn; setMusicOn(next); setMusicEnabled(next); }}
                aria-pressed={musicOn}
              >
                <span />
              </button>
            </div>
            <div className="system-setting-row">
              <div>
                <div className="system-setting-title">音效</div>
                <div className="system-setting-desc">按键点击、通知等操作音效</div>
              </div>
              <button
                className={`system-switch ${sfxOn ? 'is-on' : ''}`}
                onClick={() => { const next = !sfxOn; setSfxOn(next); setSfxEnabled(next); }}
                aria-pressed={sfxOn}
              >
                <span />
              </button>
            </div>
            <div className="system-version">版本 {__APP_VERSION__}</div>
          </div>
        </div>
      )}
      </>, document.body)}
    </>
  );
};
