import type { PortfolioNote } from "@workspace/knowledge";
import { ArrowUpRight } from "lucide-react";

const dateFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeZone: "UTC",
});

export function PortfolioNotes({
  notes,
  diaryUrl,
}: {
  notes: PortfolioNote[];
  diaryUrl: string | null;
}) {
  if (!notes.length) return null;
  return (
    <section aria-labelledby="notes-title" className="max-w-6xl mx-auto px-6 py-20">
      <h2 id="notes-title" className="text-3xl font-extrabold text-neutral-900 dark:text-white">
        Notes from the diary
      </h2>
      <ul className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {notes.map((note) => (
          <li
            key={note.id}
            className="rounded-2xl border border-neutral-200 p-5 dark:border-neutral-800"
          >
            <time
              className="font-mono text-xs text-neutral-600 dark:text-neutral-400"
              dateTime={note.date}
            >
              {dateFormat.format(new Date(note.date))}
            </time>
            <h3 className="mt-2 text-lg font-bold text-neutral-900 dark:text-white">
              {note.title}
            </h3>
            {note.summary ? (
              <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                {note.summary}
              </p>
            ) : null}
            {diaryUrl && note.diarySlug ? (
              <a
                className="mt-4 inline-flex items-center gap-1 text-sm font-medium underline underline-offset-4"
                href={`${diaryUrl}/${note.diarySlug}`}
              >
                Read in Diary <ArrowUpRight size={15} aria-hidden="true" />
              </a>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
