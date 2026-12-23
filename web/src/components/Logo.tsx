interface Props {
  size?: number;
  className?: string;
}

// Minimalist black & white printer mark. Uses currentColor so it adapts to
// light/dark contexts (sidebar, receipt header, etc.).
export default function Logo({ size = 22, className }: Props) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M7 8V4h10v4" />
      <path d="M5 8h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2v3H7v-3H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2z" />
      <line x1="7" y1="14" x2="17" y2="14" />
      <circle cx="17.5" cy="11" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}
