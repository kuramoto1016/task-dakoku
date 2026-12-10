import { formatJpDate, type DelayResult } from "@/lib/delay";

const REASON: Record<string, string> = {
  overdue: "期限を過ぎても未完了",
  overEstimate: "作業時間が見積もりを超過",
};

export function DelayBadge({ result }: { result: DelayResult }) {
  if (result.kind === "unknown") {
    return <span className="text-xs text-zinc-500">判定できない</span>;
  }
  if (result.kind === "onTrack") {
    return (
      <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-800 dark:bg-green-900/40 dark:text-green-300">
        順調
      </span>
    );
  }
  return (
    <span className="flex flex-col items-start gap-0.5">
      <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800 dark:bg-red-900/40 dark:text-red-300">
        遅れ：{formatJpDate(result.origin)}から
      </span>
      <span className="text-xs text-zinc-500">{result.reasons.map((r) => REASON[r]).join("・")}</span>
    </span>
  );
}
