/** The Kosh mark: a K cut from a square, with the accent bar of a rising candle. */
export function KoshMark({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true" fill="none">
      <rect width="64" height="64" rx="10" fill="currentColor" />
      <path d="M20 16v32M20 33l15-15M22 33l13 15" stroke="var(--background)" strokeWidth="6" strokeLinecap="square" strokeLinejoin="miter" />
      <rect x="42" y="22" width="7" height="22" fill="var(--primary)" />
      <path d="M45.5 15v7M45.5 44v6" stroke="var(--primary)" strokeWidth="2.5" />
    </svg>
  );
}
