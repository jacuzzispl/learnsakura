import fs from 'node:fs';
import path from 'node:path';
import { toKatakana, toRomaji } from 'wanakana';
import { SEED_KANJI, SEED_SENTENCES, SEED_WORDS, type KanjiTheme } from '../src/db/seedData.ts';

interface RawJouyouEntry {
  strokes: number;
  grade: number | null;
  freq: number | null;
  jlpt_old: number | null;
  jlpt_new: number | null;
  meanings: string[];
  readings_on: string[];
  readings_kun: string[];
  wk_radicals?: string[];
}

interface JmdictEntry {
  id: string;
  kanji: Array<{ common: boolean; text: string; tags: string[] }>;
  kana: Array<{ common: boolean; text: string; tags: string[]; appliesToKanji: string[] }>;
  sense: Array<{
    partOfSpeech: string[];
    appliesToKanji: string[];
    appliesToKana: string[];
    gloss: Array<{ lang: string; text: string }>;
    examples?: Array<{
      source?: { type?: string; value?: string };
      text?: string;
      sentences?: Array<{ lang: string; text: string }>;
    }>;
  }>;
}

export interface CompiledWord {
  expression: string;
  reading: string;
  meanings: string[];
  chars: string[];
}

export interface CompiledSentence {
  japanese: string;
  readingHtml: string;
  english: string;
  sourceId: string | null;
}

export interface CompiledComponent {
  symbol: string;
  name: string;
  linkChar: string | null;
}

export interface CompiledKanji {
  character: string;
  meanings: string[];
  onyomi: string[];
  kunyomi: string[];
  romaji: string[];
  jlpt: 'N5' | 'N4' | 'N3' | 'N2' | 'N1' | null;
  grade: number | null;
  strokes: number;
  freq: number | null;
  theme: KanjiTheme;
  components: CompiledComponent[];
  mnemonic: string;
  confounders: string[];
  words: CompiledWord[];
  sentences: CompiledSentence[];
  prevChar: string | null;
  nextChar: string | null;
}

const CACHE_DIR = path.resolve(process.cwd(), '.cache/datasets');
const OUT_DIR = path.resolve(process.cwd(), 'data');

