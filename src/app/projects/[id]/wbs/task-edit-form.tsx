"use client";

import { useActionState } from "react";
import type { FormState } from "../../actions";
import { updateTask } from "../../wbs-actions";
import { useOnSaved } from "./wbs-row";

export type Option = { id: string; label: string };

const field = "flex flex-col gap-1 text-xs text-zinc-500";
const input =
  "rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100";

/** WBSの1タスクの変更フォーム。権限と値の確認はサーバー側で行う */
export function TaskEditForm({
  taskId,
  defaults,
  parentOptions,
  memberOptions,
}: {
  taskId: string;
  defaults: { parentId: string; assigneeId: string; startDate: string; dueDate: string; estimateHours: string };
  parentOptions: Option[];
  memberOptions: Option[];
}) {
  const onSaved = useOnSaved();
  const [state, action, pending] = useActionState<FormState, FormData>(async (prev, formData) => {
    const result = await updateTask(taskId, prev, formData);
    // 保存できたら行に知らせてフォームを閉じる（エラーのときはフォームに出したまま）
    if (result.message && onSaved) onSaved(result.message);
    return result;
  }, {});

  return (
    <form action={action} className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className={field}>
          親タスク
          <select name="parentId" defaultValue={defaults.parentId} className={input}>
            <option value="">（なし：いちばん上の階層）</option>
            {parentOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className={field}>
          担当
          <select name="assigneeId" defaultValue={defaults.assigneeId} className={input}>
            <option value="">担当なし</option>
            {memberOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className={field}>
          開始日（ガントチャートの棒の始まり）
          <input type="date" name="startDate" defaultValue={defaults.startDate} className={input} />
        </label>
        <label className={field}>
          期限
          <input type="date" name="dueDate" defaultValue={defaults.dueDate} className={input} />
        </label>
        <label className={field}>
          見積もり（時間）
          <input
            type="number"
            name="estimateMinutes"
            min="0"
            step="0.25"
            inputMode="decimal"
            placeholder="例：1.5"
            defaultValue={defaults.estimateHours}
            className={input}
          />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-zinc-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          {pending ? "保存中…" : "保存"}
        </button>
        {state.error && (
          <span role="alert" className="text-sm text-red-600 dark:text-red-400">
            {state.error}
          </span>
        )}
        {state.message && <span className="text-sm text-green-700 dark:text-green-400">{state.message}</span>}
      </div>
    </form>
  );
}
