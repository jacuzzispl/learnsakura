import type { JlptLevel, KanjiTheme } from '../db/seedData.ts';
import type { SkillRecord } from './fsrsEngine.ts';
import { getKanjiMasteryStatus, type KanjiItem } from '../types/kanji.ts';

/**
 * Unlock threshold for child themes in the Progress Tree.
 * A theme becomes available once every parent theme reaches at least 50% mastery.
 */
export const THEME_UNLOCK_THRESHOLD = 0.5;

export type TreeLabelSide = 'left' | 'right' | 'top';

export interface TreeNodeConfig {
  id: string;
  theme: KanjiTheme;
  label: string;
  sampleKanji: string;
  parents: string[];
  /** Optional slice partitioning for large themes across multiple tree branches */
  partIndex?: number;
  partTotal?: number;
  /** Preferred side for node title + count */
  labelSide: TreeLabelSide;
  /** SVG coordinates inside level's viewBox (bottom-up botanical growth) */
  x: number;
  y: number;
}

export interface TreeNodeComputed extends TreeNodeConfig {
  masteredCount: number;
  totalCount: number;
  kanjiIds: number[];
  progress: number; // 0..1
  unlocked: boolean;
  complete: boolean;
}

export const LEVEL_VIEWBOX_DIMENSIONS: Record<
  JlptLevel,
  { width: number; height: number; nodeRadius: number }
> = {
  N5: { width: 840, height: 525, nodeRadius: 34 },
  N4: { width: 840, height: 590, nodeRadius: 30 },
  N3: { width: 880, height: 655, nodeRadius: 27 },
  N2: { width: 980, height: 720, nodeRadius: 24 },
  N1: { width: 1060, height: 800, nodeRadius: 22 },
};

export const LEVEL_VIEWBOX_HEIGHT: Record<JlptLevel, number> = {
  N5: LEVEL_VIEWBOX_DIMENSIONS.N5.height,
  N4: LEVEL_VIEWBOX_DIMENSIONS.N4.height,
  N3: LEVEL_VIEWBOX_DIMENSIONS.N3.height,
  N2: LEVEL_VIEWBOX_DIMENSIONS.N2.height,
  N1: LEVEL_VIEWBOX_DIMENSIONS.N1.height,
};

/**
 * Progressive bottom-up botanical tree architectures across N5 → N1:
 * N5 (7 nodes, sapling) -> N4 (10 nodes) -> N3 (14 nodes) -> N2 (17 nodes) -> N1 (22 nodes, full crown).
 */
