import type { CpuDifficulty, GameConfig, Seat, WallScript, YakuId } from '../engine/types';

/** 想定操作（テストで必ずクリアできることを保証する） */
export type ScriptedMove =
  | { readonly type: 'discard'; readonly tile: string; readonly riichi?: boolean }
  | { readonly type: 'tsumo' | 'ron' | 'pass' | 'pon' }
  | { readonly type: 'chi'; readonly with: string };

export interface ClearCondition {
  /** 指定すると、その和了り方に限る */
  readonly winBy?: 'tsumo' | 'ron';
  /** すべて含む必要がある役 */
  readonly yaku?: readonly YakuId[];
  /** true: 鳴いたら失敗 / 省略: 問わない */
  readonly mustStayClosed?: boolean;
  /** この牌をポンしていること */
  readonly mustPon?: string;
  /** フリテンのテンパイになったら失敗 */
  readonly mustAvoidFuriten?: boolean;
}

export interface GuideStep {
  /**
   * いつ表示するか。
   * turn: 自分の n 回目の打牌番（0始まり） / それ以外: その行動を選べるとき
   */
  readonly at: { readonly turn: number } | 'pon' | 'chi' | 'ron' | 'tsumo';
  readonly text: string;
  /** 勧める打牌。手牌に無ければこのステップは表示しない */
  readonly discard?: string;
  /** 注目してほしい牌 */
  readonly highlight?: string;
}

export interface Scenario {
  readonly id: string;
  readonly title: string;
  readonly goal: string;
  readonly config: GameConfig;
  readonly steps: readonly GuideStep[];
  /** 該当ステップがないとき（想定と違う打ち方をしたときなど）の案内 */
  readonly fallback: string;
  readonly clear: ClearCondition;
  readonly clearMessage: string;
  readonly failMessage: string;
  readonly solution: readonly ScriptedMove[];
}

export interface Lesson {
  readonly title: string;
  readonly body: string;
  /** 例として見せる牌の組 */
  readonly tiles?: readonly string[];
}

export interface Stage {
  readonly id: number;
  readonly title: string;
  readonly summary: string;
  readonly lessons: readonly Lesson[];
  readonly scenarios: readonly Scenario[];
}

export const FREE_PLAY_STAGE_ID = 6;

interface ConfigSpec {
  readonly hand: string;
  readonly draws: string;
  readonly cpuHands?: readonly [string, string, string];
  readonly discards?: Partial<Record<Seat, string>>;
  readonly doraIndicator?: string;
  readonly cpuDifficulty?: CpuDifficulty;
}

/**
 * 人間は席0の親。draws は 自分→下家→対面→上家 の順に引かれる（鳴きが入ると順番がずれる点に注意）。
 * CPUの打牌を固定したいときは discards に、手牌かツモにある牌を書く。
 */
function makeConfig(spec: ConfigSpec): GameConfig {
  const script: WallScript = {
    hands: [spec.hand, ...(spec.cpuHands ?? ['', '', ''])] as WallScript['hands'],
    draws: spec.draws,
    doraIndicator: spec.doraIndicator ?? '9m',
    seed: 7,
  };
  return {
    seed: 7,
    humanSeat: 0,
    cpuDifficulty: spec.cpuDifficulty ?? 'tutorial_passive',
    length: 'single',
    script,
    scriptedDiscards: spec.discards,
  };
}

