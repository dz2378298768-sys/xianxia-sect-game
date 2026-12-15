/** 区域/势力兴趣标签的中文名——数据匹配仍使用稳定 key，UI 与叙事文案只显示中文。 */
export const REGION_TAG_LABEL: Record<string, string> = {
  safe: '安全',
  spirit_vein: '灵脉',
  herb: '灵草',
  beast: '妖兽',
  danger: '险地',
  relic: '遗迹',
  trade: '商贸',
};

export const regionTagText = (tag: string): string => REGION_TAG_LABEL[tag] ?? '未知地缘';

export const regionTagsText = (tags: string[]): string => tags.map(regionTagText).join('、');
