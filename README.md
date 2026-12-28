# Attendance Tracker（Obsidian プラグイン）

Obsidian のデイリーノートに記録した勤怠・工数ログを管理する個人用プラグイン（ID: `attendance-tracker`）です。
**Dataview / Templater 不要**で、打刻入力・日次集計・JSONコピー・月次ダッシュボード（専用タブ＆コードブロック）をすべて完結できます。

---

## 主な機能

- **打刻入力（コマンド＆リボンアイコン）**
  - コマンドパレット「**勤怠ログを記録**」または左リボンの時計アイコンからモーダルを起動。
  - JOB選択 → 終了時刻選択（現在時刻 / 区切り時刻 / 手入力）→ カテゴリ選択 → コメント入力 → 当日のデイリーノートへ追記。
  - 1桁時刻（例: `9:00`）の認識に対応し、デイリーノート未存在時の自動作成も設定可能。
- **月次ダッシュボード（専用タブ `ItemView`）**
  - コマンドパレット「**勤怠ダッシュボードを開く**」または左リボンのグラフアイコンから専用タブを開けます。
  - **前月 / 今月 / 翌月 / 更新**ボタン付き。
  - 4枚のKPIカード（月間合計＆基準進捗バー・稼働日数＆1日平均・メイン案件・要確認ノート）の下に、3つのサブタブを表示：
    - **📁 案件別レポート**: 案件アコーディオン（展開で**カテゴリ別構成比プログレスバー・回数・稼働時間**を全幅表示）＋ 案件合計・カテゴリ合計それぞれの **`HH:mm` コピーボタン**。
    - **📅 日別ログ**: JOB絞り込みピル・昇順／降順切替・積み上げバー・カテゴリピル・ノートリンク・日次 `HH:mm` コピーボタン。
    - **⚠️ 要確認**: 記法エラー・始業抜けがあるノートの一覧とワンクリック遷移。
  - Markdown ファイル更新時に自動で再集計（デバウンス更新）。
- **日次集計＆タイムラインUI（```` ```attendance ```` コードブロック）**
  - デイリーノート内にコードブロックを書くだけで、**KPIカード（目標達成度・勤務時間帯・メイン案件・記録数）・1日のタイムラインバー・JOB別稼働シェア・折りたたみ式カテゴリ詳細・縦型時系列ログ**を描画。
  - ヘッダーから **＋ 打刻を記録**（表示中のノートへ直接追記）および **📋 JSONコピー** が可能で、ノート更新時は自動で再描画されます。
  - コマンド「**今日の勤怠JSONをコピー**」からも即座にコピー可能。
- **月次ダッシュボード埋め込み（```` ```attendance-dashboard ```` コードブロック）**
  - 任意のノートに埋め込み可能。ブロック内の `month` / `folder` やノートの `target_month` Frontmatter をサポート。
- **設定画面（GUI）**
  - デイリーノートフォルダ、日付フォーマット、見出し、テンプレート除外パス、時刻区切り間隔、1日の目標稼働時間、自動作成ON/OFFをすべて設定タブから変更可能。

---

## ディレクトリ構成

```text
obsidian-attendance/
├── manifest.json
├── versions.json
├── package.json
├── tsconfig.json
├── esbuild.config.mjs
├── styles.css
├── src/
│   ├── main.ts                       # エントリポイント（コマンド・リボン・プロセッサ・イベント）
│   ├── settings.ts                   # 設定型定義・デフォルト値・PluginSettingTab
│   ├── core/                         # 純粋ロジック層（Obsidian API 非依存）
│   │   ├── types.ts
│   │   ├── parser.ts                 # ログ抽出・時刻ソート・区間計算・挿入
│   │   ├── dailyTimeline.ts          # 日次タイムライン・KPIモデル生成
│   │   └── aggregator.ts             # 月次集計・JSON変換
│   ├── services/                     # Vault / MetadataCache 連携層
│   │   ├── jobMasterService.ts
│   │   └── dailyNoteService.ts
│   ├── ui/                           # 打刻入力モーダル群
│   │   ├── suggestModals.ts
│   │   ├── inputModal.ts
│   │   └── logAttendanceFlow.ts
│   ├── renderers/                    # DOM描画層
│   │   ├── dailyRenderer.ts
│   │   └── dashboardRenderer.ts
│   └── views/
│       └── dashboardView.ts          # 専用タブ（ItemView）
└── tests/
    ├── parser.test.ts
    ├── dailyTimeline.test.ts
    └── aggregator.test.ts
```