const STAGE_1: Stage = {
  id: 1,
  title: '面子とアタマを作ろう',
  summary: '3枚組を4つ、同じ牌2枚を1つ。上がりの形を覚えます。',
  lessons: [
    {
      title: '3枚組（面子・メンツ）',
      body: '同じ種類の連番3枚（順子・シュンツ）か、同じ牌3枚（刻子・コーツ）を1組と数えます。字の牌は連番にできません。',
      tiles: ['234m', '777p'],
    },
    { title: '2枚組（アタマ）', body: '同じ牌2枚をアタマ（雀頭・ジャントウ）と呼びます。1つだけ必要です。', tiles: ['88s'] },
    {
      title: '上がりの形',
      body: '3枚組を4つとアタマを1つ、合計14枚そろえば完成です。1枚引いて1枚捨てるのを繰り返して作ります。',
      tiles: ['123m', '456p', '789s', '678m', '55s'],
    },
  ],
  scenarios: [
    {
      id: '1-1',
      title: 'あと1枚で完成！',
      goal: '不要な牌を捨てて、最後の1枚を自分で引こう',
      config: makeConfig({ hand: '123m456p789s78m55s', draws: '1z234z9m234z' }),
      steps: [
        {
          at: { turn: 0 },
          text: '3枚組が3つ（123萬・456筒・789索）とアタマ（55索）があります。残りは7萬8萬。6萬か9萬が来れば完成です。使わない「東」をタップで選び、もう一度タップして捨てましょう。',
          discard: '1z',
          highlight: '1z',
        },
        { at: 'tsumo', text: '9萬を引いて3枚組が4つとアタマがそろいました！「ツモ」を押しましょう。自分で引いて上がることをツモといいます。' },
      ],
      fallback: '3枚組を4つとアタマを1つそろえましょう。6萬か9萬が来れば完成です。',
      clear: { winBy: 'tsumo' },
      clearMessage: '3枚組4つ＋アタマ1つ。これが上がりの形です。',
      failMessage: '完成形を作る前に局が終わりました。使わない牌から捨てて、7萬8萬を残してみましょう。',
      solution: [{ type: 'discard', tile: '1z' }, { type: 'tsumo' }],
    },
    {
      id: '1-2',
      title: '形を育てて完成させよう',
      goal: '孤立した牌から捨てて、上がりの形を作ろう',
      config: makeConfig({ hand: '234m567p34s67s88p1z', draws: '9m234z5s234z8s234z' }),
      steps: [
        {
          at: { turn: 0 },
          text: '9萬を引きました。近くに仲間がいない牌（9萬・東）は3枚組になりにくいので、先に捨てます。まず9萬を捨てましょう。',
          discard: '9m',
          highlight: '9m',
        },
        {
          at: { turn: 1 },
          text: '5索が来て345索ができました。残る不要な牌は「東」です。捨てると「あと1枚で完成」の状態（テンパイ）になります。',
          discard: '1z',
          highlight: '1z',
        },
        { at: 'tsumo', text: '678索ができて完成です！「ツモ」を押しましょう。' },
      ],
      fallback: '連番やペアになっていない牌から捨てて、3枚組を増やしましょう。',
      clear: { winBy: 'tsumo' },
      clearMessage: '孤立した牌から捨てて形を育てる。これが基本の進め方です。',
      failMessage: '完成まで届きませんでした。9萬、東の順に捨てて、連番の種（34索・67索）を残してみましょう。',
      solution: [{ type: 'discard', tile: '9m' }, { type: 'discard', tile: '1z' }, { type: 'tsumo' }],
    },
  ],
};

