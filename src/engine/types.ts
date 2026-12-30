/**
 * エンジン全体で共有するコア型定義（docs/SPEC.md §3〜§5 が正）。
 * src/engine/ 配下は純粋TypeScriptのみ。UI・ブラウザAPIに依存しないこと。
 */

// ───────────────────────── 牌 ─────────────────────────

/** 牌の種類 0..33（0-8:萬子 / 9-17:筒子 / 18-26:索子 / 27-33:東南西北白發中） */
export type TileType = number;

/** 物理牌。id は 0..135 で、type === Math.floor(id / 4) */
export interface TileInstance {
  readonly id: number;
  readonly type: TileType;
}

export type Suit = 'm' | 'p' | 's' | 'z';

// ───────────────────────── 席・副露・河 ─────────────────────────

/** 席番号。手番は 0→1→2→3→0（自分から見て 1=下家, 2=対面, 3=上家） */
export type Seat = 0 | 1 | 2 | 3;

/** MVPではカンを扱わない（docs/SPEC.md §2.3） */
export type MeldType = 'chi' | 'pon';

export interface Meld {
  readonly type: MeldType;
  /** 鳴いた牌を含む3枚（type昇順） */
  readonly tiles: readonly TileInstance[];
  /** 他家から鳴いた牌 */
  readonly calledTile: TileInstance;
  readonly fromSeat: Seat;
}

export interface DiscardEntry {
  readonly tile: TileInstance;
  /** 他家に鳴かれた牌。河に残し続けるがフリテン判定対象、かつ総牌数カウントからは除外する */
  readonly wasCalled: boolean;
  readonly isRiichiDeclaration: boolean;
  readonly isTsumogiri: boolean;
}

// ───────────────────────── フリテン ─────────────────────────

export type FuritenReason = 'OWN_DISCARD' | 'SAME_TURN_PASS' | 'RIICHI_PASS';

export interface FuritenStatus {
  readonly isFuriten: boolean;
  readonly reasons: readonly FuritenReason[];
  /** 原因となった牌種（重複なし・昇順）。河のハイライトに使う */
  readonly culpritTileTypes: readonly TileType[];
}

// ───────────────────────── プレイヤー ─────────────────────────

export type CpuDifficulty = 'tutorial_passive' | 'easy' | 'normal';

export interface PlayerState {
  readonly seat: Seat;
  readonly score: number;
  /** 副露を除く手牌（type→id昇順）。ツモ牌は含まない */
  readonly hand: readonly TileInstance[];
  /** 直前にツモった牌。打牌すると null。鳴き直後の打牌番でも null */
  readonly drawnTile: TileInstance | null;
  readonly melds: readonly Meld[];
  readonly discards: readonly DiscardEntry[];
  readonly isRiichi: boolean;
  /** 同巡内に見逃した和了牌の種類（自分の次ツモで空に戻る） */
  readonly sameTurnMissedTypes: readonly TileType[];
  /** リーチ後に見逃した和了牌の種類（局終了まで保持） */
  readonly riichiMissedTypes: readonly TileType[];
}

// ───────────────────────── 手牌分析 ─────────────────────────

export interface DiscardAnalysis {
  readonly discard: TileType;
  /** この牌を切った後の向聴数（0 = テンパイ） */
  readonly shanten: number;
  /** 切った後に向聴数を下げる（テンパイなら和了する）牌種（昇順） */
  readonly acceptingTypes: readonly TileType[];
  /** 自分から見えていない残り枚数の合計 */
  readonly acceptingCount: number;
}

export type MentsuKind = 'shuntsu' | 'koutsu';

export interface Mentsu {
  readonly kind: MentsuKind;
  /** 順子は先頭の牌、刻子はその牌 */
  readonly first: TileType;
  /** 副露面子なら true */
  readonly isOpen: boolean;
}

export type HandDecomposition =
  | { readonly form: 'standard'; readonly pair: TileType; readonly mentsu: readonly Mentsu[] }
  | { readonly form: 'chiitoitsu'; readonly pairs: readonly TileType[] };