const RADICAL_NAMES: Record<string, string> = {
  '一': 'one / horizontal',
  '｜': 'vertical stroke',
  '丶': 'drop / dot',
  'ノ': 'diagonal sweep',
  '乙': 'hook / second',
  '亅': 'vertical hook',
  '二': 'two',
  '亠': 'lid / roof',
  '人': 'person',
  '化': 'person / change',
  '个': 'individual / umbrella',
  '儿': 'legs',
  '入': 'enter',
  'ハ': 'divide / eight',
  '并': 'horns / together',
  '冂': 'wide enclosure',
  '冖': 'crown cover',
  '冫': 'ice',
  '几': 'table / wind',
  '凵': 'open box',
  '刀': 'sword / knife',
  '刈': 'knife',
  '力': 'power',
  '勹': 'wrap',
  '匕': 'spoon',
  '匚': 'box',
  '十': 'ten / cross',
  '卜': 'divination / toe',
  '卩': 'seal',
  '厂': 'cliff',
  '厶': 'private / elbow',
  '又': 'right hand / again',
  '口': 'mouth',
  '囗': 'enclosure',
  '土': 'earth',
  '士': 'scholar / samurai',
  '夂': 'winter / go slowly',
  '夕': 'evening',
  '大': 'big',
  '女': 'woman',
  '子': 'child',
  '宀': 'roof',
  '寸': 'inch / measurement',
  '小': 'small',
  '尚': 'small roof',
  '尤': 'lame',
  '尸': 'flag / body',
  '屮': 'sprout',
  '山': 'mountain',
  '川': 'river',
  '巛': 'river bend',
  '工': 'craft / work',
  '已': 'oneself',
  '巾': 'cloth',
  '干': 'dry / shield',
  '幺': 'thread / tiny',
  '广': 'broad shelter',
  '廴': 'long stride',
  '廾': 'two hands',
  '弋': 'shoot / stake',
  '弓': 'bow',
  'ヨ': 'snout',
  '彑': 'pig head',
  '彡': 'hair / rays',
  '彳': 'step / go',
  '忙': 'heart',
  '心': 'heart / mind',
  '戈': 'halberd / spear',
  '戸': 'door',
  '手': 'hand',
  '扎': 'hand',
  '支': 'branch',
  '攵': 'tap / strike',
  '文': 'writing / literature',
  '斗': 'dipper',
  '斤': 'axe',
  '方': 'direction / square',
  '无': 'nothing',
  '日': 'sun / day',
  '曰': 'say',
  '月': 'moon / month',
  '木': 'tree / wood',
  '欠': 'lack / yawn',
  '止': 'stop',
  '歹': 'bone / bare',
  '殳': 'weapon',
  '母': 'mother',
  '比': 'compare',
  '毛': 'fur / hair',
  '氏': 'clan',
  '气': 'spirit / air',
  '水': 'water',
  '汁': 'water',
  '氺': 'water',
  '火': 'fire',
  '杰': 'fire dots',
  '爪': 'claw',
  '父': 'father',
  '爻': 'cross',
  '爿': 'split wood',
  '片': 'slice',
  '牙': 'fang',
  '牛': 'cow',
  '犬': 'dog',
  '犯': 'animal / dog',
  '王': 'king / jewel',
  '玄': 'dark / profound',
  '玉': 'jade / jewel',
  '瓜': 'melon',
  '瓦': 'tile',
  '甘': 'sweet',
  '生': 'life / birth',
  '用': 'use',
  '田': 'rice field',
  '疋': 'bolt of cloth',
  '疔': 'illness',
  '癶': 'footsteps',
  '白': 'white',
  '皮': 'skin',
  '皿': 'dish / plate',
  '目': 'eye',
  '矛': 'halberd',
  '矢': 'arrow',
  '石': 'stone',
  '示': 'altar / show',
  '礼': 'spirit / altar',
  '禸': 'track',
  '禾': 'grain / rice plant',
  '穴': 'cave / hole',
  '立': 'stand',
  '竹': 'bamboo',
  '米': 'rice',
  '糸': 'thread',
  '缶': 'jar',
  '網': 'net',
  '羊': 'sheep',
  '羽': 'feather',
  '老': 'old',
  '而': 'rake / beard',
  '耒': 'plow',
  '耳': 'ear',
  '聿': 'brush',
  '肉': 'meat / flesh',
  '臣': 'minister / retainer',
  '自': 'self',
  '至': 'arrive',
  '臼': 'mortar',
  '舌': 'tongue',
  '舛': 'oppose',
  '舟': 'boat',
  '艮': 'stopping',
  '色': 'color',
  '艾': 'grass / plant',
  '虍': 'tiger',
  '虫': 'insect',
  '血': 'blood',
  '行': 'go / row',
  '衣': 'clothes',
  '初': 'clothes',
  '西': 'west',
  '見': 'see',
  '角': 'horn / corner',
  '言': 'word / speak',
  '谷': 'valley',
  '豆': 'bean',
  '豕': 'pig',
  '豸': 'badger',
  '貝': 'shell / wealth',
  '赤': 'red',
  '走': 'run',
  '足': 'foot',
  '身': 'body',
  '車': 'vehicle / wheel',
  '辛': 'spicy / bitter',
  '辰': 'morning / dragon',
  '込': 'road / movement',
  '邑': 'town / village',
  '邦': 'town (right)',
  '酉': 'sake jar / west',
  '釆': 'distinguish',
  '里': 'village / mile',
  '金': 'gold / metal',
  '長': 'long',
  '門': 'gate',
  '阝': 'mound / village',
  '阡': 'mound (left)',
  '隶': 'capture',
  '隹': 'short-tailed bird',
  '雨': 'rain',
  '青': 'blue / green',
  '非': 'wrong / non-',
  '面': 'face / surface',
  '革': 'leather',
  '韋': 'tanned leather',
  '音': 'sound',
  '頁': 'page / head',
  '風': 'wind',
  '飛': 'fly',
  '食': 'food / eat',
  '首': 'neck / head',
  '香': 'fragrance',
  '馬': 'horse',
  '骨': 'bone',
  '高': 'tall / high',
  '髟': 'long hair',
  '鬥': 'fight',
  '鬼': 'spirit / ghost',
  '魚': 'fish',
  '鳥': 'bird',
  '鹿': 'deer',
  '麦': 'wheat',
  '麻': 'hemp',
  '黄': 'yellow',
  '黒': 'black',
  '歯': 'tooth',
  '竜': 'dragon',
  '亀': 'turtle',
  '乡': 'braid / rays',
  '⻏': 'town / mound',
  '⻖': 'hill / mound',
  '艹': 'grass',
  '氵': 'water',
  '扌': 'hand',
  '亻': 'person',
  '訁': 'speech',
  '釒': 'metal',
  '飠': 'food',
  '⺅': 'person',
  '⺍': 'three drops',
  '⺌': 'small',
  '⺖': 'heart',
  '⺘': 'hand',
  '⺡': 'water',
  '⺨': 'beast',
  '⺭': 'altar',
  '⺹': 'old',
  '⺾': 'grass',
  '⻌': 'road / walk',
  '⻗': 'rain',
  '𠂉': 'person / roof stroke',
  '𠆢': 'umbrella / roof',
  '𠂊': 'bound / wrap',
  '𢎨': 'bow / wrap',
  '𠔼': 'roof / eight',
  '灬': 'fire dots',
  '犭': 'beast / dog',
  '礻': 'altar',
  '衤': 'clothes',
  '刂': 'knife',
};

