# タスク打刻アプリ（task-dakoku）

**打刻するだけで遅れがわかり、WBSを直せる、学生リーダー向けの進捗管理アプリ**です。

学生のチーム開発（3〜6人）で、管理の経験が浅いリーダーのプロジェクト管理を楽にすることを目的にしています。
メンバーがタスクごとに「着手・中断・完了」を打刻すると、リーダーは作業時間・進捗・遅れの起点を確認し、WBS（期限・担当・見積もり）を直せます。
出退勤を記録する勤怠アプリではありません。

解決したい課題：

- 聞かないと進捗がわからない
- 遅れに気づくのが締切直前になる
- WBSが更新されない

プロトタイプの期限は **2026年12月11日（金）** です。詳しい仕様は [docs/spec.md](docs/spec.md) を参照してください。

## 技術スタック

| 分類 | 使うもの |
|---|---|
| フレームワーク | Next.js（App Router）+ TypeScript + Tailwind CSS |
| DB | PostgreSQL（Neon）+ Prisma 6 |
| 認証 | NextAuth.js v4（GitHubログイン、JWTセッション、DBアダプタなし） |
| GitHub連携 | Octokit（Issueの取得） |
| 公開先 | Vercel |

## セットアップ（Windows / PowerShell）

必要なもの：Node.js 20 以上、Git、Neon のデータベース、GitHub OAuth App

1. 依存関係を入れる

   ```powershell
   npm install
   ```

2. 環境変数のファイルを作る

   ```powershell
   Copy-Item .env.example .env
   ```

   `.env` を開いて値を入れます。`.env` はコミットしません。

   | 変数 | 内容 |
   |---|---|
   | `DATABASE_URL` | Neonの接続URL（ホスト名に `-pooler` があるもの） |
   | `DIRECT_URL` | Neonの接続URL（`-pooler` がないもの。マイグレーション用） |
   | `NEXTAUTH_URL` | ローカルでは `http://localhost:3000` |
   | `NEXTAUTH_SECRET` | ランダムな文字列（例：`npx auth secret` や `openssl rand -base64 32` で作る） |
   | `GITHUB_ID` / `GITHUB_SECRET` | GitHub OAuth App のクライアントIDとシークレット |

   GitHub OAuth App のコールバックURLは `http://localhost:3000/api/auth/callback/github` にします。

3. DBをマイグレーションする（Issue 1 で実施）

   ```powershell
   npx prisma migrate dev --name init --create-only
   ```

   作られた `prisma/migrations/<日時>_init/migration.sql` の末尾に [prisma/constraints.sql](prisma/constraints.sql) の内容を貼ってから適用します。

   ```powershell
   npx prisma migrate dev
   ```

   `npx prisma studio` で6つのテーブルが見えればOKです。

4. 開発サーバーを起動する

   ```powershell
   npm run dev
   ```

   http://localhost:3000 を開きます。

## デモデータ

```powershell
npm run seed:demo
```

[prisma/seed-demo.mjs](prisma/seed-demo.mjs) が、デモ用プロジェクト「デモ：タスク打刻アプリの開発」（`/projects/demo-project`）を作ります。

- **ローカルと本番は同じDBなので、流すと公開URLにもそのまま出ます**
- リーダーは `kuramoto1016` です。一度GitHubでログインしたことのあるユーザーでなければなりません。別の人にするときは `npm run seed:demo -- <GitHubユーザー名>` とします
- メンバーは架空のユーザー（`demo-sato`・`demo-suzuki`・`demo-tanaka`）です。`githubId` を `demo-...` にしているので、実在のGitHubユーザーとは混ざりません。この人たちとしてログインすることはできません
- 日付は流した日（日本時間）を基準に作るので、デモの前日か当日に流し直してください。流し直すと、デモ用プロジェクトだけを消して作り直します
- タスクは [kuramoto1016/task-dakoku](https://github.com/kuramoto1016/task-dakoku) の Issue #1〜#8 です。#9・#10 はわざと入れていないので、デモで「Issueを取り込む」を押すと新規2件として入ります

流した日の、タスクごとの見え方：

| Issue | 担当 | 状態 | 遅れの判定 |
|---|---|---|---|
| #1 | demo-sato | 完了 | 順調（期限内・見積もり内で完了） |
| #2 | demo-suzuki | 完了 | 遅れあり（見積もり2時間に対し3時間） |
| #3 | demo-tanaka | 中断 | 遅れあり（期限超過。期限を一度延ばした履歴あり） |
| #4 | demo-sato | 作業中 | 順調 |
| #5 | リーダー | 未着手 | 順調（デモでリーダーが打刻する用） |
| #6 | demo-tanaka | 作業中 | 遅れあり（今日、見積もり1時間を超えた） |
| #7 | demo-suzuki | 未着手 | 判定できない（期限も見積もりもない） |
| #8 | 担当なし | 未着手 | 判定できない（デモでWBSを変更する用） |

### デモの流れ（公開URL）

1. トップで「GitHubでログイン」→ プロジェクト一覧で「デモ：タスク打刻アプリの開発」を開く
2. 「Issueを取り込む」を押す →「新規 2件」と出て、#9・#10 が増える
3. #5 で「着手」→「中断」または「完了」を押す（自分が担当のタスクにだけ打刻できる）
4. 「リーダー画面」で、メンバーごとの作業時間と、遅れあり・順調・判定できないを見る
5. 「WBSの変更」で #8 に担当・期限・見積もりを入れて保存 → 変更履歴とガントチャートに反映される

## 権限

権限は画面で隠すだけでなく、APIやServer Actionのすべてでサーバー側で確認します。

| 操作 | リーダー | メンバー |
|---|---|---|
| 全員のタスク、作業時間、遅れを見る | できる | できない |
| 自分のタスクと作業時間を見る | できる | できる |
| 自分が担当のタスクに打刻する | できる | できる |
| Issueの取り込み、WBSの変更、メンバー追加 | できる | できない |

- プロジェクトを作った人がリーダーになります
- リーダーはGitHubユーザー名でメンバーを追加します（変わらないIDを `githubId` に保存）

## DB制約

`prisma/schema.prisma` では表現できない制約を [prisma/constraints.sql](prisma/constraints.sql) にまとめています。

- 1人が同時に打刻できるタスクは1つだけ（部分ユニークインデックス）
- 打刻の終了時刻は開始時刻より後（CHECK制約）
