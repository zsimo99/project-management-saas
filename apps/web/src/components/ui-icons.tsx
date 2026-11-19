export function BrandMark({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      className={`${className} shrink-0`}
    >
      <rect
        x="3"
        y="3"
        width="8"
        height="8"
        rx="2"
        className="fill-indigo-500 dark:fill-indigo-400"
      />
      <rect
        x="13"
        y="3"
        width="8"
        height="12"
        rx="2"
        className="fill-indigo-400/80 dark:fill-indigo-300/80"
      />
      <rect
        x="3"
        y="13"
        width="8"
        height="8"
        rx="2"
        className="fill-indigo-300/70 dark:fill-indigo-300/50"
      />
      <rect
        x="13"
        y="17"
        width="8"
        height="4"
        rx="1.5"
        className="fill-indigo-500/90 dark:fill-indigo-400/90"
      />
    </svg>
  );
}

export function ErrorIcon() {
  return (
    <svg
      role="img"
      aria-label="Error"
      viewBox="0 0 20 20"
      fill="currentColor"
      className="mt-0.5 h-4 w-4 shrink-0"
    >
      <path
        fillRule="evenodd"
        d="M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-8-5a.75.75 0 0 1 .75.75v4.5a.75.75 0 0 1-1.5 0v-4.5A.75.75 0 0 1 10 5Zm0 10a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"
        clipRule="evenodd"
      />
    </svg>
  );
}

export function SpinnerIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      className={`auth-spinner ${className}`}
    >
      <circle
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeOpacity="0.25"
        strokeWidth="4"
      />
      <path
        d="M22 12a10 10 0 0 0-10-10"
        stroke="currentColor"
        strokeWidth="4"
        strokeLinecap="round"
      />
    </svg>
  );
}

