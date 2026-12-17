export function BenchmarkMark({
  className = "h-7 w-7",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`${className} shrink-0 text-primary`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      role="img"
      aria-hidden="true"
    >
      <title>Survey benchmark mark</title>
      <path d="M12 3 21 20H3L12 3Z" strokeLinejoin="round" />
      <circle cx="12" cy="15" r="1.75" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function BrandLockup() {
  return (
    <span className="flex items-center gap-3">
      <BenchmarkMark />
      <span className="flex flex-col leading-tight">
        <span className="font-heading text-sm font-semibold">
          Infrastructure
        </span>
        <span className="font-heading text-sm font-semibold">
          Stakeholder Intelligence
        </span>
      </span>
    </span>
  );
}