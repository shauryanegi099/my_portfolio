/** Typographic minus (U+2212): the hyphen is too short next to tabular digits. */
export const MINUS = "−";

/** +0.214 / −0.532 (always signed, fixed decimals, never "−0.000"). */
export function formatSigned(value: number, digits = 3): string {
  const abs = Math.abs(value).toFixed(digits);
  const isZero = Number(abs) === 0;
  return `${value < 0 && !isZero ? MINUS : "+"}${abs}`;
}

/** Axis labels: +0.5 / 0.0 / −0.5 */
export function formatAxis(value: number): string {
  if (Math.abs(value) < 1e-9) return "0.0";
  return `${value < 0 ? MINUS : "+"}${Math.abs(value).toFixed(1)}`;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Session uptime: t+00:01:23 (hours roll past 99 without breaking). */
export function formatUptime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `t+${pad(h)}:${pad(m)}:${pad(s)}`;
}