// ───────────────────────── 役・点数 ─────────────────────────

export type YakuId =
  | 'riichi'
  | 'menzen_tsumo'
  | 'tanyao'
  | 'yakuhai_seat_wind'
  | 'yakuhai_round_wind'
  | 'yakuhai_haku'
  | 'yakuhai_hatsu'
  | 'yakuhai_chun'
  | 'pinfu'
  | 'iipeikou'
  | 'chiitoitsu'
  | 'toitoi'
  | 'honitsu'
  | 'chinitsu'
  | 'sanshoku_doujun'
  | 'ittsuu'
  | 'dora';

export interface YakuResult {
  readonly id: YakuId;
  readonly name: string;
  readonly han: number;
}

export interface YakuContext {
  /** 和了牌を含む門前部分の牌（副露を除く。14 - 3*副露数 枚） */
  readonly concealed: readonly TileType[];
  readonly melds: readonly Meld[];
  readonly winningTile: TileType;
  readonly isTsumo: boolean;
  readonly isRiichi: boolean;
  /** 27..30 */
  readonly seatWind: TileType;
  readonly roundWind: TileType;
  /** ドラ表示牌（ドラそのものではない） */
  readonly doraIndicators: readonly TileType[];
}

export interface YakuEvaluation {
  /** 成立した役。ドラは最後に付く */
  readonly yaku: readonly YakuResult[];
  /** ドラ込み合計翻。役なしなら 0 */
  readonly totalHan: number;
  /** ドラ以外の役が1つ以上ある（＝和了できる） */
  readonly hasYaku: boolean;
}

export interface ScoreResult {
  /** 和了者が受け取る合計点（供託・本場を除く） */
  readonly total: number;
  /** ロン時の放銃者の支払い（ツモなら 0） */
  readonly ronPayment: number;
  /** ツモ時の親の支払い（自分が親／ロンなら 0） */
  readonly tsumoFromDealer: number;
  /** ツモ時の子1人の支払い（ロンなら 0） */
  readonly tsumoFromNonDealer: number;
  /** 満貫・跳満など。満貫未満は null */
  readonly limitName: string | null;
}

// ───────────────────────── アドバイザー ─────────────────────────

export type AdvisorWarningKind =
  | 'CALL_BREAKS_YAKU'
  | 'FURITEN_ACTIVE'
  | 'FURITEN_IF_DISCARD'
  | 'NO_YAKU_TENPAI';

export interface AdvisorWarning {
  readonly kind: AdvisorWarningKind;
  readonly severity: 'info' | 'warning' | 'danger';
  readonly title: string;
  /** 初心者向けの平易な日本語解説 */
  readonly message: string;
  readonly tileTypes: readonly TileType[];
}

// ───────────────────────── 山牌 ─────────────────────────

export interface WallSetup {
  /** 席順の配牌（各13枚・ソート済み） */
  readonly hands: readonly (readonly TileInstance[])[];
  /** ツモ山70枚。先頭(index 0)から順にツモる */
  readonly liveWall: readonly TileInstance[];
  /** 王牌のうちドラ表示牌を除く13枚（MVPでは使用しない） */
  readonly deadWall: readonly TileInstance[];
  readonly doraIndicator: TileInstance;
}

/** 牌はすべて parseTiles 形式の文字列で書く */
export interface WallScript {
  /** 席順の配牌。省略・空文字の席は残り牌からランダムに配る。指定する場合は13枚 */
  readonly hands: readonly [string, string, string, string];
  /** 親の第1ツモから始まるツモ順（席を問わず実際に引かれる順。文字列に書いた順を保持） */
  readonly draws: string;
  /** ドラ表示牌（1枚） */
  readonly doraIndicator?: string;
  /** 未指定部分を埋めるシード */
  readonly seed: number;
}

// ───────────────────────── 対局 ─────────────────────────