const STAGE_2: Stage = {
  id: 2,
  title: '3つの役を覚えよう',
  summary: 'リーチ・タンヤオ・役牌。まずはこの3つで十分戦えます。',
  lessons: [
    { title: '上がりには「役」が必要', body: '形がそろっても、役（やく）が1つもないと上がれません。役は上がるための条件です。' },
    { title: 'リーチ', body: '一度も鳴かずにあと1枚の状態（テンパイ）になったら宣言できます。1000点を預け、以後は手を変えられません。' },
    { title: 'タンヤオ', body: '2〜8の数牌だけで作る役です。1・9と字の牌を使いません。', tiles: ['234m', '567p', '66s'] },
    { title: '役牌（ヤクハイ）', body: '白・發・中、または自分の風・場の風を3枚そろえる役です。', tiles: ['555z', '666z', '777z'] },
  ],
  scenarios: [
    {
      id: '2-1',
      title: 'リーチで上がろう',
      goal: 'リーチを宣言して上がろう',
      config: makeConfig({
        hand: '123m456m789p34s99s',
        draws: '1z234z8p234z',
        cpuHands: ['', '5s147m258p369s123z', ''],
        discards: { 1: '2z2z', 2: '3z5s', 3: '4z4z' },
      }),
      steps: [
        {
          at: { turn: 0 },
          text: '「東」を捨てれば2索か5索であと1枚。でもこの手にはまだ役がありません。「リーチ」を押してから「東」を2回タップして宣言しましょう。',
          discard: '1z',
          highlight: '1z',
        },
        { at: 'ron', text: '待っていた5索が捨てられました。「ロン」で上がりましょう。相手の捨て牌で上がることをロンといいます。' },
      ],
      fallback: 'この手はリーチをかけないと役がありません。2索・5索を待ちながら、リーチできるときに宣言しましょう。',
      clear: { yaku: ['riichi'] },
      clearMessage: '役がない手でも、鳴いていなければリーチで役がつきます。',
      failMessage: 'リーチでの上がりになりませんでした。「リーチ」ボタンを押してから「東」を捨ててみましょう。',
      solution: [{ type: 'discard', tile: '1z', riichi: true }, { type: 'ron' }],
    },
    {
      id: '2-2',
      title: 'タンヤオで上がろう',
      goal: '1・9・字牌を手放して、2〜8だけで上がろう',
      config: makeConfig({
        hand: '234m567p345s66s79m',
        draws: '6m234z1z234z',
        cpuHands: ['', '8m147p258p369s123z', ''],
        discards: { 1: '2z2z', 2: '3z8m', 3: '4z4z' },
      }),
      steps: [
        {
          at: { turn: 0 },
          text: '6萬が来ました。9萬を捨てると全部が2〜8の牌になり「タンヤオ」がつきます。しかも5萬・8萬の2種類を待てます。',
          discard: '9m',
          highlight: '9m',
        },
        {
          at: { turn: 1 },
          text: '「東」は字の牌なのでタンヤオには使えません。そのまま捨てましょう。役があるのでリーチをしなくてもロンできます。',
          discard: '1z',
          highlight: '1z',
        },
        { at: 'ron', text: '8萬が出ました！2〜8だけの形なのでタンヤオです。「ロン」で上がりましょう。' },
      ],
      fallback: '1・9と字の牌を捨てて、2〜8の数牌だけでそろえましょう。',
      clear: { yaku: ['tanyao'] },
      clearMessage: '2〜8だけならタンヤオ。鳴いても使える便利な役です。',
      failMessage: 'タンヤオになりませんでした。まず9萬を捨てて、2〜8の牌だけにしてみましょう。',
      solution: [{ type: 'discard', tile: '9m' }, { type: 'discard', tile: '1z' }, { type: 'ron' }],
    },
    {
      id: '2-3',
      title: '役牌で上がろう',
      goal: '「白」を3枚そろえて上がろう',
      config: makeConfig({
        hand: '55z123m456s78p99s1z',
        draws: '5z234z8m234z',
        cpuHands: ['', '9p147m258m369s123z', ''],
        discards: { 1: '2z2z', 2: '3z9p', 3: '4z4z' },
      }),
      steps: [
        {
          at: { turn: 0 },
          text: '「白」が3枚そろいました。これだけで役牌という役になります。使わない「東」を捨てれば、6筒か9筒で上がりです。',
          discard: '1z',
          highlight: '5z',
        },
        { at: { turn: 1 }, text: '8萬は使わない牌です。そのまま捨てて、6筒・9筒を待ちましょう。', discard: '8m', highlight: '8m' },
        { at: 'ron', text: '9筒が出ました！白3枚の役があるので「ロン」できます。' },
      ],
      fallback: '「白」3枚は残したまま、6筒・9筒を待ちましょう。',
      clear: { yaku: ['yakuhai_haku'] },
      clearMessage: '白・發・中は3枚そろえるだけで役になります。',
      failMessage: '役牌の上がりになりませんでした。「白」を3枚残して「東」から捨ててみましょう。',
      solution: [{ type: 'discard', tile: '1z' }, { type: 'discard', tile: '8m' }, { type: 'ron' }],
    },
  ],
};

