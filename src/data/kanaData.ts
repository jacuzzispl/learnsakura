export type KanaScript = 'hiragana' | 'katakana';
export type KanaGroup = 'basic' | 'voiced' | 'combo';

export interface KanaEntry {
  kana: string;
  romaji: string;
  row: string;
  colIndex: number; // 0:a/ya, 1:i, 2:u/yu, 3:e, 4:o/yo
  script: KanaScript;
  group: KanaGroup;
}

export interface KanaRowMeta {
  row: string;
  hiraganaLabel: string;
  katakanaLabel: string;
  romaji: string;
  group: KanaGroup;
}

export const BASIC_ROWS = [
  'a',
  'k',
  's',
  't',
  'n',
  'h',
  'm',
  'y',
  'r',
  'w',
] as const;

export const VOICED_ROWS = ['g', 'z', 'd', 'b', 'p'] as const;

export const COMBO_ROWS = [
  'kya',
  'sha',
  'cha',
  'nya',
  'hya',
  'mya',
  'rya',
  'gya',
  'ja',
  'dya',
  'bya',
  'pya',
] as const;

export const MAIN_ROW_META: KanaRowMeta[] = [
  { row: 'a', hiraganaLabel: 'あ', katakanaLabel: 'ア', romaji: 'a', group: 'basic' },
  { row: 'k', hiraganaLabel: 'か', katakanaLabel: 'カ', romaji: 'ka', group: 'basic' },
  { row: 's', hiraganaLabel: 'さ', katakanaLabel: 'サ', romaji: 'sa', group: 'basic' },
  { row: 't', hiraganaLabel: 'た', katakanaLabel: 'タ', romaji: 'ta', group: 'basic' },
  { row: 'n', hiraganaLabel: 'な', katakanaLabel: 'ナ', romaji: 'na', group: 'basic' },
  { row: 'h', hiraganaLabel: 'は', katakanaLabel: 'ハ', romaji: 'ha', group: 'basic' },
  { row: 'm', hiraganaLabel: 'ま', katakanaLabel: 'マ', romaji: 'ma', group: 'basic' },
  { row: 'y', hiraganaLabel: 'や', katakanaLabel: 'ヤ', romaji: 'ya', group: 'basic' },
  { row: 'r', hiraganaLabel: 'ら', katakanaLabel: 'ラ', romaji: 'ra', group: 'basic' },
  { row: 'w', hiraganaLabel: 'わ', katakanaLabel: 'ワ', romaji: 'wa', group: 'basic' },
];

export const DAKUTEN_ROW_META: KanaRowMeta[] = [
  { row: 'g', hiraganaLabel: 'が', katakanaLabel: 'ガ', romaji: 'ga', group: 'voiced' },
  { row: 'z', hiraganaLabel: 'ざ', katakanaLabel: 'ザ', romaji: 'za', group: 'voiced' },
  { row: 'd', hiraganaLabel: 'だ', katakanaLabel: 'ダ', romaji: 'da', group: 'voiced' },
  { row: 'b', hiraganaLabel: 'ば', katakanaLabel: 'バ', romaji: 'ba', group: 'voiced' },
  { row: 'p', hiraganaLabel: 'ぱ', katakanaLabel: 'パ', romaji: 'pa', group: 'voiced' },
];