const SEED_MAP = new Map(SEED_KANJI.map((k) => [k.character, k]));

function inferTheme(meanings: string[], components: string[], char: string): KanjiTheme {
  const seed = SEED_MAP.get(char);
  if (seed) return seed.theme;

  const text = meanings.join(' ').toLowerCase();
  const compSet = new Set(components);

  if (
    /\b(water|fire|tree|wood|mountain|river|rain|wind|snow|sea|ocean|forest|earth|stone|flower|sun|moon|star|sky|cloud|lightning|gold|metal|rock|sand|valley|spring|wave|ice)\b/.test(
      text
    ) ||
    compSet.has('水') ||
    compSet.has('汁') ||
    compSet.has('木') ||
    compSet.has('火') ||
    compSet.has('山') ||
    compSet.has('雨') ||
    compSet.has('艾') ||
    compSet.has('石')
  ) {
    return 'Nature & Elements';
  }
  if (
    /\b(one|two|three|four|five|six|seven|eight|nine|ten|hundred|thousand|ten thousand|year|month|day|week|hour|minute|second|time|morning|evening|night|noon|spring|summer|autumn|winter|early|late|half|number|count)\b/.test(
      text
    )
  ) {
    return 'Numbers & Time';
  }
  if (
    /\b(person|people|man|woman|child|father|mother|brother|sister|friend|body|hand|foot|eye|ear|mouth|heart|mind|head|face|blood|bone|skin|hair|neck|voice|spirit|soul|life)\b/.test(
      text
    ) ||
    compSet.has('人') ||
    compSet.has('化') ||
    compSet.has('女') ||
    compSet.has('心') ||
    compSet.has('忙') ||
    compSet.has('目') ||
    compSet.has('肉')
  ) {
    return 'People & Body';
  }
  if (
    /\b(eat|drink|food|meal|rice|tea|bread|meat|fish|vegetable|fruit|cook|taste|sweet|salt|alcohol|wine|milk|breakfast|lunch|dinner|house|home|room|sleep|bed|clothes|wear|wash)\b/.test(
      text
    ) ||
    compSet.has('食') ||
    compSet.has('米') ||
    compSet.has('衣') ||
    compSet.has('初')
  ) {
    return 'Food & Daily Life';
  }
  if (
    /\b(go|come|walk|run|move|enter|exit|open|close|see|look|hear|listen|speak|talk|say|read|write|stand|sit|stop|wait|hold|take|put|pull|push|cut|hit|throw|send|make|use|turn|jump|fly|swim|climb)\b/.test(
      text
    ) ||
    compSet.has('手') ||
    compSet.has('扎') ||
    compSet.has('足') ||
    compSet.has('込') ||
    compSet.has('彳') ||
    compSet.has('攵')
  ) {
    return 'Actions & Movement';
  }
  if (
    /\b(road|street|path|station|train|car|vehicle|ship|boat|bridge|port|airport|city|town|village|country|nation|north|south|east|west|left|right|up|down|inside|outside|school|temple|garden|park|map|travel)\b/.test(
      text
    ) ||
    compSet.has('車') ||
    compSet.has('門') ||
    compSet.has('里') ||
    compSet.has('舟')
  ) {
    return 'Places & Travel';
  }
  if (
    /\b(book|letter|word|language|music|song|sound|picture|paint|color|poem|story|art|film|movie|paper|brush|news|culture|tradition|history|festival|celebrate|tea|dance)\b/.test(
      text
    ) ||
    compSet.has('言') ||
    compSet.has('糸') ||
    compSet.has('音') ||
    compSet.has('竹')
  ) {
    return 'Culture & Media';
  }
  return 'Society & Work';
}