const STAGE_3: Stage = {
  id: 3,
  title: '鳴きの罠と役牌ポン',
  summary: '鳴くと早くなる。でも役が消えることも。見分け方を学びます。',
  lessons: [
    {
      title: '鳴き（ポン・チー）とは',
      body: '他の人の捨て牌をもらって3枚組を作ることです。ポンは同じ牌3枚で誰からでも、チーは連番で左の人（上家）からだけできます。',
      tiles: ['555z', '345s'],
    },
    { title: '鳴きの罠', body: '一度でも鳴くとリーチができなくなります。ほかに役がないと、形がそろっても上がれません。' },
    { title: '鳴いてよい目安', body: '白・發・中のように3枚で役になる牌のポン、または2〜8だけでそろう手なら、鳴いても役が残ります。' },
  ],
  scenarios: [
    {
      id: '3-1',
      title: '罠の鳴きを見送ろう',
      goal: 'チーを見送り、鳴かずに上がろう',
      config: makeConfig({
        hand: '123m789p34s67m99s1z',
        draws: '2z534z5m634z',
        cpuHands: ['', '2s147m258p1469s23z', '5s147m258p369s123z'],
        discards: { 1: '5z6z', 2: '3z2s', 3: '5s4z' },
      }),
      steps: [
        { at: { turn: 0 }, text: 'まずは使わない「南」を捨てましょう。', discard: '2z', highlight: '2z' },
        {
          at: 'chi',
          text: '5索をチーすれば345索ができます。でも鳴くとリーチができず、1・9を使ったこの手には役が残りません。ここは「パス」が正解です。',
          highlight: '34s',
        },
        {
          at: { turn: 1 },
          text: '5萬を引いて、鳴かずにあと1枚の形になりました。「リーチ」を押して「東」を捨てましょう。',
          discard: '1z',
          highlight: '1z',
        },
        { at: 'ron', text: '待っていた牌です。「ロン」で上がりましょう。' },
        { at: 'tsumo', text: '待っていた牌を引きました。「ツモ」で上がりましょう。' },
      ],
      fallback: '鳴かずに進め、あと1枚になったらリーチをかけましょう。',
      clear: { mustStayClosed: true },
      clearMessage: '役が残らない鳴きは見送る。これだけで「上がれない」失敗がぐっと減ります。',
      failMessage: '今回は鳴かずに上がるのが目標です。チーは「パス」して、リーチを目指しましょう。',
      solution: [
        { type: 'discard', tile: '2z' },
        { type: 'pass' },
        { type: 'discard', tile: '1z', riichi: true },
        { type: 'ron' },
      ],
    },
    {
      id: '3-2',
      title: '白をポンしよう',
      goal: '「白」をポンして上がろう',
      config: makeConfig({
        hand: '55z234m678p45s99m1z',
        draws: '2z4z3z3z4z',
        cpuHands: ['6s147m258p369s123z', '5z147m258p369s123z', ''],
        discards: { 1: '4z6s', 2: '5z3z', 3: '4z' },
      }),
      steps: [
        { at: { turn: 0 }, text: '「白」が2枚あります。誰かが白を捨てたらチャンスです。まず「南」を捨てましょう。', discard: '2z', highlight: '5z' },
        { at: 'pon', text: '「白」が出ました！ポンすれば白3枚で役がつくので、鳴いても上がれます。「ポン」を押しましょう。', highlight: '5z' },
        {
          at: { turn: 1 },
          text: '白3枚の役ができました。「東」を捨てれば、3索か6索で上がりです。',
          discard: '1z',
          highlight: '1z',
        },
        { at: 'ron', text: '待っていた牌です。リーチしていなくても白の役があるので「ロン」できます。' },
        { at: 'tsumo', text: '待っていた牌を引きました。白の役があるので「ツモ」で上がれます。' },
      ],
      fallback: '「白」を3枚そろえて、3索・6索を待ちましょう。',
      clear: { yaku: ['yakuhai_haku'], mustPon: '5z' },
      clearMessage: '役牌のポンは、鳴いても役が残る心強い鳴きです。',
      failMessage: '「白」をポンして上がるのが目標です。白が出たら「ポン」を押しましょう。',
      solution: [{ type: 'discard', tile: '2z' }, { type: 'pon' }, { type: 'discard', tile: '1z' }, { type: 'ron' }],
    },
  ],
};