export const PROGRESS_TREE_LAYOUTS: Record<JlptLevel, TreeNodeConfig[]> = {
  // N5: 7 nodes (sapling: root -> 2 boughs -> 4 arched canopy branches)
  N5: [
    {
      id: 'n5-nature',
      theme: 'Nature & Elements',
      label: 'Nature',
      sampleKanji: '火水',
      parents: [],
      labelSide: 'right',
      x: 420,
      y: 445,
    },
    {
      id: 'n5-numbers',
      theme: 'Numbers & Time',
      label: 'Time',
      sampleKanji: '日月',
      parents: ['n5-nature'],
      labelSide: 'left',
      x: 270,
      y: 315,
    },
    {
      id: 'n5-people',
      theme: 'People & Body',
      label: 'People',
      sampleKanji: '人手',
      parents: ['n5-nature'],
      labelSide: 'right',
      x: 570,
      y: 315,
    },
    {
      id: 'n5-food',
      theme: 'Food & Daily Life',
      label: 'Daily life',
      sampleKanji: '食茶',
      parents: ['n5-numbers'],
      labelSide: 'left',
      x: 170,
      y: 185,
    },
    {
      id: 'n5-places',
      theme: 'Places & Travel',
      label: 'Places',
      sampleKanji: '車学',
      parents: ['n5-numbers'],
      labelSide: 'top',
      x: 335,
      y: 115,
    },
    {
      id: 'n5-actions',
      theme: 'Actions & Movement',
      label: 'Actions',
      sampleKanji: '見行',
      parents: ['n5-people'],
      labelSide: 'top',
      x: 505,
      y: 115,
    },
    {
      id: 'n5-society',
      theme: 'Society & Work',
      label: 'Society',
      sampleKanji: '会社',
      parents: ['n5-people'],
      labelSide: 'right',
      x: 670,
      y: 185,
    },
  ],

  // N4: 10 nodes (4 tiers: 1 -> 2 -> 3 -> 4 canopy)
  N4: [
    {
      id: 'n4-nature',
      theme: 'Nature & Elements',
      label: 'Nature',
      sampleKanji: '風光',
      parents: [],
      labelSide: 'right',
      x: 420,
      y: 505,
    },
    {
      id: 'n4-people-1',
      theme: 'People & Body',
      label: 'People I',
      sampleKanji: '心悪',
      parents: ['n4-nature'],
      partIndex: 0,
      partTotal: 2,
      labelSide: 'left',
      x: 270,
      y: 385,
    },
    {
      id: 'n4-numbers',
      theme: 'Numbers & Time',
      label: 'Time',
      sampleKanji: '春夜',
      parents: ['n4-nature'],
      labelSide: 'right',
      x: 570,
      y: 385,
    },
    {
      id: 'n4-people-2',
      theme: 'People & Body',
      label: 'People II',
      sampleKanji: '思知',
      parents: ['n4-people-1'],
      partIndex: 1,
      partTotal: 2,
      labelSide: 'left',
      x: 165,
      y: 260,
    },
    {
      id: 'n4-actions',
      theme: 'Actions & Movement',
      label: 'Actions',
      sampleKanji: '歩走',
      parents: ['n4-people-1', 'n4-numbers'],
      labelSide: 'right',
      x: 420,
      y: 260,
    },
    {
      id: 'n4-food',
      theme: 'Food & Daily Life',
      label: 'Daily life',
      sampleKanji: '料理',
      parents: ['n4-numbers'],
      labelSide: 'right',
      x: 675,
      y: 260,
    },
    {
      id: 'n4-culture',
      theme: 'Culture & Media',
      label: 'Culture',
      sampleKanji: '映画',
      parents: ['n4-people-2'],
      labelSide: 'top',
      x: 150,
      y: 145,
    },
    {
      id: 'n4-places',
      theme: 'Places & Travel',
      label: 'Places',
      sampleKanji: '駅都',
      parents: ['n4-people-2', 'n4-actions'],
      labelSide: 'top',
      x: 330,
      y: 105,
    },
    {
      id: 'n4-society-1',
      theme: 'Society & Work',
      label: 'Society I',
      sampleKanji: '医働',
      parents: ['n4-actions', 'n4-food'],
      partIndex: 0,
      partTotal: 2,
      labelSide: 'top',
      x: 510,
      y: 105,
    },
    {
      id: 'n4-society-2',
      theme: 'Society & Work',
      label: 'Society II',
      sampleKanji: '仕員',
      parents: ['n4-food'],
      partIndex: 1,
      partTotal: 2,
      labelSide: 'top',
      x: 690,
      y: 145,
    },
  ],

  // N3: 14 nodes (5 tiers: 1 -> 2 -> 4 -> 4 -> 3 crown)
  N3: [
    {
      id: 'n3-nature-1',
      theme: 'Nature & Elements',
      label: 'Nature I',
      sampleKanji: '陽星',
      parents: [],
      partIndex: 0,
      partTotal: 3,
      labelSide: 'right',
      x: 440,
      y: 575,
    },
    {
      id: 'n3-nature-2',
      theme: 'Nature & Elements',
      label: 'Nature II',
      sampleKanji: '葉波',
      parents: ['n3-nature-1'],
      partIndex: 1,
      partTotal: 3,
      labelSide: 'left',
      x: 285,
      y: 455,
    },
    {
      id: 'n3-people-1',
      theme: 'People & Body',
      label: 'People I',
      sampleKanji: '感念',
      parents: ['n3-nature-1'],
      partIndex: 0,
      partTotal: 3,
      labelSide: 'right',
      x: 595,
      y: 455,
    },
    {
      id: 'n3-numbers',
      theme: 'Numbers & Time',
      label: 'Time',
      sampleKanji: '昨期',
      parents: ['n3-nature-2'],
      labelSide: 'left',
      x: 155,
      y: 335,
    },
    {
      id: 'n3-nature-3',
      theme: 'Nature & Elements',
      label: 'Nature III',
      sampleKanji: '雲石',
      parents: ['n3-nature-2'],
      partIndex: 2,
      partTotal: 3,
      labelSide: 'left',
      x: 345,
      y: 335,
    },
    {
      id: 'n3-actions-1',
      theme: 'Actions & Movement',
      label: 'Actions I',
      sampleKanji: '決渡',
      parents: ['n3-people-1'],
      partIndex: 0,
      partTotal: 2,
      labelSide: 'right',
      x: 535,
      y: 335,
    },
    {
      id: 'n3-people-2',
      theme: 'People & Body',
      label: 'People II',
      sampleKanji: '情信',
      parents: ['n3-people-1'],
      partIndex: 1,
      partTotal: 3,
      labelSide: 'right',
      x: 725,
      y: 335,
    },
    {
      id: 'n3-food',
      theme: 'Food & Daily Life',
      label: 'Daily life',
      sampleKanji: '宅眠',
      parents: ['n3-numbers'],
      labelSide: 'left',
      x: 140,
      y: 210,
    },
    {
      id: 'n3-places',
      theme: 'Places & Travel',
      label: 'Places',
      sampleKanji: '旅港',
      parents: ['n3-nature-3'],
      labelSide: 'left',
      x: 325,
      y: 210,
    },
    {
      id: 'n3-actions-2',
      theme: 'Actions & Movement',
      label: 'Actions II',
      sampleKanji: '飛走',
      parents: ['n3-actions-1'],
      partIndex: 1,
      partTotal: 2,
      labelSide: 'right',
      x: 555,
      y: 210,
    },
    {
      id: 'n3-people-3',
      theme: 'People & Body',
      label: 'People III',
      sampleKanji: '笑喜',
      parents: ['n3-people-2'],
      partIndex: 2,
      partTotal: 3,
      labelSide: 'right',
      x: 740,
      y: 210,
    },
    {
      id: 'n3-culture',
      theme: 'Culture & Media',
      label: 'Culture',
      sampleKanji: '記論',
      parents: ['n3-food', 'n3-places'],
      labelSide: 'top',
      x: 225,
      y: 112,
    },
    {
      id: 'n3-society-1',
      theme: 'Society & Work',
      label: 'Society I',
      sampleKanji: '政経',
      parents: ['n3-places', 'n3-actions-2'],
      partIndex: 0,
      partTotal: 2,
      labelSide: 'top',
      x: 440,
      y: 86,
    },
    {
      id: 'n3-society-2',
      theme: 'Society & Work',
      label: 'Society II',
      sampleKanji: '商法',
      parents: ['n3-actions-2', 'n3-people-3'],
      partIndex: 1,
      partTotal: 2,
      labelSide: 'top',
      x: 655,
      y: 112,
    },
  ],

  // N2: 17 nodes — asymmetric twin-bough botanical tree with diverging branches & staggered terminal twigs
  N2: [
    {
      id: 'n2-nature-1',
      theme: 'Nature & Elements',
      label: 'Nature I',
      sampleKanji: '雪海',
      parents: [],
      partIndex: 0,
      partTotal: 4,
      labelSide: 'right',
      x: 480,
      y: 645,
    },
    {
      id: 'n2-nature-2',
      theme: 'Nature & Elements',
      label: 'Nature II',
      sampleKanji: '氷湖',
      parents: ['n2-nature-1'],
      partIndex: 1,
      partTotal: 4,
      labelSide: 'left',
      x: 305,
      y: 520,
    },
    {
      id: 'n2-people-1',
      theme: 'People & Body',
      label: 'People I',
      sampleKanji: '腕脳',
      parents: ['n2-nature-1'],
      partIndex: 0,
      partTotal: 3,
      labelSide: 'right',
      x: 560,
      y: 495,
    },
    {
      id: 'n2-numbers',
      theme: 'Numbers & Time',
      label: 'Time',
      sampleKanji: '旬暦',
      parents: ['n2-nature-2'],
      labelSide: 'left',
      x: 135,
      y: 415,
    },
    {
      id: 'n2-nature-3',
      theme: 'Nature & Elements',
      label: 'Nature III',
      sampleKanji: '枝葉',
      parents: ['n2-nature-2'],
      partIndex: 2,
      partTotal: 4,
      labelSide: 'left',
      x: 295,
      y: 370,
    },
    {
      id: 'n2-food',
      theme: 'Food & Daily Life',
      label: 'Daily life',
      sampleKanji: '焼衣',
      parents: ['n2-people-1'],
      labelSide: 'left',
      x: 475,
      y: 355,
    },
    {
      id: 'n2-actions-1',
      theme: 'Actions & Movement',
      label: 'Actions I',
      sampleKanji: '測移',
      parents: ['n2-people-1'],
      partIndex: 0,
      partTotal: 2,
      labelSide: 'right',
      x: 725,
      y: 390,
    },
    {
      id: 'n2-nature-4',
      theme: 'Nature & Elements',
      label: 'Nature IV',
      sampleKanji: '砂岩',
      parents: ['n2-numbers'],
      partIndex: 3,
      partTotal: 4,
      labelSide: 'top',
      x: 105,
      y: 265,
    },
    {
      id: 'n2-places',
      theme: 'Places & Travel',
      label: 'Places',
      sampleKanji: '域陸',
      parents: ['n2-nature-3'],
      labelSide: 'left',
      x: 235,
      y: 215,
    },
    {
      id: 'n2-culture-1',
      theme: 'Culture & Media',
      label: 'Culture I',
      sampleKanji: '詞刊',
      parents: ['n2-nature-3'],
      partIndex: 0,
      partTotal: 2,
      labelSide: 'right',
      x: 375,
      y: 240,
    },
    {
      id: 'n2-people-2',
      theme: 'People & Body',
      label: 'People II',
      sampleKanji: '胸肩',
      parents: ['n2-food'],
      partIndex: 1,
      partTotal: 3,
      labelSide: 'right',
      x: 530,
      y: 215,
    },
    {
      id: 'n2-actions-2',
      theme: 'Actions & Movement',
      label: 'Actions II',
      sampleKanji: '届換',
      parents: ['n2-actions-1'],
      partIndex: 1,
      partTotal: 2,
      labelSide: 'left',
      x: 700,
      y: 250,
    },
    {
      id: 'n2-society-1',
      theme: 'Society & Work',
      label: 'Society I',
      sampleKanji: '税省',
      parents: ['n2-actions-1'],
      partIndex: 0,
      partTotal: 3,
      labelSide: 'top',
      x: 865,
      y: 285,
    },
    {
      id: 'n2-culture-2',
      theme: 'Culture & Media',
      label: 'Culture II',
      sampleKanji: '筆編',
      parents: ['n2-places'],
      partIndex: 1,
      partTotal: 2,
      labelSide: 'top',
      x: 205,
      y: 102,
    },
    {
      id: 'n2-people-3',
      theme: 'People & Body',
      label: 'People III',
      sampleKanji: '肌骨',
      parents: ['n2-culture-1'],
      partIndex: 2,
      partTotal: 3,
      labelSide: 'top',
      x: 405,
      y: 112,
    },
    {
      id: 'n2-society-2',
      theme: 'Society & Work',
      label: 'Society II',
      sampleKanji: '領職',
      parents: ['n2-people-2'],
      partIndex: 1,
      partTotal: 3,
      labelSide: 'top',
      x: 585,
      y: 82,
    },
    {
      id: 'n2-society-3',
      theme: 'Society & Work',
      label: 'Society III',
      sampleKanji: '貨輸',
      parents: ['n2-actions-2'],
      partIndex: 2,
      partTotal: 3,
      labelSide: 'top',
      x: 775,
      y: 132,
    },
  ],

  // N1: 22 nodes — sprawling ancient crown with staggered primary limbs & radiating leaf twigs
  N1: [
    {
      id: 'n1-nature-1',
      theme: 'Nature & Elements',
      label: 'Nature I',
      sampleKanji: '桜嵐',
      parents: [],
      partIndex: 0,
      partTotal: 5,
      labelSide: 'right',
      x: 520,
      y: 725,
    },
    {
      id: 'n1-nature-2',
      theme: 'Nature & Elements',
      label: 'Nature II',
      sampleKanji: '霧霞',
      parents: ['n1-nature-1'],
      partIndex: 1,
      partTotal: 5,
      labelSide: 'left',
      x: 260,
      y: 595,
    },
    {
      id: 'n1-people-1',
      theme: 'People & Body',
      label: 'People I',
      sampleKanji: '魂瞳',
      parents: ['n1-nature-1'],
      partIndex: 0,
      partTotal: 4,
      labelSide: 'right',
      x: 545,
      y: 575,
    },
    {
      id: 'n1-numbers',
      theme: 'Numbers & Time',
      label: 'Time',
      sampleKanji: '暁悠',
      parents: ['n1-nature-2'],
      labelSide: 'left',
      x: 125,
      y: 480,
    },
    {
      id: 'n1-nature-3',
      theme: 'Nature & Elements',
      label: 'Nature III',
      sampleKanji: '渓岳',
      parents: ['n1-nature-2'],
      partIndex: 2,
      partTotal: 5,
      labelSide: 'left',
      x: 325,
      y: 445,
    },
    {
      id: 'n1-people-2',
      theme: 'People & Body',
      label: 'People II',
      sampleKanji: '眉唇',
      parents: ['n1-people-1'],
      partIndex: 1,
      partTotal: 4,
      labelSide: 'left',
      x: 515,
      y: 430,
    },
    {
      id: 'n1-food',
      theme: 'Food & Daily Life',
      label: 'Daily life',
      sampleKanji: '醸膳',
      parents: ['n1-people-1'],
      labelSide: 'right',
      x: 765,
      y: 470,
    },
    {
      id: 'n1-nature-4',
      theme: 'Nature & Elements',
      label: 'Nature IV',
      sampleKanji: '松杉',
      parents: ['n1-numbers'],
      partIndex: 3,
      partTotal: 5,
      labelSide: 'top',
      x: 105,
      y: 335,
    },
    {
      id: 'n1-places',
      theme: 'Places & Travel',
      label: 'Places',
      sampleKanji: '郷岬',
      parents: ['n1-nature-3'],
      labelSide: 'left',
      x: 245,
      y: 315,
    },
    {
      id: 'n1-nature-5',
      theme: 'Nature & Elements',
      label: 'Nature V',
      sampleKanji: '潮渦',
      parents: ['n1-nature-3'],
      partIndex: 4,
      partTotal: 5,
      labelSide: 'right',
      x: 395,
      y: 310,
    },
    {
      id: 'n1-people-3',
      theme: 'People & Body',
      label: 'People III',
      sampleKanji: '愁慎',
      parents: ['n1-people-2'],
      partIndex: 2,
      partTotal: 4,
      labelSide: 'right',
      x: 565,
      y: 295,
    },
    {
      id: 'n1-actions-1',
      theme: 'Actions & Movement',
      label: 'Actions I',
      sampleKanji: '挑貫',
      parents: ['n1-food'],
      partIndex: 0,
      partTotal: 3,
      labelSide: 'left',
      x: 725,
      y: 330,
    },
    {
      id: 'n1-actions-2',
      theme: 'Actions & Movement',
      label: 'Actions II',
      sampleKanji: '躍跳',
      parents: ['n1-food'],
      partIndex: 1,
      partTotal: 3,
      labelSide: 'top',
      x: 915,
      y: 355,
    },
    {
      id: 'n1-culture-1',
      theme: 'Culture & Media',
      label: 'Culture I',
      sampleKanji: '響雅',
      parents: ['n1-places'],
      partIndex: 0,
      partTotal: 2,
      labelSide: 'left',
      x: 175,
      y: 195,
    },
    {
      id: 'n1-people-4',
      theme: 'People & Body',
      label: 'People IV',
      sampleKanji: '志仁',
      parents: ['n1-nature-5'],
      partIndex: 3,
      partTotal: 4,
      labelSide: 'left',
      x: 340,
      y: 185,
    },
    {
      id: 'n1-society-1',
      theme: 'Society & Work',
      label: 'Society I',
      sampleKanji: '憲議',
      parents: ['n1-people-3'],
      partIndex: 0,
      partTotal: 5,
      labelSide: 'left',
      x: 485,
      y: 175,
    },
    {
      id: 'n1-actions-3',
      theme: 'Actions & Movement',
      label: 'Actions III',
      sampleKanji: '砕裂',
      parents: ['n1-people-3'],
      partIndex: 2,
      partTotal: 3,
      labelSide: 'right',
      x: 655,
      y: 195,
    },
    {
      id: 'n1-culture-2',
      theme: 'Culture & Media',
      label: 'Culture II',
      sampleKanji: '詩韻',
      parents: ['n1-actions-1'],
      partIndex: 1,
      partTotal: 2,
      labelSide: 'top',
      x: 820,
      y: 215,
    },
    {
      id: 'n1-society-5',
      theme: 'Society & Work',
      label: 'Society V',
      sampleKanji: '幣償',
      parents: ['n1-actions-2'],
      partIndex: 4,
      partTotal: 5,
      labelSide: 'top',
      x: 965,
      y: 230,
    },
    {
      id: 'n1-society-2',
      theme: 'Society & Work',
      label: 'Society II',
      sampleKanji: '盟庁',
      parents: ['n1-people-4'],
      partIndex: 1,
      partTotal: 5,
      labelSide: 'top',
      x: 265,
      y: 88,
    },
    {
      id: 'n1-society-3',
      theme: 'Society & Work',
      label: 'Society III',
      sampleKanji: '爵藩',
      parents: ['n1-society-1'],
      partIndex: 2,
      partTotal: 5,
      labelSide: 'top',
      x: 465,
      y: 68,
    },
    {
      id: 'n1-society-4',
      theme: 'Society & Work',
      label: 'Society IV',
      sampleKanji: '裁訴',
      parents: ['n1-actions-3'],
      partIndex: 3,
      partTotal: 5,
      labelSide: 'top',
      x: 645,
      y: 92,
    },
  ],
};

