import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { DelayBadge } from "@/components/delay-badge";
import { IssueTitle, issueUrl } from "@/components/issue-title";
import { StatusBadge } from "@/components/status-badge";
import { getCurrentUser } from "@/lib/auth";
import { getMembership } from "@/lib/authz";
import { computeDelay, dateOnly, formatJpDate } from "@/lib/delay";
import { prisma } from "@/lib/prisma";
import { formatMinutes, totalWorkMinutes } from "@/lib/time";
import { GanttChart } from "./gantt-chart";
import { TaskEditForm, type Option } from "./task-edit-form";
import { WbsRow } from "./wbs-row";

export default function WbsPage({ params }: PageProps<"/projects/[id]/wbs">) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 py-12">
      {/* params とセッションはリクエストごとに決まるので Suspense の中で読む */}
      <Suspense fallback={<p className="text-sm text-zinc-500">読み込み中…</p>}>
        <WbsView params={params} />
      </Suspense>
    </main>
  );
}

const FIELD_LABEL: Record<string, string> = {
  dueDate: "期限",
  assigneeId: "担当",
  estimateMinutes: "見積もり",
};

const JST_DATETIME = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** 表の列の数（最後の「変更」の列を含む）。変更フォームの行はこの数だけ横に広げる */
const COLUMNS = 9;

