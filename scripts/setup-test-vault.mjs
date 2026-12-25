import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const vaultDir = path.join(rootDir, "test-vault");
const pluginDir = path.join(
  vaultDir,
  ".obsidian",
  "plugins",
  "attendance-tracker",
);

function writeFileEnsureDir(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, "utf8");
}

function copyRequiredArtifact(fileName) {
  const src = path.join(rootDir, fileName);
  if (!fs.existsSync(src)) {
    throw new Error(
      `必要なビルド成果物が見つかりません: ${src}（先に npm run build を実行してください）`,
    );
  }
  fs.mkdirSync(pluginDir, { recursive: true });
  fs.copyFileSync(src, path.join(pluginDir, fileName));
}

// クリーンアップ（ダミーデータとガイドのみ再作成、.obsidian/workspace.json 等は保持）
for (const sub of ["diary", "jobs", "templates"]) {
  fs.rmSync(path.join(vaultDir, sub), { recursive: true, force: true });
}

// 1. プラグイン配置・自動有効化
copyRequiredArtifact("manifest.json");
copyRequiredArtifact("main.js");
copyRequiredArtifact("styles.css");

writeFileEnsureDir(
  path.join(vaultDir, ".obsidian", "community-plugins.json"),
  `${JSON.stringify(["attendance-tracker"], null, 2)}\n`,
);

// 2. JOBマスタ
const jobs = {
  "PRJ-001_基幹システム改修.md": `---
job_code: "PRJ-001"
job_label: "💻 PRJ-001: 基幹システム改修"
active: true
order: 1
categories:
  - 設計
  - 開発
  - レビュー
  - テスト
  - 調査
---

# 💻 PRJ-001: 基幹システム改修

認証刷新およびAPI基盤改修プロジェクト。
`,
  "OPS-210_運用保守.md": `---
job_code: "OPS-210"
job_label: "🛠️ OPS-210: 運用保守"
active: true
order: 2
categories:
  - 障害対応
  - 調査
  - 定常作業
---

# 🛠️ OPS-210: 運用保守

本番・ステージング環境の監視および定期メンテナンス。
`,
  "AI-305_社内AI基盤検証.md": `---
job_code: "AI-305"
job_label: "🤖 AI-305: 社内AI基盤検証"
active: true
order: 3
categories:
  - PoC開発
  - プロンプト検証
  - ドキュメント
---

# 🤖 AI-305: 社内AI基盤検証

社内ナレッジ検索・要約 PoC プロジェクト。
`,
  "INTERNAL_社内業務.md": `---
job_code: "INTERNAL"
job_label: "🏢 INTERNAL: 社内改善・定例"
active: true
order: 4
categories:
  - 定例会議
---

# 🏢 INTERNAL: 社内改善・定例

カテゴリ1件のみのため、打刻時にカテゴリ選択モーダルがスキップされることを確認できます。
`,
  "OLD-099_旧案件.md": `---
job_code: "OLD-099"
job_label: "📦 OLD-099: 旧システム移行（完了）"
active: false
order: 99
categories:
  - 保守
---

# 📦 OLD-099: 旧システム移行（完了）

\`active: false\` のため打刻候補には表示されませんが、過去ログでは名称解決されます。
`,
};

for (const [name, content] of Object.entries(jobs)) {
  writeFileEnsureDir(path.join(vaultDir, "jobs", name), content);
}

// 3. テンプレート除外確認用
writeFileEnsureDir(
  path.join(vaultDir, "templates", "job_template.md"),
  `---
job_code: "TPL-000"
job_label: "⚠️ TPL-000: テンプレート（候補に出たらNG）"
active: true
order: 0
categories:
  - テスト
---

# JOB テンプレート

\`templates/\` 配下のため、打刻候補に \`TPL-000\` が出なければ除外ロジックは正常です。
`,
);

