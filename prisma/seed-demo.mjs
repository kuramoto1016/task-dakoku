// デモデータを入れる。
//   npm run seed:demo                     （リーダーは kuramoto1016）
//   npm run seed:demo -- <GitHubユーザー名>  （リーダーを変える場合）
//
// - 日付は実行した日（日本時間）を基準に作るので、いつ流しても「遅れあり・順調・判定できない」がそろう
// - デモ用プロジェクトは固定のIDで作り、流し直すとそのプロジェクトだけを消して作り直す（他のプロジェクトには触れない）
// - メンバーは架空のユーザー。githubId を "demo-..." にして、実在のGitHubユーザー（数字のID）と混ざらないようにする
// - リーダーは、一度GitHubでログインしたことのあるユーザーでなければならない
// - Issue #9・#10 はわざと入れない。デモで「Issueを取り込む」を押すと新規2件として入る
//
// 注意：ローカルと本番は同じDBなので、流すと公開URLにもそのまま出る。
import { PrismaClient } from "@prisma/client";

const DEMO_PROJECT_ID = "demo-project";
const DEMO_PROJECT_NAME = "デモ：タスク打刻アプリの開発";
const REPO = { owner: "kuramoto1016", name: "task-dakoku" };
const leaderLogin = process.argv[2] ?? "kuramoto1016";

const MEMBERS = [
  { key: "sato", githubId: "demo-sato", githubLogin: "demo-sato", name: "佐藤（デモ）" },
  { key: "suzuki", githubId: "demo-suzuki", githubLogin: "demo-suzuki", name: "鈴木（デモ）" },
  { key: "tanaka", githubId: "demo-tanaka", githubLogin: "demo-tanaka", name: "田中（デモ）" },
];

const prisma = new PrismaClient();

// ---- 日付（日本時間） ----
const now = new Date();
const todayJst = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(now);