export const COMBO_ROW_META: KanaRowMeta[] = [
  { row: 'kya', hiraganaLabel: 'きゃ', katakanaLabel: 'キャ', romaji: 'kya', group: 'combo' },
  { row: 'sha', hiraganaLabel: 'しゃ', katakanaLabel: 'シャ', romaji: 'sha', group: 'combo' },
  { row: 'cha', hiraganaLabel: 'ちゃ', katakanaLabel: 'チャ', romaji: 'cha', group: 'combo' },
  { row: 'nya', hiraganaLabel: 'にゃ', katakanaLabel: 'ニャ', romaji: 'nya', group: 'combo' },
  { row: 'hya', hiraganaLabel: 'ひゃ', katakanaLabel: 'ヒャ', romaji: 'hya', group: 'combo' },
  { row: 'mya', hiraganaLabel: 'みゃ', katakanaLabel: 'ミャ', romaji: 'mya', group: 'combo' },
  { row: 'rya', hiraganaLabel: 'りゃ', katakanaLabel: 'リャ', romaji: 'rya', group: 'combo' },
  { row: 'gya', hiraganaLabel: 'ぎゃ', katakanaLabel: 'ギャ', romaji: 'gya', group: 'combo' },
  { row: 'ja', hiraganaLabel: 'じゃ', katakanaLabel: 'ジャ', romaji: 'ja', group: 'combo' },
  { row: 'dya', hiraganaLabel: 'ぢゃ', katakanaLabel: 'ヂャ', romaji: 'dya', group: 'combo' },
  { row: 'bya', hiraganaLabel: 'びゃ', katakanaLabel: 'ビャ', romaji: 'bya', group: 'combo' },
  { row: 'pya', hiraganaLabel: 'ぴゃ', katakanaLabel: 'ピャ', romaji: 'pya', group: 'combo' },
];

const HIRAGANA_BASIC_TUPLES: Array<[string, string, string, number]> = [
  ['あ', 'a', 'a', 0],
  ['い', 'i', 'a', 1],
  ['う', 'u', 'a', 2],
  ['え', 'e', 'a', 3],
  ['お', 'o', 'a', 4],
  ['か', 'ka', 'k', 0],
  ['き', 'ki', 'k', 1],
  ['く', 'ku', 'k', 2],
  ['け', 'ke', 'k', 3],
  ['こ', 'ko', 'k', 4],
  ['さ', 'sa', 's', 0],
  ['し', 'shi', 's', 1],
  ['す', 'su', 's', 2],
  ['せ', 'se', 's', 3],
  ['そ', 'so', 's', 4],
  ['た', 'ta', 't', 0],
  ['ち', 'chi', 't', 1],
  ['つ', 'tsu', 't', 2],
  ['て', 'te', 't', 3],
  ['と', 'to', 't', 4],
  ['な', 'na', 'n', 0],
  ['に', 'ni', 'n', 1],
  ['ぬ', 'nu', 'n', 2],
  ['ね', 'ne', 'n', 3],
  ['の', 'no', 'n', 4],
  ['は', 'ha', 'h', 0],
  ['ひ', 'hi', 'h', 1],
  ['ふ', 'fu', 'h', 2],
  ['へ', 'he', 'h', 3],
  ['ほ', 'ho', 'h', 4],
  ['ま', 'ma', 'm', 0],
  ['み', 'mi', 'm', 1],
  ['む', 'mu', 'm', 2],
  ['め', 'me', 'm', 3],
  ['も', 'mo', 'm', 4],
  ['や', 'ya', 'y', 0],
  ['ゆ', 'yu', 'y', 2],
  ['よ', 'yo', 'y', 4],
  ['ら', 'ra', 'r', 0],
  ['り', 'ri', 'r', 1],
  ['る', 'ru', 'r', 2],
  ['れ', 're', 'r', 3],
  ['ろ', 'ro', 'r', 4],
  ['わ', 'wa', 'w', 0],
  ['を', 'wo', 'w', 4],
  ['ん', 'n', 'w', 2],
];

const HIRAGANA_VOICED_TUPLES: Array<[string, string, string, number]> = [
  ['が', 'ga', 'g', 0],
  ['ぎ', 'gi', 'g', 1],
  ['ぐ', 'gu', 'g', 2],
  ['げ', 'ge', 'g', 3],
  ['ご', 'go', 'g', 4],
  ['ざ', 'za', 'z', 0],
  ['じ', 'ji', 'z', 1],
  ['ず', 'zu', 'z', 2],
  ['ぜ', 'ze', 'z', 3],
  ['ぞ', 'zo', 'z', 4],
  ['だ', 'da', 'd', 0],
  ['ぢ', 'ji', 'd', 1],
  ['づ', 'zu', 'd', 2],
  ['で', 'de', 'd', 3],
  ['ど', 'do', 'd', 4],
  ['ば', 'ba', 'b', 0],
  ['び', 'bi', 'b', 1],
  ['ぶ', 'bu', 'b', 2],
  ['べ', 'be', 'b', 3],
  ['ぼ', 'bo', 'b', 4],
  ['ぱ', 'pa', 'p', 0],
  ['ぴ', 'pi', 'p', 1],
  ['ぷ', 'pu', 'p', 2],
  ['ぺ', 'pe', 'p', 3],
  ['ぽ', 'po', 'p', 4],
];