---

## ビルド・テスト・パッケージング手順

```bash
npm install
npm test        # Vitest 単体テスト
npm run build   # 型チェック & 本番ビルド（main.js を生成）
npm run package # テスト + ビルド + 配布用 Zip（dist/attendance-tracker-<version>.zip）を生成
```

開発中はウォッチモードも使えます:

```bash
npm run dev
```

Git タグ（例: `v1.0.0`）をプッシュすると GitHub Actions（`.github/workflows/release.yml`）により自動でビルド・テストが実行され、プラグインに必要なファイル（`manifest.json`, `main.js`, `styles.css`）のみを含む配布用 Zip（`attendance-tracker-<version>.zip`）が GitHub Release に添付されます。

---

## Vault へのインストール（Zip 配布）

1. Releases（または `npm run package` で生成された `dist/`）から `attendance-tracker-<version>.zip` をダウンロードします。
2. Zip を解凍すると `attendance-tracker/` フォルダ（中に `manifest.json`, `main.js`, `styles.css`）が展開されます。
3. 展開された `attendance-tracker/` フォルダを、対象 Vault の `.obsidian/plugins/` 配下に配置します。
   ```text
   <あなたのVault>/.obsidian/plugins/attendance-tracker/
   ├── manifest.json
   ├── main.js
   └── styles.css
   ```
4. Obsidian を再起動（またはコミュニティプラグインをリロード）し、設定 → コミュニティプラグイン から **Attendance Tracker** を有効化します。
5. プラグイン設定画面で「デイリーノートフォルダ」（デフォルト: `diary`）等を自分の Vault に合わせて調整します。

---

## 使い方

### 1. JOBマスタ（案件ノート）の作成
Vault 内（設定の「テンプレート除外パス」以外）に、以下の Frontmatter を持つノートを作成します。

```yaml
---
job_code: "PRJ-001"
job_label: "💻 PRJ-001: 基幹システム改修"
active: true
order: 1
categories:
  - 開発
  - 設計
  - 調査
  - レビュー
  - 管理
---
```

### 2. デイリーノートのログ記法と日次集計

```markdown
## 勤怠ログ

- 09:00 [開始]
- 10:30 [PRJ-001] [設計] API仕様書の作成
- 12:00 [PRJ-001] [開発] エンドポイント実装
- 13:00 [休憩]
- 17:30 [PRJ-001] [レビュー] コードレビュー
- 18:00 [終了]

### 勤怠集計

```attendance
```
```

- **1つ前の行の時刻が開始時刻、その行の時刻が終了時刻**として計算されます（時刻が `9:00` のような1桁表記や逆順追記にも対応）。
- `[開始]`: 始業（または再開）の起点。先頭行が `[開始]` でない場合は警告を表示します。
- `[休憩]`: 直前の時刻からその行までを休憩として稼働時間から除外します。
- `[終了]`: 退勤の明示。記法エラーの対象外になります。

#### 出力 JSON フォーマット

```json
[
  {
    "jobCode": "PRJ-001",
    "start": "09:00",
    "end": "10:30",
    "category": "設計",
    "comment": "API仕様書の作成"
  }
]
```

### 3. 月次ダッシュボードをノートに埋め込む場合

専用タブに加えて、任意のノートへコードブロックで埋め込むこともできます。

```markdown
---
target_month: 2026-12
---
```attendance-dashboard
folder: diary
month: 2026-12
```
```

対象月の優先順: ブロック内の `month` > Frontmatter の `target_month` > 当月。
