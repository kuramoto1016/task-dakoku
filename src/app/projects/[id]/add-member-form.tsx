"use client";

import { useActionState } from "react";
import { addMember, type FormState } from "../actions";

export function AddMemberForm({ projectId }: { projectId: string }) {
  // projectId はサーバー側でリーダーかどうかを確かめてから使う
  const [state, action, pending] = useActionState<FormState, FormData>(
    addMember.bind(null, projectId),
    {},
  );

  return (
    <form action={action} className="flex flex-col gap-2">
      <div className="flex gap-2">
        <input
          name="login"
          required
          placeholder="GitHubのユーザー名"
          className="flex-1 rounded-md border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
        />
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          {pending ? "追加中…" : "追加する"}
        </button>
      </div>
      {state.error && <p className="text-sm text-red-600 dark:text-red-400">{state.error}</p>}
      {state.message && <p className="text-sm text-green-700 dark:text-green-400">{state.message}</p>}
    </form>
  );
}