const HIRAGANA_COMBO_TUPLES: Array<[string, string, string, number]> = [
  ['きゃ', 'kya', 'kya', 0],
  ['きゅ', 'kyu', 'kya', 2],
  ['きょ', 'kyo', 'kya', 4],
  ['しゃ', 'sha', 'sha', 0],
  ['しゅ', 'shu', 'sha', 2],
  ['しょ', 'sho', 'sha', 4],
  ['ちゃ', 'cha', 'cha', 0],
  ['ちゅ', 'chu', 'cha', 2],
  ['ちょ', 'cho', 'cha', 4],
  ['にゃ', 'nya', 'nya', 0],
  ['にゅ', 'nyu', 'nya', 2],
  ['にょ', 'nyo', 'nya', 4],
  ['ひゃ', 'hya', 'hya', 0],
  ['ひゅ', 'hyu', 'hya', 2],
  ['ひょ', 'hyo', 'hya', 4],
  ['みゃ', 'mya', 'mya', 0],
  ['みゅ', 'myu', 'mya', 2],
  ['みょ', 'myo', 'mya', 4],
  ['りゃ', 'rya', 'rya', 0],
  ['りゅ', 'ryu', 'rya', 2],
  ['りょ', 'ryo', 'rya', 4],
  ['ぎゃ', 'gya', 'gya', 0],
  ['ぎゅ', 'gyu', 'gya', 2],
  ['ぎょ', 'gyo', 'gya', 4],
  ['じゃ', 'ja', 'ja', 0],
  ['じゅ', 'ju', 'ja', 2],
  ['じょ', 'jo', 'ja', 4],
  ['ぢゃ', 'dya', 'dya', 0],
  ['ぢゅ', 'dyu', 'dya', 2],
  ['ぢょ', 'dyo', 'dya', 4],
  ['びゃ', 'bya', 'bya', 0],
  ['びゅ', 'byu', 'bya', 2],
  ['びょ', 'byo', 'bya', 4],
  ['ぴゃ', 'pya', 'pya', 0],
  ['ぴゅ', 'pyu', 'pya', 2],
  ['ぴょ', 'pyo', 'pya', 4],
];

const KATAKANA_BASIC_TUPLES: Array<[string, string, string, number]> = [
  ['ア', 'a', 'a', 0],
  ['イ', 'i', 'a', 1],
  ['ウ', 'u', 'a', 2],
  ['エ', 'e', 'a', 3],
  ['オ', 'o', 'a', 4],
  ['カ', 'ka', 'k', 0],
  ['キ', 'ki', 'k', 1],
  ['ク', 'ku', 'k', 2],
  ['ケ', 'ke', 'k', 3],
  ['コ', 'ko', 'k', 4],
  ['サ', 'sa', 's', 0],
  ['シ', 'shi', 's', 1],
  ['ス', 'su', 's', 2],
  ['セ', 'se', 's', 3],
  ['ソ', 'so', 's', 4],
  ['タ', 'ta', 't', 0],
  ['チ', 'chi', 't', 1],
  ['ツ', 'tsu', 't', 2],
  ['テ', 'te', 't', 3],
  ['ト', 'to', 't', 4],
  ['ナ', 'na', 'n', 0],
  ['ニ', 'ni', 'n', 1],
  ['ヌ', 'nu', 'n', 2],
  ['ネ', 'ne', 'n', 3],
  ['ノ', 'no', 'n', 4],
  ['ハ', 'ha', 'h', 0],
  ['ヒ', 'hi', 'h', 1],
  ['フ', 'fu', 'h', 2],
  ['ヘ', 'he', 'h', 3],
  ['ホ', 'ho', 'h', 4],
  ['マ', 'ma', 'm', 0],
  ['ミ', 'mi', 'm', 1],
  ['ム', 'mu', 'm', 2],
  ['メ', 'me', 'm', 3],
  ['モ', 'mo', 'm', 4],
  ['ヤ', 'ya', 'y', 0],
  ['ユ', 'yu', 'y', 2],
  ['ヨ', 'yo', 'y', 4],
  ['ラ', 'ra', 'r', 0],
  ['リ', 'ri', 'r', 1],
  ['ル', 'ru', 'r', 2],
  ['レ', 're', 'r', 3],
  ['ロ', 'ro', 'r', 4],
  ['ワ', 'wa', 'w', 0],
  ['ヲ', 'wo', 'w', 4],
  ['ン', 'n', 'w', 2],
];