function parseKanjiVg(xml: string, targetChars: Set<string>): {
  strokesMap: Map<string, string[]>;
  kvgElementsMap: Map<string, string[]>;
} {
  const strokesMap = new Map<string, string[]>();
  const kvgElementsMap = new Map<string, string[]>();

  // Parse <kanji id="kvg:kanji_XXXXX">...</kanji> blocks
  const blockRe = /<kanji id="kvg:kanji_([0-9a-fA-F]+)">([\s\S]*?)<\/kanji>/g;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(xml)) !== null) {
    const codePoint = parseInt(m[1], 16);
    const ch = String.fromCodePoint(codePoint);
    if (!targetChars.has(ch)) continue;

    const body = m[2];
    const paths: string[] = [];
    const pathRe = /\bd="([^"]+)"/g;
    let pm: RegExpExecArray | null;
    while ((pm = pathRe.exec(body)) !== null) {
      paths.push(pm[1]);
    }
    strokesMap.set(ch, paths);

    const elems: string[] = [];
    const elemRe = /kvg:element="([^"]+)"/g;
    let em: RegExpExecArray | null;
    while ((em = elemRe.exec(body)) !== null) {
      const sym = em[1];
      if (sym !== ch && !elems.includes(sym)) {
        elems.push(sym);
      }
    }
    kvgElementsMap.set(ch, elems);
  }

  return { strokesMap, kvgElementsMap };
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function hasKanji(str: string): boolean {
  return /[\u4e00-\u9faf\u3400-\u4dbf]/.test(str);
}

function buildSentenceRubyHtml(
  japanese: string,
  wordReadingMap: Map<string, string>,
  fallbackReading?: string
): string {
  const parts: string[] = [];
  let i = 0;
  while (i < japanese.length) {
    let matchedExpr = '';
    let matchedReading = '';
    // Match longest kanji-containing expression starting at index i (up to len 6)
    for (let len = Math.min(6, japanese.length - i); len >= 1; len--) {
      const sub = japanese.slice(i, i + len);
      if (!hasKanji(sub)) continue;
      const r = wordReadingMap.get(sub);
      if (r) {
        matchedExpr = sub;
        matchedReading = r;
        break;
      }
    }
    if (matchedExpr && matchedReading) {
      parts.push(`<ruby>${escapeHtml(matchedExpr)}<rt>${escapeHtml(matchedReading)}</rt></ruby>`);
      i += matchedExpr.length;
    } else {
      parts.push(escapeHtml(japanese[i]));
      i += 1;
    }
  }
  const html = parts.join('');
  if (!html.includes('<ruby>') && fallbackReading) {
    return `${escapeHtml(japanese)} <span class="reading-fallback">(${escapeHtml(fallbackReading)})</span>`;
  }
  return html;
}

function buildMnemonic(
  char: string,
  primaryMeaning: string,
  components: CompiledComponent[]
): string {
  if (components.length === 0) {
    return `A foundational single-form character depicting "${primaryMeaning}". Practice its clean balanced strokes directly.`;
  }
  const named = components
    .slice(0, 3)
    .map((c) => `${c.symbol} (${c.name})`)
    .join(' + ');
  if (components.length === 1 && components[0].symbol === char) {
    return `Built around the core form ${named}, representing "${primaryMeaning}".`;
  }
  return `Combines ${named} to anchor the meaning "${primaryMeaning}".`;
}