// 4. デイリーノート群
const diaryNotes = {
  "2026-12-25.md": `# 2026-12-25（金）

> テスト観点: **当日・稼働中**（\`[終了]\` 未打刻のため \`● 稼働中\` バッジ、目標8h未満の進捗バー表示）。ここから「＋ 打刻を記録」で追記・自動再描画を確認できます。

## 勤怠ログ

- 09:00 [開始]
- 10:30 [PRJ-001] [設計] 認証API仕様書のレビュー指摘反映
- 12:00 [PRJ-001] [開発] リフレッシュトークン実装
- 13:00 [休憩]
- 15:00 [AI-305] [PoC開発] 評価用プロンプトのベンチマーク作成

### 勤怠集計

\`\`\`attendance
\`\`\`

## 今日のメモ

- 夕方までにリフレッシュトークンの結合テストを通す。
`,
  "2026-12-24.md": `# 2026-12-24（木）

> テスト観点: **目標 8.00 h ぴったり達成＆退勤済**（\`🏁 退勤済\` バッジ、緑色の達成バー、3案件5タスク）。

## 勤怠ログ

- 09:00 [開始]
- 10:30 [PRJ-001] [設計] エラーコード体系の整理
- 12:00 [PRJ-001] [開発] ログインAPI実装・単体テスト
- 13:00 [休憩]
- 15:00 [PRJ-001] [レビュー] PR #418 レビュー・結合確認
- 16:30 [OPS-210] [調査] SSL証明書更新手順の影響調査
- 18:00 [INTERNAL] [定例会議] 週次開発定例・振り返り
- 18:00 [終了]

### 勤怠集計

\`\`\`attendance
\`\`\`

## 今日のメモ

- 予定通り 8.00 h で完了。
`,
  "2026-12-23.md": `# 2026-12-23（水）

> テスト観点: **残業 10.00 h・4案件カラー・1桁時刻（\`8:30\`）＆逆順追記の自動ソート・休憩2回**。

## 勤怠ログ

- 13:00 [休憩]
- 8:30 [開始]
- 12:00 [PRJ-001] [開発] 権限チェックミドルウェア実装
- 10:00 [OPS-210] [障害対応] ステージング環境の接続タイムアウト調査
- 17:00 [INTERNAL] [定例会議] 部門横断スプリントレビュー
- 15:30 [AI-305] [プロンプト検証] 社内FAQ検索精度の比較テスト
- 20:00 [AI-305] [ドキュメント] PoC中間レポート作成
- 17:30 [休憩]
- 19:00 [PRJ-001] [テスト] E2E回帰テスト実行・修正
- 20:00 [終了]

### 勤怠集計

\`\`\`attendance
\`\`\`
`,
  "2026-12-22.md": `# 2026-12-22（火）

> テスト観点: **エラー・要確認警告**（始業 \`[開始]\` 抜け＋記法エラー行）。日次UIの警告バナーと月次ダッシュボードの要確認リンクを確認できます。

## 勤怠ログ

- 10:00 [PRJ-001] [開発] 始業打刻を忘れたテストログ
- 12:00 [PRJ-001] [テスト] 正常区間テスト
- 13:00 [休憩]
- 14:00 フォーマット外のメモ行
- 16:00 [OPS-210] [定常作業] ログローテーション確認
- 17:00 [終了]

### 勤怠集計

\`\`\`attendance
\`\`\`
`,
  "2026-12-21.md": `# 2026-12-21（月）

> テスト観点: **始業 \`[開始]\` のみ打刻直後**。タイムライン待機表示と時系列ログの開始行を確認できます。

## 勤怠ログ

- 09:00 [開始]

### 勤怠集計

\`\`\`attendance
\`\`\`
`,
  "2026-12-20.md": `# 2026-12-20（日）

> テスト観点: **ログ未記録・空状態カード**（\`📭 勤怠ログがまだ記録されていません\` と \`＋ 最初の打刻を記録\` ボタン）。

## 勤怠ログ

### 勤怠集計

\`\`\`attendance
\`\`\`
`,
  "2026-12-19.md": `# 2026-12-19（土）

> テスト観点: **\`[終了]\` 省略の過去ノート**（\`✓ 記録済\` バッジ）および **非アクティブJOB（\`OLD-099\`）の名称解決**。

## 勤怠ログ

- 09:00 [開始]
- 12:00 [OLD-099] [保守] 旧システムのデータアーカイブ確認
- 13:00 [休憩]
- 16:30 [PRJ-001] [調査] 移行後パフォーマンス測定

### 勤怠集計

\`\`\`attendance
\`\`\`
`,
  "2026-12-18.md": `# 2026-12-18（金）

> テスト観点: **長時間スパン（08:00〜21:30）**。12時間超のためタイムライン目盛りが **2時間刻み** に自動切替されます。

## 勤怠ログ

- 08:00 [開始]
- 11:00 [PRJ-001] [設計] 年末リリース計画策定
- 12:30 [休憩]
- 16:00 [AI-305] [PoC開発] RAGインデックス構築バッチ実装
- 18:00 [休憩]
- 21:30 [PRJ-001] [レビュー] リリース判定用ドキュメント最終確認
- 21:30 [終了]

### 勤怠集計

\`\`\`attendance
\`\`\`
`,
};

