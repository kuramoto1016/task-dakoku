import Link from "next/link";
import { Suspense } from "react";
import { SignInButton, SignOutButton } from "@/components/auth-buttons";
import { getCurrentUser } from "@/lib/auth";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-4 py-16">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold">タスク打刻アプリ</h1>
        <p className="text-zinc-600 dark:text-zinc-400">
          打刻するだけで遅れがわかり、WBSを直せる、学生リーダー向けの進捗管理アプリ
        </p>
      </header>

      {/* セッションはリクエストごとに読むので、Suspenseの中で表示する */}
      <Suspense fallback={<p className="text-sm text-zinc-500">読み込み中…</p>}>
        <AuthStatus />
      </Suspense>
    </main>
  );
}

async function AuthStatus() {
  const user = await getCurrentUser();

  if (!user) {
    return (
      <section className="flex flex-col items-start gap-3">
        <p>GitHubアカウントでログインしてください。</p>
        <SignInButton />
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-6">
      <div className="flex items-center gap-4">
        {user.avatarUrl && (
          // GitHubのアバター画像。next/image の外部ドメイン設定を避けるため img を使う
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={user.avatarUrl}
            alt=""
            width={48}
            height={48}
            className="rounded-full"
          />
        )}
        <div className="flex flex-1 flex-col">
          <span className="font-medium">{user.name ?? user.githubLogin}</span>
          <span className="text-sm text-zinc-500">@{user.githubLogin}</span>
        </div>
        <SignOutButton />
      </div>
      <Link
        href="/projects"
        className="self-start rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
      >
        プロジェクト一覧へ
      </Link>
    </section>
  );
}