async function WbsView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect("/");

  // WBSの変更はリーダーだけ。メンバーには画面があることも見せない
  const membership = await getMembership(id, user.id);
  if (!membership || membership.role !== "LEADER") notFound();

  const project = await prisma.project.findUnique({
    where: { id },
    include: {
      members: {
        include: { user: { select: { id: true, githubLogin: true } } },
        orderBy: { user: { githubLogin: "asc" } },
      },
      tasks: {
        include: {
          assignee: { select: { githubLogin: true } },
          timeEntries: { select: { startedAt: true, endedAt: true } },
        },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      },
    },
  });
  if (!project) notFound();

  const history = await prisma.taskChange.findMany({
    where: { task: { projectId: id } },
    include: {
      task: { select: { title: true, issueNumber: true } },
      changedBy: { select: { githubLogin: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  // 担当の履歴は userId で残っているので、表示用にユーザー名を引く（メンバーを外れた人も含める）
  const userIds = history
    .filter((h) => h.field === "assigneeId")
    .flatMap((h) => [h.oldValue, h.newValue])
    .filter((v): v is string => v !== null);
  const users = await prisma.user.findMany({
    where: { id: { in: [...new Set(userIds)] } },
    select: { id: true, githubLogin: true },
  });
  const loginOf = new Map(users.map((u) => [u.id, u.githubLogin]));

  const formatValue = (field: string, v: string | null) => {
    if (v === null) return field === "assigneeId" ? "担当なし" : "なし";
    if (field === "dueDate") return formatJpDate(v);
    if (field === "estimateMinutes") return formatMinutes(Number(v));
    if (field === "assigneeId") return `@${loginOf.get(v) ?? "（不明なユーザー）"}`;
    return v;
  };

  // 親子関係で並べ、WBS番号（1, 1.1, 1.1.1 …）を振る。
  // 親が見つからないタスクはいちばん上の階層に出す。ループしていても止まる
  type T = (typeof project.tasks)[number];
  const ids = new Set(project.tasks.map((t) => t.id));
  const childrenOf = new Map<string | null, T[]>();
  for (const t of project.tasks) {
    const key = t.parentId && ids.has(t.parentId) ? t.parentId : null;
    childrenOf.set(key, [...(childrenOf.get(key) ?? []), t]);
  }
  const rows: { task: T; depth: number; no: string; hasChildren: boolean }[] = [];
  const visited = new Set<string>();
  const walk = (parentId: string | null, depth: number, prefix: string) => {
    let i = 0;
    for (const t of childrenOf.get(parentId) ?? []) {
      if (visited.has(t.id)) continue;
      visited.add(t.id);
      const no = prefix ? `${prefix}.${++i}` : String(++i);
      rows.push({ task: t, depth, no, hasChildren: (childrenOf.get(t.id) ?? []).length > 0 });
      walk(t.id, depth + 1, no);
    }
  };
  walk(null, 0, "");
  let extra = rows.filter((r) => r.depth === 0).length;
  for (const t of project.tasks) {
    if (!visited.has(t.id)) rows.push({ task: t, depth: 0, no: String(++extra), hasChildren: false });
  }

  // 親の候補：自分自身と自分の子孫を除く（ループを防ぐ。サーバー側でも確かめる）
  const descendantsOf = (taskId: string) => {
    const out = new Set<string>([taskId]);
    const stack = [taskId];
    while (stack.length > 0) {
      for (const c of childrenOf.get(stack.pop()!) ?? []) {
        if (!out.has(c.id)) {
          out.add(c.id);
          stack.push(c.id);
        }
      }
    }
    return out;
  };
  const noOf = new Map(rows.map((r) => [r.task.id, r.no]));
  const label = (t: T) => `${noOf.get(t.id)}　${t.issueNumber !== null ? `#${t.issueNumber} ` : ""}${t.title}`;
  const memberOptions: Option[] = project.members.map((m) => ({
    id: m.user.id,
    label: `@${m.user.githubLogin}`,
  }));
  const now = new Date();

  // すべてのセルを罫線で区切る（Excel の WBS 表のように見せる）
  const table =
    "w-full border-collapse text-sm [&_td]:border [&_th]:border [&_td]:border-zinc-300 [&_th]:border-zinc-300 dark:[&_td]:border-zinc-700 dark:[&_th]:border-zinc-700";
  const th = "whitespace-nowrap px-3 py-2 text-left text-xs font-semibold text-zinc-700 dark:text-zinc-200";
  const td = "whitespace-nowrap px-3 py-2";

  return (
    <>
      <header className="flex flex-col gap-2">
        <Link href={`/projects/${project.id}`} className="text-sm text-zinc-500 hover:underline">
          ← {project.name}
        </Link>
        <h1 className="text-2xl font-bold">WBSの変更</h1>
        <p className="text-sm text-zinc-500">
          親子関係・開始日・期限・担当・見積もりを変更できます。期限・担当・見積もりの変更は、下の変更履歴に残ります。
        </p>
      </header>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">WBS（{rows.length}件）</h2>
        {rows.length === 0 ? (
          <p className="text-sm text-zinc-500">タスクはまだありません。GitHubのIssueを取り込んでください。</p>
        ) : (
          // 狭い画面では表を横にスクロールする
          <div className="overflow-x-auto">
            <table className={table}>
              <thead className="bg-zinc-200 dark:bg-zinc-800">
                <tr>
                  <th className={th}>No.</th>
                  <th className={th}>タスク</th>
                  <th className={th}>状態</th>
                  <th className={th}>担当</th>
                  <th className={th}>開始日</th>
                  <th className={th}>期限</th>
                  <th className={`${th} text-right`}>作業／見積もり</th>
                  <th className={th}>遅れ</th>
                  <th className={th}>
                    <span className="sr-only">操作</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ task: t, depth, no, hasChildren }) => {
                  const excluded = descendantsOf(t.id);
                  const minutes = totalWorkMinutes(t.timeEntries, now);
                  const over = t.estimateMinutes !== null && minutes > t.estimateMinutes;
                  return (
                    <WbsRow
                      key={t.id}
                      colSpan={COLUMNS}
                      highlight={hasChildren}
                      cells={
                        <>
                          <td className={`${td} tabular-nums text-zinc-500`}>{no}</td>
                          <td className="min-w-64 px-3 py-2">
                            <span
                              className={`flex items-baseline gap-1 ${hasChildren ? "font-semibold" : ""}`}
                              // 階層の深さに応じて字下げする（深くなりすぎないよう上限をつける）
                              style={{ paddingLeft: `${Math.min(depth, 6) * 1.25}rem` }}
                            >
                              {depth > 0 && <span className="text-zinc-400">└</span>}
                              <IssueTitle
                                owner={project.repoOwner}
                                repo={project.repoName}
                                issueNumber={t.issueNumber}
                                title={t.title}
                              />
                            </span>
                          </td>
                          <td className={td}>
                            <StatusBadge status={t.status} />
                          </td>
                          <td className={`${td} text-xs text-zinc-600 dark:text-zinc-400`}>
                            {t.assignee ? `@${t.assignee.githubLogin}` : <span className="text-zinc-400">担当なし</span>}
                          </td>
                          <td className={`${td} text-xs tabular-nums`}>
                            {t.startDate ? (
                              formatJpDate(dateOnly(t.startDate))
                            ) : (
                              <span className="text-zinc-400">なし</span>
                            )}
                          </td>
                          <td className={`${td} text-xs tabular-nums`}>
                            {t.dueDate ? formatJpDate(dateOnly(t.dueDate)) : <span className="text-zinc-400">なし</span>}
                          </td>
                          <td className={`${td} text-right text-xs tabular-nums`}>
                            <span className={over ? "font-semibold text-red-700 dark:text-red-400" : ""}>
                              {formatMinutes(minutes)}
                            </span>
                            <span className="text-zinc-400">／</span>
                            {t.estimateMinutes !== null ? (
                              formatMinutes(t.estimateMinutes)
                            ) : (
                              <span className="text-zinc-400">なし</span>
                            )}
                          </td>
                          <td className={td}>
                            <DelayBadge result={computeDelay(t, now)} />
                          </td>
                        </>
                      }
                      form={
                        <TaskEditForm
                          // 保存後に最新の値で作り直す
                          key={t.updatedAt.toISOString()}
                          taskId={t.id}
                          defaults={{
                            parentId: t.parentId ?? "",
                            assigneeId: t.assigneeId ?? "",
                            startDate: t.startDate ? dateOnly(t.startDate) : "",
                            dueDate: t.dueDate ? dateOnly(t.dueDate) : "",
                            estimateHours:
                              t.estimateMinutes !== null
                                ? String(Math.round((t.estimateMinutes / 60) * 100) / 100)
                                : "",
                          }}
                          parentOptions={rows
                            .filter((r) => !excluded.has(r.task.id))
                            .map((r) => ({ id: r.task.id, label: label(r.task) }))}
                          memberOptions={memberOptions}
                        />
                      }
                    />
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {rows.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">ガントチャート（予定と実績）</h2>
          <GanttChart
            now={now}
            rows={rows.map(({ task: t, depth, no }) => ({
              id: t.id,
              no,
              label: `${t.issueNumber !== null ? `#${t.issueNumber} ` : ""}${t.title}`,
              href: issueUrl(project.repoOwner, project.repoName, t.issueNumber),
              depth,
              start: t.startDate ? dateOnly(t.startDate) : null,
              due: t.dueDate ? dateOnly(t.dueDate) : null,
              entries: t.timeEntries,
              tone: t.status === "DONE" ? "done" : computeDelay(t, now).kind === "delayed" ? "delayed" : "normal",
            }))}
          />
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">変更履歴（新しい順、最大50件）</h2>
        {history.length === 0 ? (
          <p className="text-sm text-zinc-500">まだ変更はありません。</p>
        ) : (
          <div className="overflow-x-auto">
            <table className={table}>
              <thead className="bg-zinc-200 dark:bg-zinc-800">
                <tr>
                  <th className={th}>日時</th>
                  <th className={th}>変更した人</th>
                  <th className={th}>タスク</th>
                  <th className={th}>項目</th>
                  <th className={th}>変更前 → 変更後</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id} className="border-b border-zinc-200 last:border-0 dark:border-zinc-800">
                    <td className={`${td} text-xs tabular-nums text-zinc-500`}>{JST_DATETIME.format(h.createdAt)}</td>
                    <td className={`${td} text-xs text-zinc-500`}>@{h.changedBy.githubLogin}</td>
                    <td className="min-w-48 px-3 py-2">
                      <IssueTitle
                        owner={project.repoOwner}
                        repo={project.repoName}
                        issueNumber={h.task.issueNumber}
                        title={h.task.title}
                      />
                    </td>
                    <td className={td}>{FIELD_LABEL[h.field] ?? h.field}</td>
                    <td className={td}>
                      <span className="text-zinc-500">{formatValue(h.field, h.oldValue)}</span>
                      <span className="mx-1 text-zinc-400">→</span>
                      <strong>{formatValue(h.field, h.newValue)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