for (const [name, content] of Object.entries(diaryNotes)) {
  writeFileEnsureDir(path.join(vaultDir, "diary", name), content);
}

// 5. 実機テストガイド & 月次埋め込みノート
writeFileEnsureDir(
  path.join(vaultDir, "00_実機テストガイド.md"),
  `---
target_month: 2026-12
---

# Attendance Tracker 実機テストガイド

この Vault（\`test-vault/\`）はプラグイン本体が配置・有効化済みです。

## 1. 日次UI（案A）パターン別チェックリスト

- [[diary/2026-12-25|2026-12-25（金）]] — 当日・\`● 稼働中\` バッジ・目標未満バー・「＋ 打刻を記録」で追記＆自動再描画
- [[diary/2026-12-24|2026-12-24（木）]] — \`🏁 退勤済\`・目標 8.00 h ぴったり達成（緑色バー）・3案件5タスク
- [[diary/2026-12-23|2026-12-23（水）]] — 残業 10.00 h・4案件カラー・1桁時刻（\`8:30\`）＆逆順追記の自動ソート・休憩2回
- [[diary/2026-12-22|2026-12-22（火）]] — \`⚠️ 要確認\` バナー（\`[開始]\` 抜け＋記法エラー行）
- [[diary/2026-12-21|2026-12-21（月）]] — \`[開始]\` のみ打刻直後のタイムライン待機表示
- [[diary/2026-12-20|2026-12-20（日）]] — ログ未記録の空状態カード＆「＋ 最初の打刻を記録」ボタン
- [[diary/2026-12-19|2026-12-19（土）]] — \`[終了]\` 省略の過去ノート（\`✓ 記録済\`）・非アクティブJOB（\`OLD-099\`）名称解決
- [[diary/2026-12-18|2026-12-18（金）]] — 長時間スパン（08:00〜21:30）による2時間刻み目盛り自動切替

## 2. 確認してほしい操作

- [ ] タイムラインバーのホバー／クリックで詳細コメントが表示・固定・解除されること
- [ ] 「JOB × カテゴリ詳細」の開閉トグルが機能し、打刻後の自動再描画でも開閉状態が維持されること
- [ ] 「＋ 打刻を記録」で \`TPL-000\`（\`templates/\`）と \`OLD-099\`（\`active: false\`）が候補に出ないこと
- [ ] \`INTERNAL\` 選択時にカテゴリ選択モーダルがスキップされること
- [ ] 「📋 JSONコピー」で正しい配列 JSON がクリップボードへコピーされること
- [ ] ペイン幅を狭めた際に KPI カードと下部2カラムが崩れず1カラムへ折り返すこと
- [ ] ライト／ダーク両テーマで視認性が保たれていること
- [ ] 設定タブの「1日の目標稼働時間（時間）」を変更して目標達成バーと差分が変わること

## 3. 月次ダッシュボード（埋め込みプレビュー）

\`\`\`attendance-dashboard
folder: diary
month: 2026-12
\`\`\`
`,
);

console.log(`✅ test-vault を生成しました: ${vaultDir}`);
console.log(`   - プラグイン: ${pluginDir}`);
console.log(`   - JOBマスタ: ${Object.keys(jobs).length}件 (+ テンプレート除外1件)`);
console.log(`   - デイリーノート: ${Object.keys(diaryNotes).length}件`);
