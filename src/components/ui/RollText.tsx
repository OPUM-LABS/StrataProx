// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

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
