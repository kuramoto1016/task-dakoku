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
