import { toJstDate } from "@/lib/delay";

/**
 * ガントチャート（サーバー側で描く。ライブラリは使わない）。
 * - 予定：開始日〜期限の棒。期限だけなら、その日に ◆ を付ける
 * - 実績：打刻した日（日本時間）を、予定の棒の下に小さなブロックで出す
 */

export type GanttRow = {
  id: string;
  no: string;
  label: string;
  /** GitHubのIssueのURL（Issueから取り込んでいないタスクは null） */
  href: string | null;
  depth: number;
  /** "YYYY-MM-DD" */
  start: string | null;
  due: string | null;
  entries: { startedAt: Date; endedAt: Date | null }[];
  tone: "normal" | "delayed" | "done";
};

/** 表示する日数の上限（長すぎると画面が使いにくくなるため） */
const MAX_DAYS = 120;
const DAY_MS = 86_400_000;
const WEEKDAY = ["日", "月", "火", "水", "木", "金", "土"];

const toDate = (ymd: string) => new Date(`${ymd}T00:00:00Z`);
const toYmd = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (ymd: string, n: number) => toYmd(new Date(toDate(ymd).getTime() + n * DAY_MS));
const diffDays = (a: string, b: string) => Math.round((toDate(b).getTime() - toDate(a).getTime()) / DAY_MS);

/** 打刻した日（日本時間）の一覧。日付をまたぐ打刻は、またいだ日をすべて含める */
function workedDays(entries: GanttRow["entries"], now: Date): Set<string> {
  const days = new Set<string>();
  for (const e of entries) {
    const from = toJstDate(e.startedAt);
    const to = toJstDate(e.endedAt ?? now);
    for (let d = from, i = 0; d <= to && i < 366; d = addDays(d, 1), i++) days.add(d);
  }
  return days;
}

const BAR: Record<GanttRow["tone"], string> = {
  normal: "bg-blue-500/80",
  delayed: "bg-red-500/85",
  done: "bg-green-600/75",
};
const MARK: Record<GanttRow["tone"], string> = {
  normal: "text-blue-500",
  delayed: "text-red-500",
  done: "text-green-600",
};