const KATAKANA_VOICED_TUPLES: Array<[string, string, string, number]> = [
  ['ガ', 'ga', 'g', 0],
  ['ギ', 'gi', 'g', 1],
  ['グ', 'gu', 'g', 2],
  ['ゲ', 'ge', 'g', 3],
  ['ゴ', 'go', 'g', 4],
  ['ザ', 'za', 'z', 0],
  ['ジ', 'ji', 'z', 1],
  ['ズ', 'zu', 'z', 2],
  ['ゼ', 'ze', 'z', 3],
  ['ゾ', 'zo', 'z', 4],
  ['ダ', 'da', 'd', 0],
  ['ヂ', 'ji', 'd', 1],
  ['ヅ', 'zu', 'd', 2],
  ['デ', 'de', 'd', 3],
  ['ド', 'do', 'd', 4],
  ['バ', 'ba', 'b', 0],
  ['ビ', 'bi', 'b', 1],
  ['ブ', 'bu', 'b', 2],
  ['ベ', 'be', 'b', 3],
  ['ボ', 'bo', 'b', 4],
  ['パ', 'pa', 'p', 0],
  ['ピ', 'pi', 'p', 1],
  ['プ', 'pu', 'p', 2],
  ['ペ', 'pe', 'p', 3],
  ['ポ', 'po', 'p', 4],
];

const KATAKANA_COMBO_TUPLES: Array<[string, string, string, number]> = [
  ['キャ', 'kya', 'kya', 0],
  ['キュ', 'kyu', 'kya', 2],
  ['キョ', 'kyo', 'kya', 4],
  ['シャ', 'sha', 'sha', 0],
  ['シュ', 'shu', 'sha', 2],
  ['ショ', 'sho', 'sha', 4],
  ['チャ', 'cha', 'cha', 0],
  ['チュ', 'chu', 'cha', 2],
  ['チョ', 'cho', 'cha', 4],
  ['ニャ', 'nya', 'nya', 0],
  ['ニュ', 'nyu', 'nya', 2],
  ['ニョ', 'nyo', 'nya', 4],
  ['ヒャ', 'hya', 'hya', 0],
  ['ヒュ', 'hyu', 'hya', 2],
  ['ヒョ', 'hyo', 'hya', 4],
  ['ミャ', 'mya', 'mya', 0],
  ['ミュ', 'myu', 'mya', 2],
  ['ミョ', 'myo', 'mya', 4],
  ['リャ', 'rya', 'rya', 0],
  ['リュ', 'ryu', 'rya', 2],
  ['リョ', 'ryo', 'rya', 4],
  ['ギャ', 'gya', 'gya', 0],
  ['ギュ', 'gyu', 'gya', 2],
  ['ギョ', 'gyo', 'gya', 4],
  ['ジャ', 'ja', 'ja', 0],
  ['ジュ', 'ju', 'ja', 2],
  ['ジョ', 'jo', 'ja', 4],
  ['ヂャ', 'dya', 'dya', 0],
  ['ヂュ', 'dyu', 'dya', 2],
  ['ヂョ', 'dyo', 'dya', 4],
  ['ビャ', 'bya', 'bya', 0],
  ['ビュ', 'byu', 'bya', 2],
  ['ビョ', 'byo', 'bya', 4],
  ['ピャ', 'pya', 'pya', 0],
  ['ピュ', 'pyu', 'pya', 2],
  ['ピョ', 'pyo', 'pya', 4],
];