/** 今日から offset 日ずらした日付（@db.Date 用：UTCの0時） */
function day(offset) {
  const d = new Date(`${todayJst}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d;
}
/** 今日から offset 日ずらした日の、日本時間 hh:mm の時刻 */
function at(offset, hhmm) {
  const ymd = day(offset).toISOString().slice(0, 10);
  return new Date(`${ymd}T${hhmm}:00+09:00`);
}
const minutesAgo = (m) => new Date(now.getTime() - m * 60_000);
const hours = (h) => Math.round(h * 60);

async function main() {
  const leader = await prisma.user.findFirst({ where: { githubLogin: leaderLogin } });
  if (!leader) {
    throw new Error(
      `リーダーにする ${leaderLogin} がDBにいません。先に公開URLかローカルでGitHubログインしてください。`,
    );
  }

  // 架空のメンバー（流し直しても同じ行を使う）
  const users = { leader };
  for (const m of MEMBERS) {
    users[m.key] = await prisma.user.upsert({
      where: { githubId: m.githubId },
      update: { githubLogin: m.githubLogin, name: m.name },
      create: { githubId: m.githubId, githubLogin: m.githubLogin, name: m.name },
    });
  }

  // 前回のデモ用プロジェクトを消す。TimeEntry はタスクの削除を止める（Restrict）ので先に消す
  await prisma.$transaction([
    prisma.timeEntry.deleteMany({ where: { task: { projectId: DEMO_PROJECT_ID } } }),
    prisma.project.deleteMany({ where: { id: DEMO_PROJECT_ID } }),
  ]);

  await prisma.project.create({
    data: {
      id: DEMO_PROJECT_ID,
      name: DEMO_PROJECT_NAME,
      repoOwner: REPO.owner,
      repoName: REPO.name,
      members: {
        create: [
          { userId: leader.id, role: "LEADER" },
          ...MEMBERS.map((m) => ({ userId: users[m.key].id, role: "MEMBER" })),
        ],
      },
    },
  });

  // 期待する遅れの判定は、seed を流した日を基準にしたもの
  const tasks = [
    {
      // 順調：期限内に、見積もり内で完了
      no: 1, title: "DBを用意してマイグレーションする", who: "sato", status: "DONE",
      start: -6, due: -5, estimate: hours(2), completedAt: at(-6, "16:30"),
      entries: [[at(-6, "13:00"), at(-6, "14:30")]],
    },
    {
      // 遅れあり（見積もり超過）：期限内に完了したが、見積もり2時間に対して3時間かかった
      no: 2, title: "GitHubログインを作る", who: "suzuki", status: "DONE",
      start: -5, due: -4, estimate: hours(2), completedAt: at(-4, "17:00"),
      entries: [[at(-5, "15:00"), at(-5, "16:00")], [at(-4, "13:00"), at(-4, "15:00")]],
    },
    {
      // 遅れあり（期限超過）：期限を一度延ばしたが、それも過ぎて中断のまま
      no: 3, title: "Vercelに公開する", who: "tanaka", status: "PAUSED",
      start: -4, due: -2, estimate: hours(3),
      entries: [[at(-4, "14:00"), at(-4, "15:00")], [at(-3, "14:00"), at(-3, "15:00")]],
      changes: [{ field: "dueDate", old: -3, new: -2, by: "leader", at: at(-3, "18:00") }],
    },
    {
      // 順調：作業中（40分前に着手）
      no: 4, title: "プロジェクト作成とメンバー追加を作る", who: "sato", status: "IN_PROGRESS",
      start: -1, due: 2, estimate: hours(4),
      entries: [[at(-1, "13:00"), at(-1, "14:00")], [minutesAgo(40), null]],
    },
    {
      // 順調：リーダーが自分で打刻して見せる用（未着手）
      no: 5, title: "Issueの取り込みを作る", who: "leader", status: "TODO",
      start: 0, due: 1, estimate: hours(2), entries: [],
    },
    {
      // 遅れあり（見積もり超過・今日）：見積もり1時間に対し、昨日50分＋今30分作業中
      no: 6, title: "タスクの打刻を作る", who: "tanaka", status: "IN_PROGRESS",
      start: -2, due: 3, estimate: hours(1),
      entries: [[at(-1, "15:00"), at(-1, "15:50")], [minutesAgo(30), null]],
    },
    {
      // 判定できない：期限も見積もりもない
      no: 7, title: "リーダー画面と遅れの起点を作る", who: "suzuki", status: "TODO", entries: [],
    },
    {
      // 判定できない：担当も期限も見積もりもない。WBSの変更で設定して見せる用
      no: 8, title: "WBSの変更を作る", who: null, status: "TODO", entries: [],
    },
  ];

  for (const t of tasks) {
    const task = await prisma.task.create({
      data: {
        projectId: DEMO_PROJECT_ID,
        issueNumber: t.no,
        title: t.title,
        status: t.status,
        assigneeId: t.who ? users[t.who].id : null,
        startDate: t.start === undefined ? null : day(t.start),
        dueDate: t.due === undefined ? null : day(t.due),
        estimateMinutes: t.estimate ?? null,
        completedAt: t.completedAt ?? null,
        sortOrder: t.no,
      },
    });
    if (t.entries.length > 0) {
      await prisma.timeEntry.createMany({
        data: t.entries.map(([startedAt, endedAt]) => ({
          taskId: task.id,
          userId: users[t.who].id,
          startedAt,
          endedAt,
        })),
      });
    }
    for (const c of t.changes ?? []) {
      await prisma.taskChange.create({
        data: {
          taskId: task.id,
          changedById: users[c.by].id,
          field: c.field,
          oldValue: day(c.old).toISOString().slice(0, 10),
          newValue: day(c.new).toISOString().slice(0, 10),
          createdAt: c.at,
        },
      });
    }
  }

  console.log(`デモデータを入れました（基準日 ${todayJst}、日本時間）`);
  console.log(`  プロジェクト：${DEMO_PROJECT_NAME}（/projects/${DEMO_PROJECT_ID}）`);
  console.log(`  リーダー：@${leader.githubLogin}、メンバー：${MEMBERS.map((m) => "@" + m.githubLogin).join("、")}`);
  console.log(`  タスク：Issue #1〜#8（#9・#10 はデモで取り込む）`);
}

try {
  await main();
} catch (e) {
  // 例外のメッセージだけを出す（接続文字列などを出さないため）
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