export type GamePhase =
  | 'IDLE'
  | 'PLAYER_TURN'
  | 'CPU_TURN'
  | 'WAIT_CALL_RESPONSE'
  | 'ROUND_END'
  | 'GAME_END';

export interface GameConfig {
  readonly seed: number;
  /** 人間の席。null なら4人ともCPU（シミュレーション用） */
  readonly humanSeat: Seat | null;
  readonly cpuDifficulty: CpuDifficulty;
  /** 'east' = 東風戦, 'single' = 1局のみ */
  readonly length: 'east' | 'single';
  /** 指定時は第1局の山を固定する */
  readonly script?: WallScript;
  /**
   * tutorial_passive 用の打牌台本。席ごとに順番に切る牌（parseTiles形式・記述順）。
   * 手牌に無い牌は読み飛ばす。人間の席は無視される。
   */
  readonly scriptedDiscards?: Partial<Record<Seat, string>>;
}

export type CallKind = 'ron' | 'pon' | 'chi';

export interface CallOption {
  readonly seat: Seat;
  readonly kind: CallKind;
  /** 手牌から出す2枚（ron は空配列） */
  readonly tileIds: readonly number[];
}

export interface PendingCall {
  readonly tile: TileInstance;
  readonly fromSeat: Seat;
  /** 全席分の合法な選択肢 */
  readonly options: readonly CallOption[];
}

export interface RoundWinInfo {
  readonly seat: Seat;
  readonly isTsumo: boolean;
  /** ロン時の放銃者 */
  readonly loserSeat: Seat | null;
  /** 和了牌を含まない手牌 */
  readonly hand: readonly TileInstance[];
  readonly melds: readonly Meld[];
  readonly winningTile: TileInstance;
  readonly evaluation: YakuEvaluation;
  readonly score: ScoreResult;
}

export interface RoundResult {
  readonly kind: 'win' | 'exhaustive_draw';
  readonly win: RoundWinInfo | null;
  /** 流局時にテンパイしていた席 */
  readonly tenpaiSeats: readonly Seat[];
  /** 席ごとの点数増減（供託・本場・ノーテン罰符込み。局中に払ったリーチ棒は含まない） */
  readonly scoreDeltas: readonly [number, number, number, number];
  readonly dealerContinues: boolean;
  /** 次の NEXT_ROUND で対局終了になる */
  readonly isGameOver: boolean;
}

export interface GameState {
  readonly phase: GamePhase;
  readonly config: GameConfig;
  readonly players: readonly PlayerState[];
  readonly dealer: Seat;
  /** 0 = 東1局 … 3 = 東4局 */
  readonly roundIndex: number;
  readonly honba: number;
  /** 供託リーチ棒の本数（1本1000点） */
  readonly riichiSticks: number;
  /** 開始からの通算局番号（連荘含む。0始まり）。次局シードの導出に使う */
  readonly handNumber: number;
  readonly currentSeat: Seat;
  readonly liveWall: readonly TileInstance[];
  readonly deadWall: readonly TileInstance[];
  readonly doraIndicators: readonly TileInstance[];
  readonly pendingCall: PendingCall | null;
  /** 喰い替え防止。鳴き直後の打牌番だけ非空 */
  readonly forbiddenDiscardTypes: readonly TileType[];
  readonly result: RoundResult | null;
}

export type GameAction =
  | { readonly type: 'START_GAME'; readonly config: GameConfig }
  /** riichi: true でリーチ宣言打牌 */
  | { readonly type: 'DISCARD'; readonly tileId: number; readonly riichi?: boolean }
  | { readonly type: 'TSUMO' }
  | { readonly type: 'RON' }
  | { readonly type: 'PON'; readonly tileIds: readonly number[] }
  | { readonly type: 'CHI'; readonly tileIds: readonly number[] }
  | { readonly type: 'PASS' }
  /** CPU1人の1手番、または人間に選択肢がない鳴き待ちの解決を1ステップ進める */
  | { readonly type: 'STEP_CPU' }
  | { readonly type: 'NEXT_ROUND' }
  | { readonly type: 'RETRY_STAGE' };
