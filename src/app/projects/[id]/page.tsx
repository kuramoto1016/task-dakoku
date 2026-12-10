import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { RoleBadge } from "@/components/role-badge";
import { getCurrentUser } from "@/lib/auth";
import { getMembership } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { AddMemberForm } from "./add-member-form";

export default function ProjectPage({ params }: PageProps<"/projects/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-4 py-12">
      <Link href="/projects" className="text-sm text-zinc-500 hover:underline">
        ← プロジェクト一覧
      </Link>
      {/* params とセッションはリクエストごとに決まるので Suspense の中で読む */}
      <Suspense fallback={<p className="text-sm text-zinc-500">読み込み中…</p>}>
        <ProjectDetail params={params} />
      </Suspense>
    </main>
  );
}

async function ProjectDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect("/");

  // メンバーでない人には、プロジェクトがあるかどうかも見せない
  const membership = await getMembership(id, user.id);
  if (!membership) notFound();

  const project = await prisma.project.findUnique({
    where: { id },
    include: {
      members: {
        include: { user: { select: { githubLogin: true, name: true, avatarUrl: true } } },
        orderBy: [{ role: "asc" }, { user: { githubLogin: "asc" } }],
      },
    },
  });
  if (!project) notFound();

  const isLeader = membership.role === "LEADER";

  return (
    <>
      <header className="flex flex-col gap-1">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold">{project.name}</h1>
          <RoleBadge role={membership.role} />
        </div>
        <a
          href={`https://github.com/${project.repoOwner}/${project.repoName}`}
          target="_blank"
          rel="noreferrer"
          className="text-sm text-zinc-500 hover:underline"
        >
          {project.repoOwner}/{project.repoName}
        </a>
      </header>

      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold">メンバー（{project.members.length}人）</h2>
        <ul className="flex flex-col gap-3">
          {project.members.map((m) => (
            <li key={m.userId} className="flex items-center gap-3">
              {m.user.avatarUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={m.user.avatarUrl} alt="" width={32} height={32} className="rounded-full" />
              )}
              <span className="flex flex-1 flex-col">
                <span className="text-sm font-medium">{m.user.name ?? m.user.githubLogin}</span>
                <span className="text-xs text-zinc-500">@{m.user.githubLogin}</span>
              </span>
              <RoleBadge role={m.role} />
            </li>
          ))}
        </ul>
      </section>

      {isLeader && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">メンバーを追加する</h2>
          <p className="text-sm text-zinc-500">
            GitHubのユーザー名で追加します。追加された人は、GitHubでログインするとこのプロジェクトが見えるようになります。
          </p>
          <AddMemberForm projectId={project.id} />
        </section>
      )}
    </>
  );
}
