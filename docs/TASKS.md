# Phase 1〜5 開発タスク・Issue一覧

本ドキュメントは、Agentic Codingで1Issueずつ順次実装・検証するための実行タスクリストである。
**原則として、前のPhaseの完了条件（DoD）をすべて満たしてから次のPhaseに進むこと。**

---

## Phase 1: 基盤構築とSVG麻雀牌カタログ

### Issue 1-1: プロジェクト初期化と開発環境セットアップ
* **対象ファイル**: `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `src/App.tsx`
* **実装要件**:
  * Vite + React 19 + TypeScript (`strict: true`) + Tailwind CSS v4 + Zustand + Vitest の構成を作成する。
  * `package.json` に `typecheck`, `test`, `build` スクリプトを定義する。
  * `src/engine/`, `src/curriculum/`, `src/store/`, `src/components/` の基本ディレクトリを作成する。
* **完了条件 (DoD)**:
  * `npm run typecheck`, `npm run test`, `npm run build` がすべてエラーゼロで終了する。

### Issue 1-2: コア型定義と牌パーサ実装
* **対象ファイル**: `src/engine/types.ts`, `src/engine/tiles.ts`, `tests/engine/tiles.test.ts`
* **実装要件**:
  * `docs/SPEC.md` に従い `TileType`, `TileInstance`, `Meld`, `DiscardEntry`, `FuritenStatus`, `AdvisorWarning`, `PlayerState`, `GameState` 等の型を定義する。
  * `parseTiles("123m456p789s11z")`（文字列 → `TileType[]`）および `formatTile(type)`（`TileType` → 日本語名・短縮表記）を実装する。
  * 136枚分の `TileInstance[]` を生成するヘルパーを作成する。
* **完了条件 (DoD)**:
  * 34種すべての牌の相互変換・不正文字列のエラーハンドリングを検証するVitestテストが全パスする。

### Issue 1-3: 高視認性SVG麻雀牌コンポーネントとカタログ画面
* **対象ファイル**: `src/components/tiles/MahjongTile.tsx`, `src/components/tiles/TileCatalog.tsx`
* **実装要件**:
  * 34種すべてをインラインSVGで描画する `MahjongTile` を実装する。
  * Props: `type`, `size ('sm' | 'md' | 'lg')`, `showBadge`（数字・読み仮名オーバーレイ）, `selected`, `highlighted`（有効牌）, `danger`（フリテン・危険牌）, `faceDown`（裏向き）, `rotated`（リーチ宣言牌・鳴き牌用）。
  * 開発用カタログ画面で34種一覧と各状態（選択・危険・バッジON/OFF）を確認できるようにする。
* **完了条件 (DoD)**:
  * 外部画像ファイルに一切依存せず34種すべてが描画される。
  * モバイル幅（375px）でも牌の視認性とタップ領域が破綻しない。

---

## Phase 2: 純粋TS麻雀エンジン（最重要フェーズ）

### Issue 2-1: 向聴数計算・面子分解・待ち牌抽出
* **対象ファイル**: `src/engine/shanten.ts`, `tests/engine/shanten.test.ts`
* **実装要件**:
  * 4面子1雀頭（通常手）および七対子の向聴数を正確に計算する `calculateShanten(hand, melds)` を実装する。
  * テンパイ時の待ち牌一覧を返す `getWaitingTiles(hand, melds)` を実装する。
  * 14枚の手牌に対し、各打牌候補ごとの向聴数と有効牌枚数（受け入れ）を返す `analyzeDiscards(hand, melds, visibleTiles)` を実装する。
  * 和了形（14枚）のすべての面子分解パターン（雀頭＋4面子、または七対子）を返す `decomposeWinningHand(hand, melds)` を実装する。
* **完了条件 (DoD)**:
  * 通常手・七対子・鳴きあり手牌・多面待ち（清一色含む）など20ケース以上の単体テストが全パスする。

### Issue 2-2: 基本役判定と簡易点数計算
* **対象ファイル**: `src/engine/yaku.ts`, `tests/engine/yaku.test.ts`
* **実装要件**:
  * MVP対象役を判定する `evaluateYaku(context)` を実装する：
    * リーチ、門前清自摸和、タンヤオ（食いタンあり）、役牌（自風・場風・白・發・中）、平和、一盃口、七対子、対々和、混一色、清一色、三色同順、一気通貫、ドラ。
  * 鳴きあり時に門前限定役（リーチ・ツモ・平和・一盃口）が無効化されることを厳密に保証する。
  * 合計翻数に基づく簡易点数テーブル（子・親、ロン・ツモ別の点数移動）を実装する。
* **完了条件 (DoD)**:
  * 各役の成立・不成立、複合役、鳴きによる役消滅を網羅する20ケース以上の単体テストが全パスする。

### Issue 2-3: フリテン3条件の厳密判定
* **対象ファイル**: `src/engine/furiten.ts`, `tests/engine/furiten.test.ts`
* **実装要件**:
  * 捨て牌フリテン（`wasCalled: true` の鳴かれた牌を含む）、複数待ちの連帯責任、同巡内見逃し、リーチ後見逃しを判定する `checkFuriten(player, waitingTiles)` を実装する。
  * 戻り値 `FuritenStatus` に原因リスト（`reasons`）とハイライト用の原因牌（`culpritTileTypes`）を含める。
* **完了条件 (DoD)**:
  * フリテン3条件および「フリテンでもツモ和了は可能」であることを検証する10ケース以上のテストが全パスする。

### Issue 2-4: 決定論的「初心者アドバイザー」実装
* **対象ファイル**: `src/engine/advisor.ts`, `tests/engine/advisor.test.ts`
* **実装要件**:
  * 以下の4種の警告を生成する純粋関数を実装する：
    * `CALL_BREAKS_YAKU`: ポン・チー実行で門前が崩れ、役なしリスクが高まる場合の警告。
    * `FURITEN_ACTIVE` / `FURITEN_IF_DISCARD`: 現在のフリテンおよび選択牌を捨てた場合のフリテン警告。
    * `NO_YAKU_TENPAI`: テンパイだが全待ち牌で役が0翻になる状態の警告。
* **完了条件 (DoD)**:
  * 各警告が意図した牌姿で発火し、問題ない牌姿（例：白のポン、タンヤオ確定鳴き）では誤発火しないテストが全パスする。

---

## Phase 3: 対局ステートマシン・CPU・自動シミュレーション

### Issue 3-1: 山牌生成（ランダム & ScriptedWall）
* **対象ファイル**: `src/engine/wall.ts`, `tests/engine/wall.test.ts`
* **実装要件**:
  * シード付き疑似乱数（再現性確保のため）による136枚シャッフル山牌生成を実装する。
  * ステージ学習用に、各プレイヤーの配牌とツモ順を明示指定できる `createScriptedWall(script)` を実装する。
* **完了条件 (DoD)**:
  * 生成された山牌が常に重複なし136枚で構成されること、同一シードで同一配牌になることをテストで確認する。

### Issue 3-2: 初心者向けCPU打牌・鳴きロジック
* **対象ファイル**: `src/engine/cpu.ts`, `tests/engine/cpu.test.ts`
* **実装要件**:
  * `difficulty: 'tutorial_passive' | 'easy' | 'normal'` をサポートする。
  * `tutorial_passive`: 学習ステージ用（アガらない・鳴かない・素直に字牌や端牌を切る）。
  * `easy` / `normal`: `analyzeDiscards` を使い向聴数が進む牌を優先して切る。テンパイ時はリーチやロン・ツモを実行する。
* **完了条件 (DoD)**:
  * 任意の合法手牌に対して必ず手牌内の有効な牌を選択し、例外を投げないことをテストで確認する。

### Issue 3-3: 対局ステートマシン（Reducer）と100局自動シミュレーション
* **対象ファイル**: `src/engine/reducer.ts`, `tests/engine/simulation.test.ts`
* **実装要件**:
  * `stepGame(state, action)` を実装し、`IDLE` → `PLAYER_TURN` / `CPU_TURN` → `WAIT_CALL_RESPONSE` → `ROUND_END` の全遷移をカバーする。
  * 鳴き・ロン優先順位（ロン > ポン > チー）、頭ハネ、流局（ノーテン罰符）、リーチ棒供託を実装する。
  * `tests/engine/simulation.test.ts` でランダムシード100局連続の4人CPU自動対局を実行する。
* **完了条件 (DoD)**:
  * 100局連続シミュレーションで例外・200ステップ超過が0件。
  * 全ステップで「総牌数 = 136枚」「4人持ち点＋供託 = 100,000点」の不変条件が100%パスする。

---

## Phase 4: 卓UI・補助輪UX・結果画面の実装

### Issue 4-1: ZustandストアとCPUディレイ制御
* **対象ファイル**: `src/store/useGameStore.ts`, `src/store/useProgressStore.ts`
* **実装要件**:
  * `useGameStore`: `GameState` を保持し、ユーザーアクションおよび `CPU_TURN` 時の非同期ディレイ（400ms）付き `STEP_CPU` 実行を管理する。
  * `useProgressStore`: クリア済みステージ、アガった役図鑑、補助輪レベル（`full` / `hint` / `off`）、牌の読み仮名バッジON/OFFを `localStorage` に永続化する。
* **完了条件 (DoD)**:
  * `npm run typecheck` およびストアの基本操作テストがパスする。

### Issue 4-2: レスポンシブ麻雀卓・手牌・河・アクションバーUI
* **対象ファイル**: `src/components/table/GameTable.tsx`, `PlayerHand.tsx`, `DiscardRiver.tsx`, `ActionBar.tsx`
* **実装要件**:
  * PC横画面・スマホ縦画面の両方で操作しやすい2D卓レイアウトを実装する。
  * 自家手牌のタップ選択（1タップで選択＋打牌前警告表示、2タップ目で打牌）を実装し、モバイルでの誤打牌を防ぐ。
  * `DiscardRiver` でフリテン原因牌（`culpritTileTypes`）を視覚的にハイライトする。
  * `ActionBar` にリーチ・ツモ・ロン・ポン・チー・パスのボタンを状況に応じて表示する。
* **完了条件 (DoD)**:
  * ブラウザ上でCPUとの1局戦を手動操作で完走できる。

### Issue 4-3: 初心者アドバイザーUI・鳴き警告モーダル・結果画面・役リファレンス
* **対象ファイル**: `src/components/guide/AdvisorBanner.tsx`, `CallWarningModal.tsx`, `YakuDrawer.tsx`, `src/components/result/RoundResultModal.tsx`
* **実装要件**:
  * `AdvisorBanner`: 現在の役候補・シャンテン数・警告をリアルタイム表示（補助輪レベルに応じて出し分け）。
  * `CallWarningModal`: `CALL_BREAKS_YAKU` 該当時にポン/チーを押すと確認ダイアログを表示し、「やっぱりパスする」「そのまま鳴く」を選べるようにする。
  * `RoundResultModal`: 自動遷移なし。和了手牌・成立役リスト・翻数・点数移動をわかりやすく表示し、ユーザーのボタン押下でのみ次局へ進む。
  * `YakuDrawer`: 対局中いつでも開閉できる「3役（リーチ・タンヤオ・役牌）＋基本役」早見表。
* **完了条件 (DoD)**:
  * 補助輪 `Full` / `Hint` / `Off` の切替が即座にUIへ反映される。
  * 鳴き警告モーダルと静止結果画面が仕様通りに動作する。

---

## Phase 5: カリキュラム（Stage 1〜6）とE2Eテスト

### Issue 5-1: Stage 1〜4 制御シナリオデータとクリア判定実装
* **対象ファイル**: `src/curriculum/stages.ts`, `src/curriculum/evaluator.ts`, `tests/curriculum/stages.test.ts`
* **実装要件**:
  * Stage 1（面子とアタマ作り）、Stage 2（リーチ・タンヤオ・役牌の3役）、Stage 3（鳴きの罠と役牌ポン）、Stage 4（フリテン回避）の `ScriptedWall` とステップ解説文を実装する。
  * 各ステージのクリア条件判定ロジックを実装する。
* **完了条件 (DoD)**:
  * エンジン単体テストで、Stage 1〜4の想定操作シーケンスを実行してすべて確実にクリアできることを検証する。

### Issue 5-2: ホーム画面・ステージ選択・役図鑑・フリー東風戦統合
* **対象ファイル**: `src/App.tsx`, `src/components/home/HomeScreen.tsx`, `src/components/home/YakuCollection.tsx`
* **実装要件**:
  * トップ画面から「ステップ学習（Stage 1〜5）」「フリー東風戦（Stage 6）」「役図鑑」へ遷移できるようにする。
  * Stageクリア状況とアガった役が `useProgressStore` 経由で保存・表示されるようにする。
* **完了条件 (DoD)**:
  * 全画面遷移がエラーなく動作し、リロード後も進捗が保持される。

### Issue 5-3: Playwright E2Eテスト整備
* **対象ファイル**: `tests/e2e/stage-flow.spec.ts`
* **実装要件**:
  * ブラウザ上でトップ画面 → Stage 1クリア → 結果画面の静止確認 → フリー1局戦の開始・補助輪切替までを自動検証するE2Eテストを作成する。
* **完了条件 (DoD)**:
  * `npm run test:e2e` がヘッドレス環境で100%パスする。