export function GanttChart({ rows, now }: { rows: GanttRow[]; now: Date }) {
  const today = toJstDate(now);
  const worked = new Map(rows.map((r) => [r.id, workedDays(r.entries, now)]));

  // 表示する期間：予定・実績・今日をすべて含め、前後に1日ずつ余白をとる
  const all = [today];
  for (const r of rows) {
    if (r.start) all.push(r.start);
    if (r.due) all.push(r.due);
    all.push(...(worked.get(r.id) ?? []));
  }
  all.sort();
  const first = addDays(all[0], -1);
  const fullDays = diffDays(first, addDays(all[all.length - 1], 1)) + 1;
  const dayCount = Math.min(fullDays, MAX_DAYS);
  const days = Array.from({ length: dayCount }, (_, i) => addDays(first, i));
  const last = days[days.length - 1];
  const indexOf = (ymd: string) => diffDays(first, ymd);

  const hasPlan = rows.some((r) => r.start || r.due);
  // 日数が少ないときは横幅いっぱいに広げ、多いときは1日あたり1.75remで横スクロールにする
  const columns = `repeat(${dayCount}, minmax(1.75rem, 1fr))`;
  const dayClass = (d: string) => {
    const w = toDate(d).getUTCDay();
    if (d === today) return "bg-amber-100 dark:bg-amber-900/40";
    if (w === 0 || w === 6) return "bg-zinc-100 dark:bg-zinc-900";
    return "";
  };

  return (
    <div className="flex flex-col gap-3">
      <Legend />
      {!hasPlan && (
        <p className="text-sm text-zinc-500">
          開始日・期限が入っているタスクがありません。上の表の「変更」から入れると、予定の棒が表示されます。
        </p>
      )}
      {fullDays > MAX_DAYS && (
        <p className="text-xs text-zinc-500">
          期間が長いため、{first}から{MAX_DAYS}日分（{last}まで）だけ表示しています。
        </p>
      )}
      {/* 横に長いので、この枠の中だけ横スクロールする。タスク名の列は左に固定する */}
      <div className="overflow-x-auto rounded-md border border-zinc-300 dark:border-zinc-700">
        <div className="w-max min-w-full text-xs">
          {/* 見出し：日付と曜日 */}
          <div className="flex border-b border-zinc-300 bg-zinc-200 dark:border-zinc-700 dark:bg-zinc-800">
            <div className="sticky left-0 z-20 w-56 shrink-0 border-r border-zinc-300 bg-zinc-200 px-3 py-1 font-semibold text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
              タスク
            </div>
            <div className="grid flex-1" style={{ gridTemplateColumns: columns }}>
              {days.map((d, i) => {
                const date = toDate(d);
                const showMonth = i === 0 || date.getUTCDate() === 1;
                const w = date.getUTCDay();
                return (
                  <div
                    key={d}
                    className={`flex flex-col items-center border-r border-zinc-300 py-1 leading-tight dark:border-zinc-700 ${
                      d === today ? "bg-amber-200 font-bold text-amber-900 dark:bg-amber-800 dark:text-amber-100" : ""
                    }`}
                  >
                    <span className="h-3 text-[10px] text-zinc-500">{showMonth ? `${date.getUTCMonth() + 1}月` : ""}</span>
                    <span className="tabular-nums">{date.getUTCDate()}</span>
                    <span
                      className={`text-[10px] ${w === 0 ? "text-red-500" : w === 6 ? "text-blue-500" : "text-zinc-500"}`}
                    >
                      {WEEKDAY[w]}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* タスクごとの行 */}
          {rows.map((r) => {
            const startIdx = r.start ? indexOf(r.start) : null;
            const dueIdx = r.due ? indexOf(r.due) : null;
            // 予定の棒：開始日と期限の両方があるときだけ。表示範囲からはみ出す分は切る
            const bar =
              startIdx !== null && dueIdx !== null && dueIdx >= 0 && startIdx < dayCount
                ? { from: Math.max(startIdx, 0), to: Math.min(dueIdx, dayCount - 1) }
                : null;
            // どちらか片方だけなら、その日に ◆ を付ける
            const markIdx = bar ? null : (dueIdx ?? startIdx);
            return (
              <div key={r.id} className="flex border-b border-zinc-200 last:border-0 dark:border-zinc-800">
                <div
                  className="sticky left-0 z-20 flex w-56 shrink-0 items-center gap-1 truncate border-r border-zinc-300 bg-white px-3 dark:border-zinc-700 dark:bg-zinc-950"
                  title={r.label}
                >
                  <span className="shrink-0 tabular-nums text-zinc-500">{r.no}</span>
                  {r.href ? (
                    <a
                      href={r.href}
                      target="_blank"
                      rel="noreferrer"
                      className="truncate hover:text-blue-600 hover:underline dark:hover:text-blue-400"
                      style={{ paddingLeft: `${Math.min(r.depth, 4) * 0.75}rem` }}
                    >
                      {r.label}
                    </a>
                  ) : (
                    <span className="truncate" style={{ paddingLeft: `${Math.min(r.depth, 4) * 0.75}rem` }}>
                      {r.label}
                    </span>
                  )}
                </div>
                <div
                  className="grid flex-1"
                  style={{ gridTemplateColumns: columns, gridTemplateRows: "1.25rem 0.75rem" }}
                >
                  {/* 背景：土日と今日の色、日ごとの区切り線 */}
                  {days.map((d, i) => (
                    <div
                      key={d}
                      className={`border-r border-zinc-200 dark:border-zinc-800 ${dayClass(d)}`}
                      style={{ gridColumn: i + 1, gridRow: "1 / span 2" }}
                    />
                  ))}
                  {/* 予定 */}
                  {bar && (
                    <div
                      className={`relative z-10 mx-0.5 mt-1 rounded ${BAR[r.tone]}`}
                      style={{ gridColumn: `${bar.from + 1} / ${bar.to + 2}`, gridRow: 1 }}
                      title={`予定：${r.start} 〜 ${r.due}`}
                    />
                  )}
                  {markIdx !== null && markIdx >= 0 && markIdx < dayCount && (
                    <div
                      className={`relative z-10 flex items-center justify-center text-sm leading-none ${MARK[r.tone]}`}
                      style={{ gridColumn: markIdx + 1, gridRow: 1 }}
                      title={r.due ? `期限：${r.due}（開始日なし）` : `開始日：${r.start}（期限なし）`}
                    >
                      ◆
                    </div>
                  )}
                  {/* 実績：打刻した日 */}
                  {[...(worked.get(r.id) ?? [])].map((d) => {
                    const i = indexOf(d);
                    if (i < 0 || i >= dayCount) return null;
                    return (
                      <div
                        key={d}
                        className="relative z-10 mx-1 mb-1 rounded-sm bg-zinc-700 dark:bg-zinc-200"
                        style={{ gridColumn: i + 1, gridRow: 2 }}
                        title={`打刻した日：${d}`}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Legend() {
  const item = "flex items-center gap-1.5";
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-600 dark:text-zinc-400">
      <span className={item}>
        <span className={`inline-block h-2.5 w-6 rounded ${BAR.normal}`} />
        予定（開始日〜期限）
      </span>
      <span className={item}>
        <span className={`inline-block h-2.5 w-6 rounded ${BAR.delayed}`} />
        遅れている
      </span>
      <span className={item}>
        <span className={`inline-block h-2.5 w-6 rounded ${BAR.done}`} />
        完了
      </span>
      <span className={item}>
        <span className="text-blue-500">◆</span>
        期限だけ（開始日なし）
      </span>
      <span className={item}>
        <span className="inline-block h-1.5 w-3 rounded-sm bg-zinc-700 dark:bg-zinc-200" />
        実績（打刻した日）
      </span>
      <span className={item}>
        <span className="inline-block h-3 w-3 rounded-sm bg-amber-200 dark:bg-amber-800" />
        今日
      </span>
    </div>
  );
}