/**
 * Sample N5 progress displayed on the static landing-page tree:
 * demonstrates complete (100%), in-progress (partial), and not started states.
 */
export const SAMPLE_N5_TREE_PROGRESS: Record<
  string,
  { masteredCount: number; totalCount: number }
> = {
  'n5-nature': { masteredCount: 16, totalCount: 16 },
  'n5-numbers': { masteredCount: 5, totalCount: 19 },
  'n5-people': { masteredCount: 0, totalCount: 12 },
  'n5-food': { masteredCount: 0, totalCount: 3 },
  'n5-actions': { masteredCount: 0, totalCount: 9 },
  'n5-places': { masteredCount: 0, totalCount: 14 },
  'n5-society': { masteredCount: 0, totalCount: 12 },
};

export function buildProgressTreeNodes(
  level: JlptLevel,
  kanjiList: KanjiItem[],
  skills: SkillRecord[],
  levelLocked: boolean,
  sampleOverrides?: Record<string, { masteredCount: number; totalCount: number }>
): TreeNodeComputed[] {
  const layout = PROGRESS_TREE_LAYOUTS[level] ?? [];
  const levelKanji = kanjiList
    .filter((k) => k.jlptLevel === level)
    .sort((a, b) => a.curriculumOrder - b.curriculumOrder);

  const prelim = layout.map((node) => {
    const themeKanji = levelKanji.filter((k) => k.theme === node.theme);
    const totalParts = node.partTotal ?? 1;
    const partIdx = node.partIndex ?? 0;

    const nodeKanji =
      totalParts > 1
        ? themeKanji.slice(
            Math.floor((partIdx * themeKanji.length) / totalParts),
            Math.floor(((partIdx + 1) * themeKanji.length) / totalParts)
          )
        : themeKanji;

    const kanjiIds = nodeKanji.map((k) => k.id);
    const dynamicSample =
      nodeKanji.length >= 2
        ? `${nodeKanji[0].character}${nodeKanji[1].character}`
        : nodeKanji.length === 1
          ? nodeKanji[0].character
          : node.sampleKanji;

    if (sampleOverrides && sampleOverrides[node.id]) {
      const { masteredCount, totalCount } = sampleOverrides[node.id];
      const progress = totalCount > 0 ? Math.min(1, masteredCount / totalCount) : 0;
      return {
        ...node,
        sampleKanji: dynamicSample || node.sampleKanji,
        kanjiIds,
        masteredCount,
        totalCount,
        progress,
        complete: totalCount > 0 && masteredCount >= totalCount,
      };
    }

    const masteredCount = nodeKanji.filter(
      (k) => getKanjiMasteryStatus(k.id, skills).learned
    ).length;
    const totalCount = nodeKanji.length;
    const progress = totalCount > 0 ? Math.min(1, masteredCount / totalCount) : 0;

    return {
      ...node,
      sampleKanji: dynamicSample || node.sampleKanji,
      kanjiIds,
      masteredCount,
      totalCount,
      progress,
      complete: totalCount > 0 && masteredCount >= totalCount,
    };
  });

  return prelim.map((node) => ({
    ...node,
    unlocked: !levelLocked,
  }));
}

export function isLevelComplete(
  level: JlptLevel,
  kanjiList: KanjiItem[],
  skills: SkillRecord[]
): boolean {
  const nodes = buildProgressTreeNodes(level, kanjiList, skills, false);
  return nodes.length > 0 && nodes.every((n) => n.complete);
}
