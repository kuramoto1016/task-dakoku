/**
 * 遅れの起点の計算（AIは使わない）。結果は保存せず、表示のたびに計算する。
 *
 * 遅れの起点は、次の2つのうち早いほうの日（日本時間）。
 *  1. 期限の翌日になっても完了していなかった場合の、その日（＝期限の翌日）
 *  2. 累計の作業時間が見積もりを超えた日
 * どちらも起きていなければ「順調」、期限も見積もりもなければ「判定できない」。
 */

export type DelayInput = {
  /** 期限（@db.Date。UTCの0時で、その日付を表す） */
  dueDate: Date | null;
  estimateMinutes: number | null;
  status: "TODO" | "IN_PROGRESS" | "PAUSED" | "DONE";
  completedAt: Date | null;
  timeEntries: { startedAt: Date; endedAt: Date | null }[];
};

export type DelayReason = "overdue" | "overEstimate";

export type DelayResult =
  | { kind: "delayed"; origin: string; reasons: DelayReason[] }
  | { kind: "onTrack" }
  | { kind: "unknown" };

const JST_DATE = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** 時刻を日本時間の日付 "YYYY-MM-DD" にする */
export function toJstDate(d: Date): string {
  return JST_DATE.format(d);
}

/** @db.Date の値を "YYYY-MM-DD" にする（タイムゾーンをずらさない） */
export function dateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function nextDay(ymd: string): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return dateOnly(d);
}

/** 1. 期限の翌日になっても完了していなければ、期限の翌日を返す */
function overdueOrigin(t: DelayInput, today: string): string | null {
  if (!t.dueDate) return null;
  const dayAfterDue = nextDay(dateOnly(t.dueDate));
  if (t.status === "DONE") {
    // 完了日が期限の翌日以降なら、期限の翌日の時点では未完了だった
    if (t.completedAt && toJstDate(t.completedAt) >= dayAfterDue) return dayAfterDue;
    return null;
  }
  return today >= dayAfterDue ? dayAfterDue : null;
}

/** 2. 累計の作業時間が見積もりを超えた瞬間の日付を返す */
function overEstimateOrigin(t: DelayInput, now: Date): string | null {
  if (t.estimateMinutes === null) return null;
  let remainingMs = t.estimateMinutes * 60_000;
  const entries = [...t.timeEntries].sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
  for (const e of entries) {
    const durationMs = Math.max(0, (e.endedAt ?? now).getTime() - e.startedAt.getTime());
    if (durationMs > remainingMs) {
      // この打刻の途中で見積もりを超えた
      return toJstDate(new Date(e.startedAt.getTime() + remainingMs));
    }
    remainingMs -= durationMs;
  }
  return null;
}

export function computeDelay(t: DelayInput, now: Date = new Date()): DelayResult {
  if (!t.dueDate && t.estimateMinutes === null) return { kind: "unknown" };

  const candidates: [DelayReason, string][] = [];
  const overdue = overdueOrigin(t, toJstDate(now));
  if (overdue) candidates.push(["overdue", overdue]);
  const over = overEstimateOrigin(t, now);
  if (over) candidates.push(["overEstimate", over]);

  if (candidates.length === 0) return { kind: "onTrack" };
  const origin = candidates.map(([, d]) => d).sort()[0];
  return {
    kind: "delayed",
    origin,
    // 起点の日に起きた理由（両方同じ日なら両方）
    reasons: candidates.filter(([, d]) => d === origin).map(([r]) => r),
  };
}

/** "YYYY-MM-DD" を "12/9（水）" の形にする */
export function formatJpDate(ymd: string): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  const w = ["日", "月", "火", "水", "木", "金", "土"][d.getUTCDay()];
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}（${w}）`;
}
