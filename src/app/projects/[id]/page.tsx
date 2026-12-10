import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { RoleBadge } from "@/components/role-badge";
import { getCurrentUser } from "@/lib/auth";
import { getMembership } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { StatusBadge } from "@/components/status-badge";
import { AddMemberForm } from "./add-member-form";
import { formatMinutes, totalWorkMinutes } from "@/lib/time";
import { ImportIssuesButton } from "./import-issues-button";
import { PunchButtons } from "./punch-buttons";

export default function ProjectPage({ params }: PageProps<"/projects/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-4 py-12">
      <Link href="/projects" className="text-sm text-zinc-500 hover:underline">
        ← プロジェクト一覧
      </Link>
      {/* params とセッションはリクエストごとに決まるので Suspense の中で読む */}
      <Suspense fallback={<p className="text-sm text-zinc-500">読み込み中…</p>}>
        <ProjectDetail params={params} />
      </Suspense>
    </main>
  );
}

async function ProjectDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect("/");

  // メンバーでない人には、プロジェクトがあるかどうかも見せない
  const membership = await getMembership(id, user.id);
  if (!membership) notFound();

  const project = await prisma.project.findUnique({
    where: { id },
    include: {
      members: {
        include: { user: { select: { githubLogin: true, name: true, avatarUrl: true } } },
        orderBy: [{ role: "asc" }, { user: { githubLogin: "asc" } }],
      },
    },
  });
  if (!project) notFound();

  const isLeader = membership.role === "LEADER";

  // リーダーは全員のタスク、メンバーは自分が担当のタスクだけ（サーバー側で絞り込む）
  const tasks = await prisma.task.findMany({
    where: { projectId: id, ...(isLeader ? {} : { assigneeId: user.id }) },
    include: {
      assignee: { select: { githubLogin: true } },
      timeEntries: { select: { startedAt: true, endedAt: true } },
    },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });

  // 自分が今作業中の打刻（どのプロジェクトのタスクでも1件まで）
  const active = await prisma.timeEntry.findFirst({
    where: { userId: user.id, endedAt: null },
    include: { task: { select: { title: true, projectId: true, issueNumber: true } } },
  });
  const now = new Date();

  return (
    <>
      <header className="flex flex-col gap-1">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold">{project.name}</h1>
          <RoleBadge role={membership.role} />
        </div>
        <a
          href={`https://github.com/${project.repoOwner}/${project.repoName}`}
          target="_blank"
          rel="noreferrer"
          className="text-sm text-zinc-500 hover:underline"
        >
          {project.repoOwner}/{project.repoName}
        </a>
        {isLeader && (
          <div className="mt-2 flex flex-wrap gap-2">
            <Link
              href={`/projects/${project.id}/leader`}
              className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              リーダー画面（全員の作業時間と遅れ）→
            </Link>
            <Link
              href={`/projects/${project.id}/wbs`}
              className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              WBSの変更（親子関係・期限・担当・見積もり）→
            </Link>
          </div>
        )}
      </header>

      {active && (
        <p className="rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
          作業中：
          {active.task.issueNumber !== null && `#${active.task.issueNumber} `}
          {active.task.title}（{formatMinutes(totalWorkMinutes([active], now))}経過）
          {active.task.projectId !== project.id && "（別のプロジェクト）"}
        </p>
      )}

      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold">
          {isLeader ? "タスク" : "自分のタスク"}（{tasks.length}件）
        </h2>
        {isLeader && <ImportIssuesButton projectId={project.id} />}
        {tasks.length === 0 ? (
          <p className="text-sm text-zinc-500">
            {isLeader
              ? "タスクはまだありません。GitHubのIssueを取り込んでください。"
              : "担当のタスクはまだありません。"}
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
            {tasks.map((t) => (
              // 狭い画面では右側の情報を次の行に回し、タイトルが細く潰れないようにする
              <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
                <span className="shrink-0">
                  <StatusBadge status={t.status} />
                </span>
                <span className="min-w-48 flex-1">
                  {t.issueNumber !== null && (
                    <a
                      href={`https://github.com/${project.repoOwner}/${project.repoName}/issues/${t.issueNumber}`}
                      target="_blank"
                      rel="noreferrer"
                      className="mr-2 text-zinc-500 hover:underline"
                    >
                      #{t.issueNumber}
                    </a>
                  )}
                  {t.title}
                </span>
                {/* 打刻できるのは自分が担当のタスクだけ（サーバー側でも確かめる） */}
                {t.assigneeId === user.id ? (
                  <PunchButtons taskId={t.id} status={t.status}>
                    <TaskMeta assignee={t.assignee?.githubLogin} minutes={totalWorkMinutes(t.timeEntries, now)} />
                  </PunchButtons>
                ) : (
                  <span className="ml-auto flex shrink-0 items-center gap-3">
                    <TaskMeta assignee={t.assignee?.githubLogin} minutes={totalWorkMinutes(t.timeEntries, now)} />
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold">メンバー（{project.members.length}人）</h2>
        <ul className="flex flex-col gap-3">
          {project.members.map((m) => (
            <li key={m.userId} className="flex items-center gap-3">
              {m.user.avatarUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={m.user.avatarUrl} alt="" width={32} height={32} className="rounded-full" />
              )}
              <span className="flex flex-1 flex-col">
                <span className="text-sm font-medium">{m.user.name ?? m.user.githubLogin}</span>
                <span className="text-xs text-zinc-500">@{m.user.githubLogin}</span>
              </span>
              <RoleBadge role={m.role} />
            </li>
          ))}
        </ul>
      </section>

      {isLeader && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">メンバーを追加する</h2>
          <p className="text-sm text-zinc-500">
            GitHubのユーザー名で追加します。追加された人は、GitHubでログインするとこのプロジェクトが見えるようになります。
          </p>
          <AddMemberForm projectId={project.id} />
        </section>
      )}
    </>
  );
}

/** タスク行の右側に出す担当者と作業時間 */
function TaskMeta({ assignee, minutes }: { assignee: string | undefined; minutes: number }) {
  return (
    <>
      <span className="whitespace-nowrap text-xs text-zinc-500">{assignee ? `@${assignee}` : "担当なし"}</span>
      <span className="w-16 whitespace-nowrap text-right text-xs tabular-nums text-zinc-500">
        {formatMinutes(minutes)}
      </span>
    </>
  );
}
