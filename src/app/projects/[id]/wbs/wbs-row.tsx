"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

/** 変更フォームから行に「保存できた」ことを知らせる */
const SavedContext = createContext<((message: string) => void) | null>(null);
export const useOnSaved = () => useContext(SavedContext);

/**
 * WBSの表の1行。「変更」を押すと、すぐ下の行に変更フォームを開く。
 * セルの中身とフォームはサーバー側で作って渡す（権限の確認もサーバー側で行う）。
 * 保存できたらフォームを閉じ、「変更」ボタンの横に少しのあいだ結果を出す。
 */
export function WbsRow({
  cells,
  form,
  colSpan,
  highlight,
}: {
  cells: ReactNode;
  form: ReactNode;
  colSpan: number;
  /** 親タスクの行は背景を少し濃くする */
  highlight: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 3000);
    return () => clearTimeout(timer);
  }, [notice]);

  const onSaved = (message: string) => {
    setOpen(false);
    setNotice(message);
  };

  return (
    <>
      <tr
        className={`border-b border-zinc-200 align-middle dark:border-zinc-800 ${
          highlight ? "bg-zinc-50 dark:bg-zinc-900/60" : ""
        }`}
      >
        {cells}
        <td className="px-3 py-2 text-right">
          <span className="flex items-center justify-end gap-2">
            {notice && (
              <span role="status" className="whitespace-nowrap text-xs text-green-700 dark:text-green-400">
                {notice}
              </span>
            )}
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              className={`whitespace-nowrap rounded-md border px-2 py-0.5 text-xs ${
                open
                  ? "border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900"
                  : "border-zinc-300 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
              }`}
            >
              {open ? "閉じる" : "変更"}
            </button>
          </span>
        </td>
      </tr>
      {open && (
        <tr className="border-b border-zinc-200 dark:border-zinc-800">
          <td colSpan={colSpan} className="bg-zinc-50 px-3 py-3 dark:bg-zinc-900/50">
            <SavedContext value={onSaved}>{form}</SavedContext>
          </td>
        </tr>
      )}
    </>
  );
}
