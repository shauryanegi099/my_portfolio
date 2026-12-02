/**
 * The ledger's column heads (lg+ only). Visual: the per-row <dt>s carry the
 * same labels for assistive tech, so this row is aria-hidden. It is written
 * (wiped) like a row, and closes with the one strong hairline of the table.
 */
export default function LedgerHead() {
  return (
    <div aria-hidden="true" data-ledger-row="" data-reveal="" className="relative hidden lg:block">
      <div data-ledger-wipe="" className="relative grid grid-cols-12 gap-x-6 pb-4">
        <span className="mono-label text-mute">No.</span>
        <span className="mono-label col-span-4 text-mute">Metric</span>
        <span className="mono-label col-span-4 text-mute">Entry</span>
        <span className="mono-label col-span-3 text-mute">Context / Category</span>
        <span className="absolute inset-x-0 bottom-0 h-px bg-line-strong" />
      </div>
      <span
        data-ledger-scan=""
        className="pointer-events-none absolute inset-y-0 left-0 w-px bg-violet-hi opacity-0"
      />
    </div>
  );
}
