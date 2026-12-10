import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { RoleBadge } from "@/components/role-badge";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { CreateProjectForm } from "./create-project-form";

export default function ProjectsPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-10 px-4 py-12">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">プロジェクト</h1>
        <Link href="/" className="text-sm text-zinc-500 hover:underline">
          トップへ
        </Link>
      </header>

      {/* セッションを読むので Suspense の中で表示する */}
      <Suspense fallback={<p className="text-sm text-zinc-500">読み込み中…</p>}>
        <MyProjects />
      </Suspense>

      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold">新しいプロジェクトを作る</h2>
        <p className="text-sm text-zinc-500">作成した人がリーダーになります。</p>
        <CreateProjectForm />
      </section>
    </main>
  );
}

async function MyProjects() {
  const user = await getCurrentUser();
  if (!user) redirect("/");

  const memberships = await prisma.member.findMany({
    where: { userId: user.id },
    include: { project: true },
    orderBy: { project: { createdAt: "desc" } },
  });

  if (memberships.length === 0) {
    return <p className="text-sm text-zinc-500">参加しているプロジェクトはまだありません。</p>;
  }

  return (
    <ul className="flex flex-col divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
      {memberships.map(({ project, role }) => (
        <li key={project.id}>
          <Link
            href={`/projects/${project.id}`}
            className="flex items-center justify-between px-4 py-3 hover:bg-zinc-50 dark:hover:bg-zinc-900"
          >
            <span className="flex flex-col">
              <span className="font-medium">{project.name}</span>
              <span className="text-sm text-zinc-500">
                {project.repoOwner}/{project.repoName}
              </span>
            </span>
            <RoleBadge role={role} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
