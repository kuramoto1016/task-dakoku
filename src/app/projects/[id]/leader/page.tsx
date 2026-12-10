import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { DelayBadge } from "@/components/delay-badge";
import { IssueTitle } from "@/components/issue-title";
import { StatusBadge } from "@/components/status-badge";
import { getCurrentUser } from "@/lib/auth";
import { getMembership } from "@/lib/authz";
import { computeDelay, dateOnly, formatJpDate, type DelayResult } from "@/lib/delay";
import { prisma } from "@/lib/prisma";
import { formatMinutes, totalWorkMinutes } from "@/lib/time";

export default function LeaderPage({ params }: PageProps<"/projects/[id]/leader">) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-12">
      {/* params とセッションはリクエストごとに決まるので Suspense の中で読む */}
      <Suspense fallback={<p className="text-sm text-zinc-500">読み込み中…</p>}>
        <LeaderView params={params} />
      </Suspense>
    </main>
  );
}

async function LeaderView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect("/");

  // 全員の作業時間と遅れはリーダーだけが見られる。メンバーには画面があることも見せない
  const membership = await getMembership(id, user.id);
  if (!membership || membership.role !== "LEADER") notFound();

  const project = await prisma.project.findUnique({
    where: { id },
    include: {
      members: {
        include: { user: { select: { id: true, githubLogin: true, name: true, avatarUrl: true } } },
        orderBy: [{ role: "asc" }, { user: { githubLogin: "asc" } }],
      },
      tasks: {
        include: {
          assignee: { select: { githubLogin: true } },
          timeEntries: { select: { userId: true, startedAt: true, endedAt: true } },
        },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      },
    },
  });
  if (!project) notFound();

  const now = new Date();
  // 遅れの起点は保存せず、表示のたびに計算する
  const rows = project.tasks.map((t) => ({
    task: t,
    minutes: totalWorkMinutes(t.timeEntries, now),
    delay: computeDelay(t, now),
  }));
  // 遅れているタスクを起点の早い順に先頭へ
  const order = (d: DelayResult) => (d.kind === "delayed" ? 0 : d.kind === "onTrack" ? 1 : 2);
  rows.sort(
    (a, b) =>
      order(a.delay) - order(b.delay) ||
      (a.delay.kind === "delayed" && b.delay.kind === "delayed"
        ? a.delay.origin.localeCompare(b.delay.origin)
        : 0),
  );

  const delayed = rows.filter((r) => r.delay.kind === "delayed").length;
  const onTrack = rows.filter((r) => r.delay.kind === "onTrack").length;
  const unknown = rows.filter((r) => r.delay.kind === "unknown").length;

  const memberStats = project.members.map((m) => {
    const entries = project.tasks.flatMap((t) =>
      t.timeEntries.filter((e) => e.userId === m.userId).map((e) => ({ ...e, task: t })),
    );
    const mine = project.tasks.filter((t) => t.assigneeId === m.userId);
    return {
      member: m,
      minutes: totalWorkMinutes(entries, now),
      activeTask: entries.find((e) => e.endedAt === null)?.task ?? null,
      done: mine.filter((t) => t.status === "DONE").length,
      assigned: mine.length,
    };
  });

  return (
    <>
      <header className="flex flex-col gap-2">
        <Link href={`/projects/${project.id}`} className="text-sm text-zinc-500 hover:underline">
          ← {project.name}
        </Link>
        <h1 className="text-2xl font-bold">リーダー画面</h1>
        <p className="text-sm text-zinc-500">
          全員の作業時間と、タスクごとの遅れの起点です。遅れの起点は「期限の翌日になっても未完了」と
          「累計の作業時間が見積もりを超えた」のうち早いほうの日（日本時間）です。
        </p>
      </header>

      <section className="grid grid-cols-3 gap-3">
        <Stat label="遅れ" value={delayed} className="text-red-700 dark:text-red-400" />
        <Stat label="順調" value={onTrack} className="text-green-700 dark:text-green-400" />
        <Stat label="判定できない" value={unknown} className="text-zinc-500" />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">メンバーの作業時間</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-zinc-500">
              <tr className="border-b border-zinc-200 dark:border-zinc-800">
                <th className="py-2 pr-3 font-normal">メンバー</th>
                <th className="py-2 pr-3 text-right font-normal">累計の作業時間</th>
                <th className="py-2 pr-3 text-right font-normal">担当タスク（完了／全体）</th>
                <th className="py-2 font-normal">いま作業中</th>
              </tr>
            </thead>
            <tbody>
              {memberStats.map((s) => (
                <tr key={s.member.userId} className="border-b border-zinc-100 dark:border-zinc-900">
                  <td className="py-2 pr-3">
                    {s.member.user.name ?? s.member.user.githubLogin}
                    <span className="ml-1 text-xs text-zinc-500">@{s.member.user.githubLogin}</span>
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">{formatMinutes(s.minutes)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {s.done}／{s.assigned}
                  </td>
                  <td className="py-2 text-xs">
                    {s.activeTask ? (
                      <IssueTitle
                        owner={project.repoOwner}
                        repo={project.repoName}
                        issueNumber={s.activeTask.issueNumber}
                        title={s.activeTask.title}
                        className="text-blue-700 dark:text-blue-400"
                      />
                    ) : (
                      <span className="text-zinc-500">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">タスクと遅れの起点（{rows.length}件）</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-zinc-500">
              <tr className="border-b border-zinc-200 dark:border-zinc-800">
                <th className="py-2 pr-3 font-normal">タスク</th>
                <th className="py-2 pr-3 font-normal">担当</th>
                <th className="py-2 pr-3 font-normal">状態</th>
                <th className="py-2 pr-3 font-normal">期限</th>
                <th className="py-2 pr-3 text-right font-normal">作業／見積もり</th>
                <th className="py-2 font-normal">遅れの起点</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ task: t, minutes, delay }) => (
                <tr key={t.id} className="border-b border-zinc-100 align-top dark:border-zinc-900">
                  <td className="py-2 pr-3">
                    <IssueTitle
                      owner={project.repoOwner}
                      repo={project.repoName}
                      issueNumber={t.issueNumber}
                      title={t.title}
                    />
                  </td>
                  <td className="py-2 pr-3 text-xs text-zinc-500">
                    {t.assignee ? `@${t.assignee.githubLogin}` : "担当なし"}
                  </td>
                  <td className="py-2 pr-3">
                    <StatusBadge status={t.status} />
                  </td>
                  <td className="py-2 pr-3 text-xs tabular-nums">
                    {t.dueDate ? formatJpDate(dateOnly(t.dueDate)) : "—"}
                  </td>
                  <td className="py-2 pr-3 text-right text-xs tabular-nums">
                    {formatMinutes(minutes)}／
                    {t.estimateMinutes !== null ? formatMinutes(t.estimateMinutes) : "—"}
                  </td>
                  <td className="py-2">
                    <DelayBadge result={delay} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function Stat({ label, value, className }: { label: string; value: number; className: string }) {
  return (
    <div className="rounded-md border border-zinc-200 px-4 py-3 dark:border-zinc-800">
      <div className="text-xs text-zinc-500">{label}</div>
      <div className={`text-2xl font-bold tabular-nums ${className}`}>{value}</div>
    </div>
  );
}
