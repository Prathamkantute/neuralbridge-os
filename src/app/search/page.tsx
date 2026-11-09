import Link from "next/link";
import type { Metadata } from "next";
import { search, type SearchHit } from "@/lib/search";
import { Badge, Empty, PageTitle } from "@/components/ui";

export const metadata: Metadata = { title: "Search" };

const LABEL: Record<SearchHit["kind"], string> = {
  client: "Client",
  project: "Project",
  document: "Document",
  register: "Register",
  bill: "Quote / invoice",
  followup: "Follow-up",
  file: "File",
};

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const hits = await search(q);
  return (
    <>
      <PageTitle title="Search" sub={q ? `${hits.length} result${hits.length === 1 ? "" : "s"} for “${q}”` : "Type at least two letters in the search box above."} />
      <form action="/search" className="mb-6 max-w-xl">
        <input name="q" type="search" defaultValue={q} className="field" placeholder="Search everything" aria-label="Search" />
      </form>
      {q.trim().length >= 2 && hits.length === 0 && <Empty>Nothing matches. Search looks at names, titles, register text, invoice numbers, follow-ups and file names.</Empty>}
      {hits.length > 0 && (
        <ul className="card divide-y divide-line p-0">
          {hits.map((h) => (
            <li key={`${h.kind}:${h.id}`}>
              <Link href={h.href} className="flex items-start gap-3 px-5 py-3 hover:bg-paper/60">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{h.title}</span>
                  <span className="block truncate text-xs text-ink-3">{h.sub}</span>
                </span>
                <Badge>{LABEL[h.kind]}</Badge>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
