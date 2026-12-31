import type { TaskConfig } from '@/types/task';

/** 任务池 v1：39 个任务（主线 15 / 支线 12 / 月度 6 / 成就 6） */
export const TASKS: TaskConfig[] = [
  // ==================== 主线（15，5 章） ====================
  {
    id: 'M01', type: 'main', chapter: 1,
    title: '开宗立派', description: '广纳门徒，使宗门初具规模。',
    metric: 'discipleCount', target: 5,
    rewards: { spiritStones: 100, reputation: 50 },
  },
  {
    id: 'M02', type: 'main', chapter: 1,
    title: '初建山门', description: '将杂役堂扩建至 2 级，安置更多弟子。',
    metric: 'buildingLevel', target: 2, params: { type: 'servant_hall' },
    prerequisite: ['M01'],
    rewards: { spiritStones: 150 },
  },
  {
    id: 'M03', type: 'main', chapter: 1,
    title: '广收门徒', description: '招收十名弟子，准备晋升。',
    metric: 'discipleCount', target: 10,
    prerequisite: ['M02'],
    rewards: { spiritStones: 200, reputation: 100 },
  },
  {
    id: 'M04', type: 'main', chapter: 1,
    title: '小有名气', description: '将宗门提升至「小有名气」。',
    metric: 'sectLevel', target: 1,
    prerequisite: ['M03'],
    rewards: { spiritStones: 300, unlockPillRecipes: ['foundation_pill'] },
  },
  {
    id: 'M05', type: 'main', chapter: 2,
    title: '丹堂落成', description: '建造丹堂，开启炼丹之路。',
    metric: 'buildingCount', target: 1, params: { type: 'pill_hall' },
    prerequisite: ['M04'],
    rewards: { spiritStones: 300, unlockTalismanRecipes: ['heal_talisman'] },
  },
  {
    id: 'M06', type: 'main', chapter: 2,
    title: '初炼灵丹', description: '累计炼制 3 件丹药。',
    metric: 'pillCraftCount', target: 3,
    prerequisite: ['M05'],
    rewards: { spiritStones: 400, contribution: 100 },
  },
  {
    id: 'M07', type: 'main', chapter: 2,
    title: '传道授业', description: '让一名弟子习得功法或战法。',
    metric: 'booksLearned', target: 1,
    prerequisite: ['M06'],
    rewards: { spiritStones: 500, reputation: 200 },
  },
  {
    id: 'M08', type: 'main', chapter: 2,
    title: '声名鹊起', description: '将宗门提升至「声名鹊起」。',
    metric: 'sectLevel', target: 2,
    prerequisite: ['M07'],
    rewards: { spiritStones: 800, unlockArtifactRecipes: ['flying_sword'] },
  },
  {
    id: 'M09', type: 'main', chapter: 3,
    title: '大比选才', description: '通过一届大比选出进入前三的本门弟子，山门与跨宗大比均可。',
    metric: 'tournamentTop3', target: 1,
    prerequisite: ['M08'],
    rewards: { spiritStones: 600, reputation: 200, unlockPillRecipes: ['golden_pill'] },
  },
  {
    id: 'M10', type: 'main', chapter: 3,
    title: '长老理事', description: '任命三名长老主持宗务。',
    metric: 'elderCount', target: 3,
    prerequisite: ['M09'],
    rewards: { spiritStones: 1000, reputation: 300 },
  },
  {
    id: 'M11', type: 'main', chapter: 3,
    title: '立足一方', description: '与外部势力签订一份有效外交契约（区域 → 缔约）。',
    metric: 'treatyCount', target: 1,
    prerequisite: ['M10'],
    rewards: { spiritStones: 800, reputation: 200, unlockArtifactRecipes: ['spirit_bottle'] },
  },
  {
    id: 'M12', type: 'main', chapter: 4,
    title: '一方霸主', description: '将宗门提升至「一方霸主」。',
    metric: 'sectLevel', target: 3,
    prerequisite: ['M11'],
    rewards: { spiritStones: 1500, reputation: 500 },
  },
  {
    id: 'M13', type: 'main', chapter: 4,
    title: '藏书传学', description: '让弟子累计掌握三项功法或战法。',
    metric: 'booksLearned', target: 3,
    prerequisite: ['M12'],
    rewards: { spiritStones: 2000, reputation: 500 },
  },
  {
    id: 'M14', type: 'main', chapter: 5,
    title: '长老议事', description: '由五名长老共同主持宗务。',
    metric: 'elderCount', target: 5,
    prerequisite: ['M13'],
    rewards: { spiritStones: 2000, reputation: 500 },
  },
  {
    id: 'M15', type: 'main', chapter: 5,
    title: '万古长青', description: '将宗门晋升至万古长青，继续经营道统。',
    metric: 'sectLevel', target: 4,
    prerequisite: ['M14'],
    rewards: { spiritStones: 5000, reputation: 1000, specialMaterials: [{ resourceId: 'seven_treasure_sand', amount: 1 }] },
  },

  // ==================== 支线（12） ====================
  {
    id: 'S01', type: 'side',
    title: '藏经阁开馆', description: '建造藏经阁。',
    metric: 'buildingCount', target: 1, params: { type: 'secret_library' },
    rewards: { spiritStones: 200 },
  },
  {
    id: 'S02', type: 'side',
    title: '炼器堂开炉', description: '建造炼器堂。',
    metric: 'buildingCount', target: 1, params: { type: 'forge_hall' },
    rewards: { spiritStones: 200, unlockArtifactRecipes: ['defensive_shield'] },
  },
  {
    id: 'S03', type: 'side',
    title: '符堂开坛', description: '建造符堂。',
    metric: 'buildingCount', target: 1, params: { type: 'talisman_hall' },
    rewards: { spiritStones: 200, unlockTalismanRecipes: ['heal_talisman'] },
  },
  {
    id: 'S04', type: 'side',
    title: '护山大阵', description: '建造阵堂。',
    metric: 'buildingCount', target: 1, params: { type: 'array_hall' },
    rewards: { spiritStones: 200 },
  },
  {
    id: 'S05', type: 'side',
    title: '灵兽栖息', description: '建造灵兽原。',
    metric: 'buildingCount', target: 1, params: { type: 'spirit_beast_garden' },
    rewards: { spiritStones: 200 },
  },
  {
    id: 'S06', type: 'side',
    title: '试炼常客', description: '累计完成 10 次试炼。',
    metric: 'trialCompleteCount', target: 10,
    rewards: { spiritStones: 300, reputation: 100 },
  },
  {
    id: 'S07', type: 'side',
    title: '山门魁首', description: '获得一次山门大比冠军。',
    metric: 'tournamentChampion', target: 1, params: { scope: 'sect' },
    rewards: { spiritStones: 500, reputation: 200 },
  },
  {
    id: 'S08', type: 'side',
    title: '天下第一', description: '获得一次宗门大比冠军。',
    metric: 'tournamentChampion', target: 1, params: { scope: 'inter-sect' },
    rewards: { spiritStones: 800, reputation: 300 },
  },
  {
    id: 'S09', type: 'side',
    title: '缔结同盟', description: '与外部势力签订一份护持同盟（protection）契约。',
    metric: 'allyCount', target: 1,
    rewards: { spiritStones: 300, reputation: 100 },
  },
  {
    id: 'S10', type: 'side',
    title: '灵兽收藏', description: '收集 5 种灵兽。',
    metric: 'beastKinds', target: 5,
    rewards: { spiritStones: 400, specialMaterials: [{ resourceId: 'wind_feather', amount: 2 }] },
  },
  {
    id: 'S11', type: 'side',
    title: '博览群书', description: '门下弟子累计习得 10 本功法/战技。',
    metric: 'booksLearned', target: 10,
    rewards: { spiritStones: 500, contribution: 200 },
  },
  {
    id: 'S12', type: 'side',
    title: '见多识广', description: '累计处理 10 个随机事件。',
    metric: 'eventResolveCount', target: 10,
    rewards: { spiritStones: 400, reputation: 100 },
  },

  // ==================== 月度（6 选 3） ====================
  {
    id: 'MT1', type: 'monthly',
    title: '勤勉治宗', description: '本月持续推进宗门事务。',
    metric: 'monthlyAdvance', target: 1,
    rewards: { spiritStones: 30 },
  },
  {
    id: 'MT2', type: 'monthly',
    title: '派遣试炼', description: '本月派遣 1 次试炼。',
    metric: 'monthlyTrial', target: 1,
    rewards: { spiritStones: 50 },
  },
  {
    id: 'MT3', type: 'monthly',
    title: '广纳门徒', description: '本月招收 1 名弟子。',
    metric: 'monthlyRecruit', target: 1,
    rewards: { spiritStones: 40, reputation: 20 },
  },
  {
    id: 'MT4', type: 'monthly',
    title: '开炉生产', description: '本月生产 1 件物品。',
    metric: 'monthlyCraft', target: 1,
    rewards: { spiritStones: 50 },
  },
  {
    id: 'MT5', type: 'monthly',
    title: '处置异闻', description: '本月处理 1 个随机事件。',
    metric: 'monthlyEvent', target: 1,
    rewards: { spiritStones: 60 },
  },
  {
    id: 'MT6', type: 'monthly',
    title: '修缮山门', description: '本月升级 1 座建筑。',
    metric: 'monthlyUpgrade', target: 1,
    rewards: { spiritStones: 60, reputation: 20 },
  },

  // ==================== 成就（6） ====================
  {
    id: 'A01', type: 'achievement',
    title: '门下百人', description: '宗门弟子达到 100 人。',
    metric: 'discipleCount', target: 100, hidden: true,
    rewards: { spiritStones: 1000, reputation: 300 },
  },
  {
    id: 'A02', type: 'achievement',
    title: '富甲一方', description: '宗门灵石达到 10000。',
    metric: 'spiritStones', target: 10000, hidden: true,
    rewards: { spiritStones: 1000, reputation: 300 },
  },
  {
    id: 'A03', type: 'achievement',
    title: '桃李满门', description: '拥有 10 位长老。',
    metric: 'elderCount', target: 10, hidden: true,
    rewards: { spiritStones: 800, reputation: 300 },
  },
  {
    id: 'A04', type: 'achievement',
    title: '天下归心', description: '同时维持三份有效外交契约。',
    metric: 'treatyCount', target: 3, hidden: true,
    rewards: { spiritStones: 800, reputation: 300 },
  },
  {
    id: 'A05', type: 'achievement',
    title: '万古长青', description: '将宗门提升至「万古长青」。',
    metric: 'sectLevel', target: 4, hidden: true,
    rewards: { spiritStones: 2000, reputation: 500 },
  },
  {
    id: 'A06', type: 'achievement',
    title: '白日飞升', description: '见证弟子飞升。',
    metric: 'gameWon', target: 1, hidden: true,
    rewards: { spiritStones: 3000, reputation: 500 },
  },
];

export const TASK_MAP: Record<string, TaskConfig> =
  TASKS.reduce((map, t) => { map[t.id] = t; return map; }, {} as Record<string, TaskConfig>);

export const MONTHLY_TASK_POOL = TASKS.filter(t => t.type === 'monthly');
