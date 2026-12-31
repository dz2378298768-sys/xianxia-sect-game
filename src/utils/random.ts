export function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function randomFloat(min: number, max: number): number {
  return Math.random() * (max - min) + min;
}

/** 内部随机片段：不导出，业务代码一律走 newId(prefix)（tsc 强制统一出口）。 */
function generateId(): string {
  return Math.random().toString(36).substring(2, 11);
}

/**
 * 运行时实体 ID 唯一出口（阶段 5c）：格式 `<prefix>:<9 位 36 进制随机>`。
 *
 * - 禁止业务代码用 Date.now() / Math.random() 手拼 ID，也不直接调内部 generateId()；
 * - prefix 用语义前缀：disciple / trial / notification / contribution / tournament / history / effect / book / wish / sect / road / facility / decor …；
 * - 静态配置编号（事件 D01、任务 M01 等）不走本函数，规则见 PROJECT.md §4.3。
 */
export function newId(prefix: string): string {
  return `${prefix}:${generateId()}`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function weightedRandom<T>(items: { value: T; weight: number }[]): T {
  const totalWeight = items.reduce((sum, item) => sum + item.weight, 0);
  let random = Math.random() * totalWeight;
  
  for (const item of items) {
    random -= item.weight;
    if (random <= 0) return item.value;
  }
  
  return items[items.length - 1].value;
}

const surnames = [
  '李', '王', '张', '刘', '陈', '杨', '赵', '黄', '周', '吴',
  '徐', '孙', '胡', '朱', '高', '林', '何', '郭', '马', '罗',
  '梁', '宋', '郑', '谢', '韩', '唐', '冯', '于', '董', '萧',
  '程', '曹', '袁', '邓', '许', '傅', '沈', '曾', '彭', '吕',
];

const givenNames = [
  '青云', '子墨', '风眠', '雪落', '星辰', '月影', '凌天', '傲雪',
  '惊鸿', '游龙', '飞凤', '逐鹿', '望月', '听风', '观雨', '踏雪',
  '凌霄', '紫烟', '玉衡', '瑶光', '璇玑', '天枢', '玄武', '白虎',
  '朱雀', '青龙', '清玄', '道一', '无尘', '忘机', '浩然', '长歌',
  '思远', '知微', '守拙', '怀瑾', '握瑜', '云帆', '沧海', '巫山',
];

function randomDiscipleName(): string {
  return surnames[randomInt(0, surnames.length - 1)] + givenNames[randomInt(0, givenNames.length - 1)];
}

/**
 * 随机取名。传入 usedNames（现存所有同名人）时保证不撞名：
 * 先随机重抽（最多 100 次），再按固定顺序找第一个未占用的组合，极端情况加序号后缀。
 * 不传 usedNames 时与旧行为完全一致（随机流不变）。
 */
export function generateDiscipleName(usedNames?: Iterable<string>): string {
  if (!usedNames) return randomDiscipleName();
  const used = usedNames instanceof Set ? (usedNames as ReadonlySet<string>) : new Set(usedNames);
  for (let attempt = 0; attempt < 100; attempt++) {
    const name = randomDiscipleName();
    if (!used.has(name)) return name;
  }
  for (const surname of surnames) {
    for (const given of givenNames) {
      const name = surname + given;
      if (!used.has(name)) return name;
    }
  }
  const base = randomDiscipleName();
  let name = base;
  let suffix = 2;
  while (used.has(name)) name = `${base}·${suffix++}`;
  return name;
}

/** 血脉子嗣取名：随机继承父母之一的姓氏，再配一个新名；按 usedNames 去重 */
export function generateChildName(parentNames: string[], usedNames?: Iterable<string>): string {
  const valid = parentNames.filter(n => typeof n === 'string' && n.length > 0);
  const roll = () => {
    const surname = valid.length > 0
      ? valid[randomInt(0, valid.length - 1)][0]
      : surnames[randomInt(0, surnames.length - 1)];
    return surname + givenNames[randomInt(0, givenNames.length - 1)];
  };
  if (!usedNames) return roll();
  const used = usedNames instanceof Set ? (usedNames as ReadonlySet<string>) : new Set(usedNames);
  for (let attempt = 0; attempt < 100; attempt++) {
    const name = roll();
    if (!used.has(name)) return name;
  }
  const preferredSurname = valid.length > 0 ? valid[0][0] : surnames[0];
  for (const given of givenNames) {
    const name = preferredSurname + given;
    if (!used.has(name)) return name;
  }
  for (const surname of surnames) {
    for (const given of givenNames) {
      const name = surname + given;
      if (!used.has(name)) return name;
    }
  }
  const base = roll();
  let name = base;
  let suffix = 2;
  while (used.has(name)) name = `${base}·${suffix++}`;
  return name;
}
