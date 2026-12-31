import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { useGameStore, mergeSavedGame, type GameState } from './gameStore';
import { useClockStore } from './clockStore';
import { CURRENT_SAVE_FORMAT_VERSION } from '@/utils/saveSlots';

/**
 * 无广告 / 无变现专项守卫：
 * 游戏不接广告、无任何变现方式。广告 SDK、广告位参数、激励奖励动作与广告权限均已移除；
 * 旧档落盘的 adRewardTotal 在读档时静默剥离（不升版本、不拒档）。
 */

// 编译期反证：谁把广告字段/动作加回 GameState，tsc 直接报错
type RemovedAdKeys = Extract<keyof GameState, 'adRewardTotal' | 'grantAdReward'>;
const _typeCheck: [RemovedAdKeys] extends [never] ? true : false = true;
void _typeCheck;

const RETIRED_AD_KEYS = ['adRewardTotal', 'grantAdReward'] as const;

function expectNoAdFields(obj: object) {
  for (const key of RETIRED_AD_KEYS) {
    expect(Object.prototype.hasOwnProperty.call(obj, key), `不应残留广告字段/动作 ${key}`).toBe(false);
  }
}

const AD_ONLY_PERMISSIONS = [
  'android.permission.READ_PHONE_STATE',
  'android.permission.QUERY_ALL_PACKAGES',
  'android.permission.REQUEST_INSTALL_PACKAGES',
  'android.permission.BLUETOOTH',
  'android.permission.BLUETOOTH_CONNECT',
  'android.permission.ACCESS_FINE_LOCATION',
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.POST_NOTIFICATIONS',
];

describe('无广告 / 无变现专项守卫', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('清修宗');
    useClockStore.getState().reset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('GameState 类型与初始 store 实例均不含 adRewardTotal / grantAdReward', () => {
    const state = useGameStore.getState();
    expectNoAdFields(state);
    expect(state.spiritStones).toBeGreaterThan(0);
  });

  it('mergeSavedGame：旧档携带 adRewardTotal 时静默剥离，不升版本不拒档、灵石不被改动', () => {
    const state = useGameStore.getState();
    const beforeStones = state.spiritStones;
    const legacy = {
      ...state,
      saveFormatVersion: CURRENT_SAVE_FORMAT_VERSION,
      adRewardTotal: 12500,
    } as unknown as Record<string, unknown>;

    const restored = mergeSavedGame(legacy, state);
    expect(restored.unsupportedSaveNotice).toBeFalsy();
    expect(restored.saveFormatVersion).toBe(CURRENT_SAVE_FORMAT_VERSION);
    expect(restored.spiritStones).toBe(beforeStones);
    expectNoAdFields(restored);
  });

  it('loadFromSlot：手动槽位旧档携带 adRewardTotal 时同样剥离', () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => { data.set(k, v); },
      removeItem: (k: string) => { data.delete(k); },
    };
    vi.stubGlobal('window', { localStorage: storage });
    vi.stubGlobal('localStorage', storage);

    useGameStore.getState().saveToSlot(0);
    const slots = JSON.parse(data.get('sect-save-slots') ?? '[]');
    expect(slots[0]?.snapshot).toBeTruthy();
    slots[0].snapshot.adRewardTotal = 8800;
    data.set('sect-save-slots', JSON.stringify(slots));

    expect(useGameStore.getState().loadFromSlot(0)).toBe(true);
    expectNoAdFields(useGameStore.getState());
  });

  it('原生与 UI 静态守卫：无广告 Activity/插件/依赖/权限，TapTap 登录与非广告能力保留', () => {
    const root = process.cwd();
    const manifest = fs.readFileSync(path.join(root, 'android/app/src/main/AndroidManifest.xml'), 'utf-8');
    expect(manifest).not.toContain('MockAdActivity');
    for (const perm of AD_ONLY_PERMISSIONS) {
      expect(manifest, `AndroidManifest 不应再声明广告权限 ${perm}`).not.toContain(perm);
    }
    expect(manifest).toContain('android.permission.INTERNET');
    expect(manifest).toContain('com.taptap.sdk.login.TapTapLoginActivity');
    expect(manifest).toContain('android:name="com.taptap"');

    const appGradle = fs.readFileSync(path.join(root, 'android/app/build.gradle'), 'utf-8');
    expect(appGradle).not.toContain('DirichletAD');
    expect(appGradle).not.toContain('pangle.cn');
    expect(appGradle).not.toContain('qq.e.union');
    expect(appGradle).not.toContain('tapsdk.tapad');
    expect(appGradle).toContain('com.taptap.sdk:tap-login:');
    expect(appGradle).toContain('com.taptap.sdk:tap-compliance:');

    const proguard = fs.readFileSync(path.join(root, 'android/app/proguard-rules.pro'), 'utf-8');
    expect(proguard).not.toContain('openadsdk');
    expect(proguard).not.toContain('tapad.group');
    expect(proguard).not.toContain('com.qq.e');

    const pkg = 'android/app/src/main/java/com/xianxia/sectgame';
    expect(fs.existsSync(path.join(root, pkg, 'DirichletAd.java'))).toBe(false);
    expect(fs.existsSync(path.join(root, pkg, 'MockAdActivity.java'))).toBe(false);

    const mainActivity = fs.readFileSync(path.join(root, pkg, 'MainActivity.java'), 'utf-8');
    expect(mainActivity).not.toContain('DirichletAd');
    expect(mainActivity).toContain('TapLoginPlugin.class');

    const sectApp = fs.readFileSync(path.join(root, pkg, 'SectApp.java'), 'utf-8');
    expect(sectApp).not.toContain('Dirichlet');
    expect(sectApp).not.toContain('REWARDED_VIDEO_SPACE_ID');
    expect(sectApp).not.toContain('MEDIA_KEY');

    const systemMenu = fs.readFileSync(path.join(root, 'src/components/SystemMenu.tsx'), 'utf-8');
    expect(systemMenu).not.toContain('广告');
    expect(systemMenu).not.toContain('grantAdReward');
  });
});
