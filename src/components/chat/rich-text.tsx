import { Fragment, type ReactNode } from "react";

function inline(text: string) {
  return text
    .split(/(\*\*[^*]+\*\*)/)
    .map((piece, i) =>
      piece.startsWith("**") && piece.endsWith("**") && piece.length > 4 ? (
        <strong key={i}>{piece.slice(2, -2)}</strong>
      ) : (
        <Fragment key={i}>{piece}</Fragment>
      ),
    );
}

/**
 * Bold and "-" lists, the only markup Genie is asked to use. Text stays text: no HTML is
 * parsed. `item` may draw a list line itself; a list with any such line gets a frame.
 */
export function RichText({
  text,
  item,
}: {
  text: string;
  item?: (line: string, key: number) => ReactNode;
}) {
  const blocks: Array<{ list: boolean; lines: string[] }> = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) {
      blocks.push({ list: false, lines: [] });
      continue;
    }
    const list = /^\s*[-*•]\s+/.test(line);
    const last = blocks.at(-1);
    const clean = list ? line.replace(/^\s*[-*•]\s+/, "") : line;
    if (last && last.lines.length && last.list === list) last.lines.push(clean);
    else blocks.push({ list, lines: [clean] });
  }
  return (
    <div className="grid gap-2">
      {blocks
        .filter((b) => b.lines.length)
        .map((b, i) => {
          const drawn = b.list && item ? b.lines.map(item) : [];
          if (drawn.some(Boolean)) {
            return (
              <ul
                key={i}
                className="my-1 grid divide-y divide-line rounded-xl border border-line bg-surface"
              >
                {drawn.map(
                  (row, j) =>
                    row || (
                      <li key={j} className="p-3 sm:px-4">
                        {inline(b.lines[j]!)}
                      </li>
                    ),
                )}
              </ul>
            );
          }
          return b.list ? (
            <ul key={i} className="grid list-disc gap-1 pl-5 marker:text-leaf">
              {b.lines.map((l, j) => (
                <li key={j}>{inline(l)}</li>
              ))}
            </ul>
          ) : (
            <p key={i} className="whitespace-pre-line">
              {inline(b.lines.join("\n"))}
            </p>
          );
        })}
    </div>
  );
}