const STAGE_4: Stage = {
  id: 4,
  title: 'フリテンを避けよう',
  summary: '自分が捨てた牌ではロンできない。大事なルールを体験します。',
  lessons: [
    {
      title: 'フリテンとは',
      body: '自分の待ち牌を、自分で前に捨てていると「フリテン」です。フリテンの間は、相手の捨て牌でロンできません。',
    },
    { title: '1種類でもアウト', body: '待ちが2種類あって片方だけ捨てていても、両方ともロンできなくなります。', tiles: ['56p', '4p', '7p'] },
    { title: 'ツモなら上がれる', body: 'フリテンでも、自分で引いて上がるツモはいつでもできます。見逃したときもフリテンになるので注意しましょう。' },
  ],
  scenarios: [
    {
      id: '4-1',
      title: '広い待ちに見えるけど…',
      goal: 'フリテンにならない待ちを選んでロンしよう',
      config: makeConfig({
        hand: '345m678m234s88s48p',
        draws: '6p234z5p234z',
        cpuHands: ['7p147m259p369s123z', '', ''],
        discards: { 1: '2z7p', 2: '3z3z', 3: '4z4z' },
      }),
      steps: [
        {
          at: { turn: 0 },
          text: '6筒が来ました。4筒を捨てて6筒8筒を残し、間の7筒を待ちましょう。全部2〜8なのでタンヤオがつきます。',
          discard: '4p',
          highlight: '4p',
        },
        {
          at: { turn: 1 },
          text: '5筒が来ました。8筒を捨てると4筒・7筒の2種類待ち。でも4筒はさっき自分で捨てたので「フリテン」になり、7筒でもロンできません。5筒をそのまま捨てましょう。',
          discard: '5p',
          highlight: '5p',
        },
        { at: 'ron', text: '7筒が出ました！フリテンではないので「ロン」できます。' },
      ],
      fallback: '自分の捨て牌にある牌が待ちに入らないようにして、ロンを目指しましょう。',
      clear: { winBy: 'ron', mustAvoidFuriten: true },
      clearMessage: '待ちの数より、自分の捨て牌とぶつからないこと。確認するくせをつけましょう。',
      failMessage: '目標はフリテンを避けてロンで上がることです。4筒を捨てたあとに4筒を含む待ちにすると、ロンできなくなります。',
      solution: [{ type: 'discard', tile: '4p' }, { type: 'discard', tile: '5p' }, { type: 'ron' }],
    },
  ],
};

const STAGE_5: Stage = {
  id: 5,
  title: '総合演習・1局勝負',
  summary: '相手も上がりを目指します。学んだことを使って自力で上がろう。',
  lessons: [
    { title: '進め方の順番', body: '孤立した字牌、1・9の順に捨てて3枚組の種を残します。あと1枚になったら、役があるか確認しましょう。' },
    { title: '役に迷ったら', body: '鳴かずに進めてリーチ。2〜8ばかりならタンヤオ。白・發・中が2枚あればポンも考えます。' },
    { title: '今回の相手', body: '相手もリーチやロンをしてきます。案内は少なめなので、自分で考えて打ってみましょう。' },
  ],
  scenarios: [
    {
      id: '5-1',
      title: '実戦1局',
      goal: 'どんな役でもよいので、自分の力で上がろう',
      config: makeConfig({
        hand: '345m67m46p34s88s9s1z',
        draws: '2z1p9p1m5p3z1s9m5s4z1p1s8m',
        cpuHands: ['159m159p159s2467z', '19m28p37s1234567z', '149m18p269s12367z'],
        doraIndicator: '5z',
        cpuDifficulty: 'easy',
      }),
      steps: [
        { at: { turn: 0 }, text: 'まずは仲間のいない牌を探しましょう。字の牌や端の牌（1・9）が候補です。' },
        { at: { turn: 1 }, text: '連番の種（隣り合う2枚）とペアは残し、孤立した牌を捨てていきましょう。' },
        { at: 'ron', text: '上がれます！「ロン」を押しましょう。' },
        { at: 'tsumo', text: '上がれます！「ツモ」を押しましょう。' },
      ],
      fallback: 'あと1枚になったら「役があるか」「フリテンではないか」を確認しましょう。迷ったら鳴かずにリーチです。',
      clear: {},
      clearMessage: '自分の力で上がれました。次はフリー東風戦に挑戦しましょう！',
      failMessage: '今回は上がれませんでした。負けるのも普通のことです。孤立した字牌と1・9から捨てて、もう一度挑戦しましょう。',
      solution: [
        { type: 'discard', tile: '2z' },
        { type: 'discard', tile: '1z' },
        { type: 'discard', tile: '9s', riichi: true },
        { type: 'tsumo' },
      ],
    },
  ],
};

export const STAGES: readonly Stage[] = [STAGE_1, STAGE_2, STAGE_3, STAGE_4, STAGE_5];
