/** Renders text with `backtick` spans as inline code. */
export function InlineCode({ text }: { text: string }) {
  const parts = text.split(/`([^`]+)`/);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <code
            translate="no"
            key={i}
            className="rounded bg-slate-100 px-1 py-px font-mono text-[0.92em] wrap-anywhere dark:bg-slate-800"
          >
            {p}
          </code>
        ) : (
          p
        ),
      )}
    </>
  );
}