function mapTuples(
  tuples: Array<[string, string, string, number]>,
  script: KanaScript,
  group: KanaGroup
): KanaEntry[] {
  return tuples.map(([kana, romaji, row, colIndex]) => ({
    kana,
    romaji,
    row,
    colIndex,
    script,
    group,
  }));
}

export const HIRAGANA_ENTRIES: KanaEntry[] = [
  ...mapTuples(HIRAGANA_BASIC_TUPLES, 'hiragana', 'basic'),
  ...mapTuples(HIRAGANA_VOICED_TUPLES, 'hiragana', 'voiced'),
  ...mapTuples(HIRAGANA_COMBO_TUPLES, 'hiragana', 'combo'),
];

export const KATAKANA_ENTRIES: KanaEntry[] = [
  ...mapTuples(KATAKANA_BASIC_TUPLES, 'katakana', 'basic'),
  ...mapTuples(KATAKANA_VOICED_TUPLES, 'katakana', 'voiced'),
  ...mapTuples(KATAKANA_COMBO_TUPLES, 'katakana', 'combo'),
];

export const ALL_KANA_ENTRIES: KanaEntry[] = [
  ...HIRAGANA_ENTRIES,
  ...KATAKANA_ENTRIES,
];

const ROMAJI_ALTERNATES: Record<string, string[]> = {
  し: ['shi', 'si'],
  シ: ['shi', 'si'],
  ち: ['chi', 'ti'],
  チ: ['chi', 'ti'],
  つ: ['tsu', 'tu'],
  ツ: ['tsu', 'tu'],
  ふ: ['fu', 'hu'],
  フ: ['fu', 'hu'],
  じ: ['ji', 'zi'],
  ジ: ['ji', 'zi'],
  ぢ: ['ji', 'di', 'zi'],
  ヂ: ['ji', 'di', 'zi'],
  づ: ['zu', 'du'],
  ヅ: ['zu', 'du'],
  を: ['wo', 'o'],
  ヲ: ['wo', 'o'],
  ん: ['n', 'nn', "n'"],
  ン: ['n', 'nn', "n'"],
  しゃ: ['sha', 'sya'],
  シャ: ['sha', 'sya'],
  しゅ: ['shu', 'syu'],
  シュ: ['shu', 'syu'],
  しょ: ['sho', 'syo'],
  ショ: ['sho', 'syo'],
  ちゃ: ['cha', 'tya', 'cya'],
  チャ: ['cha', 'tya', 'cya'],
  ちゅ: ['chu', 'tyu', 'cyu'],
  チュ: ['chu', 'tyu', 'cyu'],
  ちょ: ['cho', 'tyo', 'cyo'],
  チョ: ['cho', 'tyo', 'cyo'],
  じゃ: ['ja', 'jya', 'zya'],
  ジャ: ['ja', 'jya', 'zya'],
  じゅ: ['ju', 'jyu', 'zyu'],
  ジュ: ['ju', 'jyu', 'zyu'],
  じょ: ['jo', 'jyo', 'zyo'],
  ジョ: ['jo', 'jyo', 'zyo'],
  ぢゃ: ['dya', 'ja', 'jya', 'zya'],
  ヂャ: ['dya', 'ja', 'jya', 'zya'],
  ぢゅ: ['dyu', 'ju', 'jyu', 'zyu'],
  ヂュ: ['dyu', 'ju', 'jyu', 'zyu'],
  ぢょ: ['dyo', 'jo', 'jyo', 'zyo'],
  ヂョ: ['dyo', 'jo', 'jyo', 'zyo'],
};

export function acceptedRomajiForEntry(entry: KanaEntry): string[] {
  return ROMAJI_ALTERNATES[entry.kana] ?? [entry.romaji];
}

export function isKanaAnswerMatch(entry: KanaEntry, rawInput: string): boolean {
  const normalized = rawInput.trim().toLowerCase();
  if (!normalized) return false;
  return acceptedRomajiForEntry(entry).includes(normalized);
}