async function main() {
  console.log('Compiling 2,136 Joyo kanji dataset from .cache/datasets/...');

  const jouyouRaw: Record<string, RawJouyouEntry> = JSON.parse(
    fs.readFileSync(path.join(CACHE_DIR, 'kanji-jouyou.json'), 'utf8')
  );
  const kradJson: { kanji: Record<string, string[]> } = JSON.parse(
    fs.readFileSync(path.join(CACHE_DIR, 'kradfile-3.6.2.json'), 'utf8')
  );
  const kanjivgXml = fs.readFileSync(path.join(CACHE_DIR, 'kanjivg.xml'), 'utf8');
  const jmdictCommon: { words: JmdictEntry[] } = JSON.parse(
    fs.readFileSync(path.join(CACHE_DIR, 'jmdict-eng-common-3.6.2.json'), 'utf8')
  );
  const jmdictExamples: { words: JmdictEntry[] } = JSON.parse(
    fs.readFileSync(path.join(CACHE_DIR, 'jmdict-examples-eng-3.6.2.json'), 'utf8')
  );

  const joyoChars = Object.keys(jouyouRaw);
  const joyoSet = new Set(joyoChars);

  const { strokesMap, kvgElementsMap } = parseKanjiVg(kanjivgXml, joyoSet);

  // Build ordered list: curated SEED_KANJI order first (1..48), then N5->N1, then grade, then freq
  const seedOrder = new Map(SEED_KANJI.map((k, idx) => [k.character, idx + 1]));
  const jlptRank = (lvl: number | null) => (lvl ? 6 - lvl : 99); // N5=1, N4=2, N3=3, N2=4, N1=5

  const sortedChars = [...joyoChars].sort((a, b) => {
    const sa = seedOrder.get(a);
    const sb = seedOrder.get(b);
    if (sa !== undefined && sb !== undefined) return sa - sb;
    if (sa !== undefined) return -1;
    if (sb !== undefined) return 1;

    const ra = jouyouRaw[a];
    const rb = jouyouRaw[b];
    const ja = jlptRank(ra.jlpt_new);
    const jb = jlptRank(rb.jlpt_new);
    if (ja !== jb) return ja - jb;

    const ga = ra.grade ?? 99;
    const gb = rb.grade ?? 99;
    if (ga !== gb) return ga - gb;

    return (ra.freq ?? 9999) - (rb.freq ?? 9999);
  });

  // Pre-index common words per kanji character & build wordReadingMap for sentence furigana
  const wordsByChar = new Map<string, CompiledWord[]>();
  const seenExprByChar = new Map<string, Set<string>>();
  const wordReadingMap = new Map<string, string>();
  const seedExprSet = new Set(SEED_WORDS.map((w) => w.expression));

  // 1) Seed curated words first so studio vocabulary appears cleanly at the top
  for (const sw of SEED_WORDS) {
    if (!wordReadingMap.has(sw.expression)) wordReadingMap.set(sw.expression, sw.reading);
    const chars = Array.from(sw.expression).filter((c) => joyoSet.has(c));
    for (const c of chars) {
      if (!wordsByChar.has(c)) {
        wordsByChar.set(c, []);
        seenExprByChar.set(c, new Set());
      }
      if (!seenExprByChar.get(c)!.has(sw.expression)) {
        seenExprByChar.get(c)!.add(sw.expression);
        wordsByChar.get(c)!.push({
          expression: sw.expression,
          reading: sw.reading,
          meanings: sw.meanings,
          chars,
        });
      }
    }
  }

  // 2) Add JMdict common vocabulary
  for (const entry of jmdictCommon.words) {
    const kObj = entry.kanji.find((k) => k.common) || entry.kanji[0];
    if (!kObj) continue;
    const expr = kObj.text;
    if (!expr || expr.length > 6) continue;
    const kanaObj =
      entry.kana.find(
        (kn) =>
          kn.common &&
          (kn.appliesToKanji.includes('*') || kn.appliesToKanji.includes(expr))
      ) ||
      entry.kana.find(
        (kn) => kn.appliesToKanji.includes('*') || kn.appliesToKanji.includes(expr)
      ) ||
      entry.kana[0];
    if (!kanaObj) continue;

    if (hasKanji(expr) && !wordReadingMap.has(expr)) {
      wordReadingMap.set(expr, kanaObj.text);
    }

    const glosses = entry.sense
      .flatMap((s) => s.gloss.filter((g) => g.lang === 'eng').map((g) => g.text))
      .slice(0, 3);
    if (glosses.length === 0) continue;

    const exprChars = Array.from(expr).filter((c) => joyoSet.has(c));
    if (exprChars.length === 0) continue;

    for (const c of exprChars) {
      if (!wordsByChar.has(c)) {
        wordsByChar.set(c, []);
        seenExprByChar.set(c, new Set());
      }
      const list = wordsByChar.get(c)!;
      if (list.length >= 16) continue;
      if (!seenExprByChar.get(c)!.has(expr)) {
        seenExprByChar.get(c)!.add(expr);
        list.push({
          expression: expr,
          reading: kanaObj.text,
          meanings: glosses,
          chars: exprChars,
        });
      }
    }
  }

  // Add single-kanji primary reading fallback into wordReadingMap for clean sentence furigana
  for (const ch of sortedChars) {
    if (!wordReadingMap.has(ch)) {
      const r = jouyouRaw[ch]?.readings_kun[0]?.replace(/\..*$/, '').replace(/-/g, '') ||
        jouyouRaw[ch]?.readings_on[0];
      if (r) wordReadingMap.set(ch, r);
    }
  }

  // Keep concise top 5 words per kanji (curated first, then shorter + common)
  for (const [ch, list] of wordsByChar.entries()) {
    list.sort((a, b) => {
      const sa = seedExprSet.has(a.expression) ? 0 : 1;
      const sb = seedExprSet.has(b.expression) ? 0 : 1;
      if (sa !== sb) return sa - sb;
      return a.expression.length - b.expression.length;
    });
    wordsByChar.set(ch, list.slice(0, 5));
  }

  // Pre-index Tatoeba/JMdict example sentences per kanji character
  const sentencesByChar = new Map<string, CompiledSentence[]>();
  const seenJpByChar = new Map<string, Set<string>>();

  for (const ss of SEED_SENTENCES) {
    const ch = ss.targetKanjiChar;
    if (!joyoSet.has(ch)) continue;
    if (!sentencesByChar.has(ch)) {
      sentencesByChar.set(ch, []);
      seenJpByChar.set(ch, new Set());
    }
    if (!seenJpByChar.get(ch)!.has(ss.japanese)) {
      seenJpByChar.get(ch)!.add(ss.japanese);
      sentencesByChar.get(ch)!.push({
        japanese: ss.japanese,
        readingHtml: buildSentenceRubyHtml(ss.japanese, wordReadingMap, ss.reading),
        english: ss.english,
        sourceId: null,
      });
    }
  }

  for (const entry of jmdictExamples.words) {
    for (const s of entry.sense) {
      if (!s.examples || s.examples.length === 0) continue;
      for (const ex of s.examples) {
        const jp = ex.sentences?.find((st) => st.lang === 'jpn')?.text;
        const en = ex.sentences?.find((st) => st.lang === 'eng')?.text;
        if (!jp || !en || jp.length > 52) continue;

        const sentenceChars = new Set(Array.from(jp).filter((c) => joyoSet.has(c)));
        for (const ch of sentenceChars) {
          if (!sentencesByChar.has(ch)) {
            sentencesByChar.set(ch, []);
            seenJpByChar.set(ch, new Set());
          }
          const list = sentencesByChar.get(ch)!;
          if (list.length >= 3) continue;
          if (!seenJpByChar.get(ch)!.has(jp)) {
            seenJpByChar.get(ch)!.add(jp);
            list.push({
              japanese: jp,
              readingHtml: buildSentenceRubyHtml(jp, wordReadingMap),
              english: en,
              sourceId: ex.source?.type === 'tatoeba' ? ex.source.value ?? null : null,
            });
          }
        }
      }
    }
  }

  // Inverted index from radical/component -> joyo kanji for confounder matching
  const charsByComponent = new Map<string, string[]>();
  const allComponentsByChar = new Map<string, string[]>();

  for (const ch of sortedChars) {
    const kradComps = kradJson.kanji[ch] ?? [];
    const vgComps = kvgElementsMap.get(ch) ?? [];
    const merged = Array.from(new Set([...vgComps, ...kradComps]));
    allComponentsByChar.set(ch, merged);
    for (const comp of merged) {
      if (!charsByComponent.has(comp)) charsByComponent.set(comp, []);
      charsByComponent.get(comp)!.push(ch);
    }
  }

  const compiledList: CompiledKanji[] = [];
  const strokesOutput: Record<string, string[]> = {};

  for (let i = 0; i < sortedChars.length; i++) {
    const ch = sortedChars[i];
    const raw = jouyouRaw[ch];
    const seed = SEED_MAP.get(ch);
    const vgPaths = strokesMap.get(ch) ?? seed?.strokesSvg ?? [];
    strokesOutput[ch] = vgPaths;

    const jlpt: CompiledKanji['jlpt'] =
      raw.jlpt_new === 5
        ? 'N5'
        : raw.jlpt_new === 4
          ? 'N4'
          : raw.jlpt_new === 3
            ? 'N3'
            : raw.jlpt_new === 2
              ? 'N2'
              : raw.jlpt_new === 1
                ? 'N1'
                : seed?.jlptLevel ?? null;

    const rawMeanings = raw.meanings.length > 0 ? raw.meanings : seed?.meanings ?? ['kanji'];
    const meanings = rawMeanings.map((m) => m.toLowerCase());

    const onyomi = Array.from(
      new Set(
        (raw.readings_on.length > 0 ? raw.readings_on : seed?.onyomi ?? []).map((r) =>
          toKatakana(r.replace(/[.\-]/g, ''))
        )
      )
    );
    const kunyomi = Array.from(
      new Set(raw.readings_kun.length > 0 ? raw.readings_kun : seed?.kunyomi ?? [])
    );

    const romaji = Array.from(
      new Set(
        [...onyomi, ...kunyomi]
          .map((r) => toRomaji(r.replace(/[.\-]/g, '')).toLowerCase())
          .filter(Boolean)
      )
    );

    const rawComps = allComponentsByChar.get(ch) ?? [];
    const components: CompiledComponent[] = rawComps.slice(0, 6).map((sym) => {
      const compMean = SEED_MAP.get(sym)?.meanings[0] || jouyouRaw[sym]?.meanings[0]?.toLowerCase();
      return {
        symbol: sym,
        name: RADICAL_NAMES[sym] || compMean || 'component',
        linkChar: joyoSet.has(sym) && sym !== ch ? sym : null,
      };
    });

    // Compute visually similar confounders
    const confScores = new Map<string, number>();
    if (seed?.confounders) {
      for (const c of seed.confounders) {
        if (joyoSet.has(c) && c !== ch) confScores.set(c, 100);
      }
    }
    for (const comp of rawComps) {
      const peers = charsByComponent.get(comp) ?? [];
      for (const peer of peers) {
        if (peer === ch) continue;
        const strokeDiff = Math.abs((jouyouRaw[peer]?.strokes ?? 0) - raw.strokes);
        if (strokeDiff <= 3) {
          confScores.set(peer, (confScores.get(peer) ?? 0) + (4 - strokeDiff));
        }
      }
    }
    const confounders = Array.from(confScores.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([c]) => c);

    const theme = inferTheme(meanings, rawComps, ch);
    const mnemonic = buildMnemonic(ch, meanings[0] ?? 'kanji', components);

    compiledList.push({
      character: ch,
      meanings,
      onyomi,
      kunyomi,
      romaji,
      jlpt,
      grade: raw.grade,
      strokes: raw.strokes || vgPaths.length,
      freq: raw.freq,
      theme,
      components,
      mnemonic,
      confounders,
      words: wordsByChar.get(ch) ?? [],
      sentences: sentencesByChar.get(ch) ?? [],
      prevChar: i > 0 ? sortedChars[i - 1] : null,
      nextChar: i < sortedChars.length - 1 ? sortedChars[i + 1] : null,
    });
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(OUT_DIR, 'joyo-kanji.json'),
    JSON.stringify(compiledList),
    'utf8'
  );
  fs.writeFileSync(
    path.join(OUT_DIR, 'joyo-strokes.json'),
    JSON.stringify(strokesOutput),
    'utf8'
  );

  const kanjiSizeMb = (fs.statSync(path.join(OUT_DIR, 'joyo-kanji.json')).size / 1024 / 1024).toFixed(2);
  const strokesSizeMb = (fs.statSync(path.join(OUT_DIR, 'joyo-strokes.json')).size / 1024 / 1024).toFixed(2);
  console.log(
    `Compiled ${compiledList.length} Joyo kanji -> data/joyo-kanji.json (${kanjiSizeMb} MB), data/joyo-strokes.json (${strokesSizeMb} MB)`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
