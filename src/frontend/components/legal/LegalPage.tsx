import Link from "next/link";

export type LegalSection = { title: string; paragraphs: string[] };

export default function LegalPage({
  title,
  updated,
  intro,
  sections,
}: {
  title: string;
  updated: string;
  intro: string;
  sections: LegalSection[];
}) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <Link href="/dashboard" className="text-sm text-gray-500 hover:underline">
        ← Back
      </Link>
      <h1 className="mt-6 text-3xl font-semibold">{title}</h1>
      <p className="mt-1 text-sm text-gray-500">Last updated: {updated}</p>
      <p className="mt-6">{intro}</p>

      {sections.map((s, i) => (
        <section key={s.title} className="mt-8">
          <h2 className="text-xl font-semibold">
            {i + 1}. {s.title}
          </h2>
          {s.paragraphs.map((p) => (
            <p key={p} className="mt-2 leading-relaxed text-gray-700">
              {p}
            </p>
          ))}
        </section>
      ))}
    </main>
  );
}