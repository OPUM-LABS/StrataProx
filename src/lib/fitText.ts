/** Truncate text to roughly fit a width (SVG text does not wrap). */
export function fit(text: string, width: number, charW: number): string {
  const max = Math.max(4, Math.floor(width / charW));
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
