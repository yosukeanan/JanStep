# 雀ステップ（JanStep）仕様書

`AGENTS.md`（規約）と `docs/TASKS.md`（タスク）を満たすための設計仕様。型の正は `src/engine/types.ts`。

> 本書は元のSPECが未提供だったため、AGENTS.md / TASKS.md から起こしたものである。
> 両文書に記載がなく本書で決めた事項には **【決定】** を付ける。

## 1. プロダクト

- 麻雀完全初心者が、ブラウザだけで「3役（リーチ・タンヤオ・役牌）」を軸に学び、東風戦を打てるようになる。
- 体験の柱は「制御配牌（ScriptedWall）」と「打牌前ガイド」。画面文言は平易な日本語で、専門用語には一言の説明を添える。

## 2. 対局ルール

### 2.1 基本
- 四人打ち・東風戦・25,000点持ち（合計100,000点）。喰いタンあり。赤ドラなし。
- 和了には役（ドラ以外）が1翻以上必要。
- 流局はツモ山70枚を使い切ったときのみ。ノーテン罰符は計3,000点（0人・4人テンパイなら移動なし）。
- 優先順位: ロン > ポン > チー。同時ロンは頭ハネ（放銃者の次の席から順に最も近い者）。
- リーチ条件: 門前・テンパイ・持ち点1,000点以上・ツモ山残り4枚以上。宣言牌でロンされた場合、リーチ棒は供託されない（不成立）。リーチ後はツモ切りのみで、鳴けない。
- 供託リーチ棒は次の和了者が獲得する。

### 2.2 【決定】細則
- 親が和了または流局時テンパイなら連荘。連荘および流局のたびに本場+1、子の和了で0に戻る。1本場につきロン300点、ツモは各100点を加算。
- 起家は常に席0（人間）。最初の局を親で始め、自分の第1ツモから操作できるようにするため。
- 終局: 東4局で親が流れたとき、または誰かの持ち点が0未満になったとき。`length: 'single'` は1局で終局。オーラス親のトップ止めはなし（連荘する）。
- 終局時に残った供託は1位（同点は席番号の小さい方）が取得する。
- 喰い替え禁止: 鳴いた牌と同じ牌、およびチーの反対側の筋（例: 34 で 5 をチー → 2 も不可）は直後に切れない。鳴いた後に切れる牌がなくなる鳴きは選択肢に出さない。
- ツモ山が0枚のときの打牌はポン・チー不可（ロンのみ可）。
- 同巡フリテンは、待ち牌が通過した時点で役の有無を問わず発生し、自分の次のツモで解消する。

### 2.3 【決定】MVPで扱わない要素
TASKS.md に挙がっていないため実装しない: カン、裏ドラ、一発、ダブルリーチ、海底・河底などの偶然役、役満（数え役満を含む13翻以上は32,000点/48,000点で頭打ち）、国士無双。
したがってドラ表示牌は常に1枚、王牌は14枚固定（表示牌1＋残り13）。同じ牌4枚は手牌にそのまま持てる。

### 2.4 役と翻数

| 役 | 門前 | 鳴き |
|---|---|---|
| リーチ / 門前清自摸和 / 平和 / 一盃口 | 1 | 不成立 |
| タンヤオ / 役牌（自風・場風・白・發・中 各） | 1 | 1 |
| 七対子 | 2 | 不成立 |
| 対々和 | 2 | 2 |
| 三色同順 / 一気通貫 | 2 | 1 |
| 混一色 | 3 | 2 |
| 清一色 | 6 | 5 |
| ドラ | 枚数 | 枚数 |

- 複数の面子分解がある場合は合計翻が最大になるものを採用する。七対子は同種4枚を2対子と数えない。連風牌（東場の東家の東）は自風・場風の2翻。
- 平和: 門前・全順子・雀頭が役牌でない・両面待ち。混一色と清一色は重複しない。二盃口は扱わず一盃口1つと数える（七対子の形とも取れる場合は高い方）。

### 2.5 簡易点数（符計算なし・30符相当）

| 翻 | 子ロン | 子ツモ（子/親） | 親ロン | 親ツモ（各） |
|---|---|---|---|---|
| 1 | 1000 | 300/500 | 1500 | 500 |
| 2 | 2000 | 500/1000 | 2900 | 1000 |
| 3 | 3900 | 1000/2000 | 5800 | 2000 |
| 4 | 7700 | 2000/3900 | 11600 | 3900 |
| 5 満貫 | 8000 | 2000/4000 | 12000 | 4000 |
| 6-7 跳満 | 12000 | 3000/6000 | 18000 | 6000 |
| 8-10 倍満 | 16000 | 4000/8000 | 24000 | 8000 |
| 11-12 三倍満 | 24000 | 6000/12000 | 36000 | 12000 |
| 13+ 役満 | 32000 | 8000/16000 | 48000 | 16000 |

