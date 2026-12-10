"use client";

import { useActionState } from "react";
import { createProject, type FormState } from "./actions";

const inputClass =
  "rounded-md border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700";

export function CreateProjectForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createProject, {});

  return (
    <form action={action} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm">
        プロジェクト名
        <input name="name" required maxLength={100} placeholder="例：チーム開発演習" className={inputClass} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        GitHubリポジトリ
        <input
          name="repo"
          required
          placeholder="owner/name または https://github.com/owner/name"
          className={inputClass}
        />
      </label>
      {state.error && <p className="text-sm text-red-600 dark:text-red-400">{state.error}</p>}
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
      >
        {pending ? "作成中…" : "作成する"}
      </button>
    </form>
  );
}
