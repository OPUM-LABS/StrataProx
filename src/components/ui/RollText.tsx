/**
 * Text on one line. Where it is too long it ends in “…”, and rolls to its end and back while the
 * button it is in is pointed at or has the keyboard (`.roll` in styles/index.css).
 */
export function RollText({ text, className = '' }: { text: string; className?: string }) {
  return (
    <span className={`roll ${className}`}>
      <span>{text}</span>
    </span>
  );
}
