export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="ifLogo" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--brand)" />
          <stop offset="1" stopColor="var(--accent)" />
        </linearGradient>
      </defs>
      <rect x="3" y="3" width="42" height="42" rx="13" fill="url(#ifLogo)" />
      <path
        d="M24 11 L27.6 20.4 L37 24 L27.6 27.6 L24 37 L20.4 27.6 L11 24 L20.4 20.4 Z"
        fill="#fff"
      />
      <circle cx="34" cy="14" r="2.4" fill="#fff" opacity="0.9" />
      <circle cx="14.5" cy="33.5" r="1.6" fill="#fff" opacity="0.75" />
    </svg>
  );
}