### 2.6 フリテン
条件は AGENTS.md §4.3。待ちが複数あれば1種でも該当すると全待ちでロン不可。ツモ和了は常に可。

## 3. エンジン公開API（`src/engine/`・純粋関数）

`hand` 引数は特記なき限り `readonly TileType[]`、`melds` は `readonly Meld[]`。

| ファイル | 関数 |
|---|---|
| `tiles.ts` | `parseTiles` `formatTile(type): {name, reading, short}` `formatTiles` `toCounts` `createAllTiles` `sortTiles` `doraFromIndicator` `isHonor` ほか |
| `shanten.ts` | `calculateShanten(hand, melds): number`（和了 -1、テンパイ 0。13枚系・14枚系の両方を受ける）<br>`getWaitingTiles(hand, melds): TileType[]`（13枚系。昇順。テンパイでなければ空。自分で4枚使い切っている牌は待ちに含めない）<br>`analyzeDiscards(hand, melds, visibleTiles): DiscardAnalysis[]`（14枚系。`visibleTiles` は**自分の手牌・自分の副露以外で**見えている牌＝全員の河（`wasCalled` を除く）・他家の副露・ドラ表示牌。`acceptingTypes` は残り0枚の牌も含むため、推奨打牌では `acceptingCount` を確認すること。向聴数昇順→受け入れ枚数降順→牌種昇順）<br>`decomposeWinningHand(hand, melds): HandDecomposition[]`（14枚系。和了形でなければ空） |
| `yaku.ts` | `evaluateYaku(ctx: YakuContext): YakuEvaluation`<br>`calculateScore(han, isDealer, isTsumo): ScoreResult` |
| `furiten.ts` | `checkFuriten(player: Pick<PlayerState,'discards'｜'sameTurnMissedTypes'｜'riichiMissedTypes'>, waitingTiles): FuritenStatus` |
| `advisor.ts` | §4 |
| `wall.ts` | `createRng(seed): () => number` `createRandomWall(seed): WallSetup` `createScriptedWall(script): WallSetup` |
| `cpu.ts` | `decideCpuTurn(state, seat): GameAction`（TSUMO / DISCARD）<br>`decideCpuCall(state, seat, options: readonly CallOption[]): CallOption ｜ null` |
| `reducer.ts` | `createIdleState(): GameState` `stepGame(state, action): GameState`<br>UI用の合法手: `getTurnOptions(state, seat): {canTsumo, riichiDiscardIds: number[], legalDiscardIds: number[]}` `getHumanCallOptions(state): CallOption[]` `getVisibleTiles(state, seat): TileType[]` `seatWindOf(state, seat): TileType`<br>検証用: `countAllTiles(state): number` `totalPoints(state): number` |

`cpu.ts` が `reducer.ts` のヘルパーを必要とする場合は循環importを避け `src/engine/rules.ts` に共通の合法手判定を置き、`reducer.ts` から再exportする。

### 3.1 ステートマシン

- `IDLE` → `START_GAME` → 配牌し、親が第1ツモを引いた状態で `PLAYER_TURN`（人間）または `CPU_TURN`。ツモは手番が移った遷移の中で自動的に行う。
- 打牌後: 誰かに選択肢があれば `WAIT_CALL_RESPONSE`、なければ次席がツモって次の手番。ツモ山0枚なら `ROUND_END`（流局）。
- `WAIT_CALL_RESPONSE`: 人間に選択肢があれば `RON/PON/CHI/PASS` を待つ。なければ `STEP_CPU` で解決する。CPUの応答は解決時にまとめて決定し、優先順位で1つだけ採用する。
- 人間が `PASS` した／優先順位で負けた場合も、待ち牌の見逃しフリテンを記録する。
- `STEP_CPU`: `CPU_TURN` ではCPUの1手番（ツモ和了または打牌）を進める。
- `ROUND_END` は自動遷移しない。`NEXT_ROUND` で次局または `GAME_END`、`RETRY_STAGE` で `START_GAME` 直後と同じ状態に戻る（学習中にいつでもやり直せるよう、`IDLE` 以外の全フェーズで可）。
- 現在のフェーズで不正なアクション（選択肢にない牌など）は例外にせず **同じ参照の state を返す**。state は常に不変（イミュータブル）に扱う。
- 不変条件: 手牌+ツモ牌+副露+河（`wasCalled` を除く）+ツモ山+王牌+ドラ表示牌 = 136枚。持ち点+供託×1000 = 100,000点。ロン和了牌は河に残し、`result.win` は表示用コピー。

### 3.2 CPU
- `tutorial_passive`: 和了・鳴き・リーチをしない。`scriptedDiscards` があれば `state` の自分の河の枚数を位置として順に切り、なければ字牌→端牌→その他の順に切る。
- `easy`: `analyzeDiscards` の最善手を切る。リーチ・ロン・ツモを行う。鳴きは役牌ポンのみ。
- `normal`: easy に加え、向聴数が進みタンヤオ・役牌などの役が見込める鳴きと、他家リーチ時の簡単な安全牌選択を行う。
- 決定論的であること。乱数は使わない。

