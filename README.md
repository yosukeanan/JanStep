# 雀ステップ（JanStep）

麻雀完全初心者のための、ブラウザだけで動く学習・対局アプリ。

```bash
npm install
npm run dev         # 開発サーバー
npm run typecheck   # 型チェック
npm run test        # 単体・シミュレーションテスト
npm run build       # 本番ビルド（dist/ を静的配信するだけで動く）
npm run test:e2e    # E2E（初回のみ npx playwright install chromium）
```

- 仕様: [docs/SPEC.md](docs/SPEC.md) / タスク: [docs/TASKS.md](docs/TASKS.md) / 開発規約: [AGENTS.md](AGENTS.md)
- `src/engine` 純粋TypeScriptの対局エンジン、`src/curriculum` ステージ台本、`src/store` 状態管理、`src/components` 画面
- `?seed=123` を付けるとフリー対局の山を固定できる（例: `/?seed=123#/free`）

## 公開

`main` を更新すると、テストがすべて通った場合だけ GitHub Pages（https://yosukeanan.github.io/JanStep/ ）へ自動で公開される（`.github/workflows/ci-pages.yml`）。
初回のみ、リポジトリの Settings → Pages → Source を「GitHub Actions」にする必要がある。
