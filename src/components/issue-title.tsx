/** GitHubのIssueのURL。Issueから取り込んでいないタスク（issueNumber が null）は null */
export function issueUrl(owner: string, repo: string, issueNumber: number | null): string | null {
  return issueNumber === null ? null : `https://github.com/${owner}/${repo}/issues/${issueNumber}`;
}

/**
 * 「#番号 タイトル」を表示し、GitHubのIssueへのリンクにする（新しいタブで開く）。
 * Issueから取り込んでいないタスクは、タイトルだけを表示する。
 */
export function IssueTitle({
  owner,
  repo,
  issueNumber,
  title,
  className = "",
}: {
  owner: string;
  repo: string;
  issueNumber: number | null;
  title: string;
  className?: string;
}) {
  const href = issueUrl(owner, repo, issueNumber);
  if (!href) return <span className={className}>{title}</span>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      title="GitHubでIssueを開く"
      className={`hover:text-blue-600 hover:underline dark:hover:text-blue-400 ${className}`}
    >
      <span className="mr-1 font-normal text-zinc-500">#{issueNumber}</span>
      {title}
    </a>
  );
}