## 4. アドバイザー（`advisor.ts`）

- `adviseCall(state, seat, option: CallOption): AdvisorWarning[]` — `CALL_BREAKS_YAKU`。鳴いた後に現実的な役（役牌の刻子/対子、タンヤオ、対々和、混一色・清一色、三色・一通）の見込みがない場合に出す。ロンでは出さない。
- `adviseDiscard(state, seat, tileType): AdvisorWarning[]` — その牌を切るとテンパイになり、かつ待ちが自分の河（今切る牌を含む）に触れるなら `FURITEN_IF_DISCARD`。切った後テンパイで全待ち役なしなら `NO_YAKU_TENPAI`。
- `adviseState(state, seat): AdvisorWarning[]` — 現在テンパイでフリテンなら `FURITEN_ACTIVE`（ツモなら和了できる旨を含む）、役なしテンパイなら `NO_YAKU_TENPAI`。
- `getYakuHints(state, seat): {id: YakuId; name: string; status: 'ready' | 'possible'; comment: string}[]` — 補助輪に表示する役候補。
- `recommendDiscards(state, seat): DiscardAnalysis[]` — 最善の打牌候補。同評価なら 客風 → 役牌 → 1・9 → 2〜8 の順に手放しやすいものへ絞る。
- 役なし判定はロン前提で行う（門前ツモを役に数えない）。門前なら「リーチをかければ役がつく」と案内し、リーチ済みなら出さない。
- 判定に使えるのは本人から見える情報だけ。他家の手牌・山を参照しない。

## 5. ストアとUX

- `useGameStore`: `GameState` と `dispatch(action)`。CPUが進められる状態（`CPU_TURN`、人間に選択肢のない `WAIT_CALL_RESPONSE`）なら400ms後に `STEP_CPU` を予約する。新しい対局の開始・画面離脱時は予約を必ず破棄する。`ROUND_END` / `GAME_END` では何も予約しない。
- 【決定】リーチ中の自分の手番で和了できない場合は、同じ400ms後に自動でツモ切りする。
- `useProgressStore`: クリア済みステージ、和了した役（回数）、補助輪レベル、読み仮名バッジを `localStorage` キー `janstep-progress` に永続化。壊れた保存値や利用不可の環境では初期値で動く。
- 打牌は「1タップ目で選択＋警告表示、2タップ目で打牌」。リーチは「リーチ」ボタン→宣言可能牌だけ選べる状態→2タップで宣言。

### 5.1 補助輪レベル

| 表示 | full | hint | off |
|---|---|---|---|
| 警告（フリテン・役なし・鳴き確認モーダル） | ○ | ○ | × |
| 役候補・向聴数 | ○ | 向聴数のみ | × |
| おすすめ打牌・有効牌ハイライト | ○ | × | × |

### 5.2 画面
- ホーム → ステップ学習（Stage 1〜5）／フリー東風戦（Stage 6）／役図鑑／牌カタログ。
- 対局画面: PC横・スマホ縦（375px幅）両対応。手牌14枚が横スクロールなしで操作でき、全牌とボタンに44px相当の高さがある。
- 結果画面は静止し、ボタン操作でのみ進む。

## 6. カリキュラム

| Stage | 主題 | クリア条件 |
|---|---|---|
| 1 | 面子とアタマ作り（4面子1雀頭） | 和了形を完成させツモ和了 |
| 2 | 3役（リーチ・タンヤオ・役牌） | シナリオ3本で各役を含む和了 |
| 3 | 鳴きの罠と役牌ポン | 罠の鳴きを見送って和了／白をポンして和了 |
| 4 | フリテン回避 | フリテンにならない待ちを選んで和了（想定手順はロン。フリテンでなければツモも可） |
| 5 【決定】 | 総合演習（ガイド付き1局戦。CPUはeasy、配牌は良形に固定） | 自力で和了 |
| 6 | フリー東風戦 | 東風戦を最後まで打つ |

- 【決定】TASKS.md に Stage 5 の内容が無いため上記とする。ステージはすべて最初から選べ、「次のおすすめ」を示す。
- ステージは1本以上のシナリオからなり、全シナリオ達成でクリア。各シナリオは台本（`GameConfig`）、想定手順（1手ごとに解説文が対応）、クリア条件を持つ。想定手順どおりに進めれば必ずクリアできることをテストで保証する。
- 手順解説は、それまでの操作が想定手順と一致している間だけ表示する。外れたら、どの局面でも正しい一般的な案内に切り替える（局面と矛盾する説明を出さないため）。
- 達成できないことが確定したら局の途中でも失敗と判定し、やり直しを案内する。
- 条件を満たさず局が終わったら理由を説明し「もう一度」を促す。
