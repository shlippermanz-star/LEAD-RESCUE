/**
 * Keep only the NEW part of a customer's email reply: drop quoted history, reply headers
 * ("On … wrote:", including Gmail's version that wraps onto two lines), Outlook dividers
 * and mobile signatures. Falls back to the full text if nothing would be left.
 */
const CUT_LINE = [
  /^On .+wrote:\s*$/i,
  /^-{2,}\s*Original Message/i,
  /^_{8,}\s*$/, // Outlook divider before "From:"
  /^From:\s/i,
  /^Sent from my (iPhone|iPad|Android|Galaxy|mobile)/i,
  /^Get Outlook for /i,
  /^Le .+a écrit\s*:\s*$/i, // French clients (Canada)
];

export function stripQuotedReply(text: string): string {
  const lines = text.split(/\r?\n/);
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const t = l.trim();
    if (CUT_LINE.some((re) => re.test(t))) break;
    // Gmail wraps long headers: "On Mon, Dec 14, 2026 at 9:00 AM Test Co <x@y.com>" + next line "wrote:"
    if (/^On .{6,}/i.test(t) && /^wrote:\s*$/i.test((lines[i + 1] ?? "").trim())) break;
    if (t.startsWith(">")) continue;
    out.push(l);
  }
  return out.join("\n").trim() || text.trim();
}
