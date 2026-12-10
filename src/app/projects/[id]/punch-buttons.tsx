"use client";

import type { TaskStatus } from "@prisma/client";
import { useState, useTransition } from "react";
import type { FormState } from "../actions";
import { punchTask, type PunchOp } from "../punch-actions";

const base = "rounded-md px-3 py-1 text-xs font-medium disabled:opacity-50";
const primary = `${base} bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200`;
const secondary = `${base} border border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800`;

/** 自分が担当のタスクに表示する打刻ボタン。権限はサーバー側で確かめる */
export function PunchButtons({ taskId, status }: { taskId: string; status: TaskStatus }) {
  const [state, setState] = useState<FormState>({});
  const [pending, startTransition] = useTransition();

  const run = (op: PunchOp) =>
    startTransition(async () => {
      setState(await punchTask(taskId, op));
    });

  if (status === "DONE") return null;

  return (
    <span className="flex flex-col items-end gap-1">
      <span className="flex gap-1">
        {status === "IN_PROGRESS" ? (
          <>
            <button type="button" disabled={pending} onClick={() => run("pause")} className={secondary}>
              中断
            </button>
            <button type="button" disabled={pending} onClick={() => run("complete")} className={primary}>
              完了
            </button>
          </>
        ) : (
          <>
            <button type="button" disabled={pending} onClick={() => run("start")} className={primary}>
              {status === "PAUSED" ? "再開" : "着手"}
            </button>
            {status === "PAUSED" && (
              <button type="button" disabled={pending} onClick={() => run("complete")} className={secondary}>
                完了
              </button>
            )}
          </>
        )}
      </span>
      {state.error && <span className="text-xs text-red-600 dark:text-red-400">{state.error}</span>}
    </span>
  );
}
