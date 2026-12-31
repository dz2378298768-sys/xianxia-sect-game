import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LEVY_RESOURCES, TRIBUTE_TO_MATERIAL_ID } from './tribute';
import { RESOURCE_IDS } from '@/types/resource';

/**
 * 阶段 5 守卫：政务物资口径（TributeResourceId）与材料 ResourceId 分账。
 *
 * 阶段 3d 曾想把 treaty/politics.resourceId 直接改成材料 ResourceId，实测两者不是同一命名空间：
 * 政务账用 herbs / spiritStones / food / materials…，材料账用 herb / iron / paper + 特殊材料。
 * 本阶段给政务账一个自己的联合类型 + 显式映射表，禁止两边再混用字符串。
 */
describe('5d 政务物资口径 TributeResourceId', () => {
  const politicsSource = readFileSync(join(process.cwd(), 'src/types/politics.ts'), 'utf8');

  it('types/politics.ts 里征集条款与临时授权的物资字段都是 TributeResourceId，不再用裸 string', () => {
    expect(politicsSource).toContain('export type TributeResourceId =');
    expect(politicsSource).toContain('items: Array<{ resourceId: TributeResourceId;');
    expect(politicsSource).toContain('resourceIds: TributeResourceId[];');
    expect(politicsSource).not.toMatch(/resourceId: string\b/);
    expect(politicsSource).not.toMatch(/resourceIds: string\[\]/);
  });

  it('公库可征三品都是政务物资口径的合法取值', () => {
    for (const option of LEVY_RESOURCES) {
      expect(TRIBUTE_TO_MATERIAL_ID[option.resourceId], `${option.resourceId} 应有材料映射登记`).toBeDefined();
    }
  });

  it('映射表值全部是合法材料 ResourceId，且 herbs→herb 的拼写差异是显式的', () => {
    for (const value of Object.values(TRIBUTE_TO_MATERIAL_ID)) {
      expect(RESOURCE_IDS).toContain(value);
    }
    expect(TRIBUTE_TO_MATERIAL_ID.herbs).toBe('herb');
    expect(TRIBUTE_TO_MATERIAL_ID.herbs).not.toBe('herbs');
    expect(TRIBUTE_TO_MATERIAL_ID.iron).toBe('iron');
    expect(TRIBUTE_TO_MATERIAL_ID.paper).toBe('paper');
    // 政务账的灵石/口粮/建材不是材料，不得出现在映射表里
    expect(TRIBUTE_TO_MATERIAL_ID.spiritStones).toBeUndefined();
    expect(TRIBUTE_TO_MATERIAL_ID.food).toBeUndefined();
    expect(TRIBUTE_TO_MATERIAL_ID.materials).toBeUndefined();
  });
});
