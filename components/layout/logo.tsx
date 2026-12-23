import { cn } from "@/lib/utils";

/**
 * The Kosh mark: a K whose upper arm is a rising green arrow.
 * The tile uses the foreground colour rather than the theme's primary, so the arrow stays visible on every preset.
 */
export default function Logo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={cn(
        "me-1 size-8 shrink-0 transition-all group-data-collapsible:size-6 group-data-[collapsible=icon]:size-8",
        className
      )}>
      <rect width="64" height="64" rx="14" fill="var(--foreground)" />
      <g strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 14v36M30 31l16 19" stroke="var(--background)" />
        <path d="M20 41L44 17M32 16h13v13" stroke="#10b981" />
      </g>
    </svg>
  );
}
