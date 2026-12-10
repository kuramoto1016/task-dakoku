"use client";

import { useActionState } from "react";
import { importIssues, type FormState } from "../actions";

export function ImportIssuesButton({ projectId }: { projectId: string }) {
  // projectId はサーバー側でリーダーかどうかを確かめてから使う
  const [state, action, pending] = useActionState<FormState>(() => importIssues(projectId), {});

  return (
    <form action={action} className="flex flex-col gap-2">
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
      >
        {pending ? "取り込み中…" : "GitHubのIssueを取り込む"}
      </button>
      {state.error && <p className="text-sm text-red-600 dark:text-red-400">{state.error}</p>}
      {state.message && <p className="text-sm text-green-700 dark:text-green-400">{state.message}</p>}
    </form>
  );
}
