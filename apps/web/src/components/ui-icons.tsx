/** Three lanes with a card moving forward. */
export function BrandMark({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      className={`${className} shrink-0`}
    >
      <rect width="24" height="24" rx="6" className="fill-indigo-600" />
      <rect x="5" y="5.5" width="3.6" height="13" rx="1.3" fill="#fff" fillOpacity="0.5" />
      <rect x="10.2" y="5.5" width="3.6" height="8.5" rx="1.3" fill="#fff" fillOpacity="0.75" />
      <rect x="15.4" y="5.5" width="3.6" height="5" rx="1.3" fill="#fff" />
    </svg>
  );
}

const STROKE_ICONS = {
  home: 'M3.5 9 10 3.5 16.5 9v7a1 1 0 0 1-1 1h-3.25v-4.5h-4.5V17H4.5a1 1 0 0 1-1-1V9Z',
  folder:
    'M2.75 6a1.5 1.5 0 0 1 1.5-1.5h3l1.75 2h6.75a1.5 1.5 0 0 1 1.5 1.5v6.5a1.5 1.5 0 0 1-1.5 1.5H4.25a1.5 1.5 0 0 1-1.5-1.5V6Z',
  chat: 'M16.75 12.5a1.75 1.75 0 0 1-1.75 1.75H8L4.25 17v-2.75A1.5 1.5 0 0 1 3.25 12.5V5.75C3.25 4.8 4 4 5 4h10c1 0 1.75.8 1.75 1.75v6.75Z',
  search: 'm16.5 16.5-3.4-3.4M14.5 9a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0Z',
  plus: 'M10 4.25v11.5M4.25 10h11.5',
  menu: 'M3.5 6h13M3.5 10h13M3.5 14h13',
  close: 'm5 5 10 10M15 5 5 15',
  calendar:
    'M3.5 7.75h13M6.75 2.75V5m6.5-2.25V5M5 4.25h10a1.5 1.5 0 0 1 1.5 1.5V15a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 15V5.75A1.5 1.5 0 0 1 5 4.25Z',
  alert: 'M10 6.25v4.25m0 2.75v.01M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',
  checklist: 'm7 10 2 2 4-4.25M5 3.5h10A1.5 1.5 0 0 1 16.5 5v10a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 15V5A1.5 1.5 0 0 1 5 3.5Z',
  trash: 'M3.75 5.5h12.5M8 5.5V4a.75.75 0 0 1 .75-.75h2.5A.75.75 0 0 1 12 4v1.5m2.75 0-.6 9.6a1.5 1.5 0 0 1-1.5 1.4h-5.3a1.5 1.5 0 0 1-1.5-1.4l-.6-9.6M8.5 8.75v4.5m3-4.5v4.5',
  pencil: 'm4 13.25-.5 3.25 3.25-.5 9-9a1.6 1.6 0 0 0 0-2.25l-.5-.5a1.6 1.6 0 0 0-2.25 0l-9 9ZM11.75 5.5l2.75 2.75',
  chevron: 'm5.5 8 4.5 4.5L14.5 8',
  arrowLeft: 'M15.5 10h-11m4.5-4.5L4.5 10 9 14.5',
  settings:
    'M3.5 6h6m4.5 0h2.5M3.5 14H6m4.5 0h6M11.75 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm-3.5 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  desktop: 'M4 3.5h12A1.5 1.5 0 0 1 17.5 5v7a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 12V5A1.5 1.5 0 0 1 4 3.5ZM7 16.5h6m-3-3v3',
  phone: 'M7 2.5h6A1.5 1.5 0 0 1 14.5 4v12a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 16V4A1.5 1.5 0 0 1 7 2.5ZM9 15h2',
  logout: 'M8 3.5H5A1.5 1.5 0 0 0 3.5 5v10A1.5 1.5 0 0 0 5 16.5h3m4.5-3L16 10l-3.5-3.5M16 10H7.5',
  send: 'M3.5 10 2.75 3.75 17 10 2.75 16.25 3.5 10Zm0 0H10',
  file: 'M5.5 2.75h5.75L15 6.5V16a1.25 1.25 0 0 1-1.25 1.25h-8.25A1.25 1.25 0 0 1 4.25 16V4A1.25 1.25 0 0 1 5.5 2.75ZM11 2.75V6.5h3.75',
} as const;

export function Icon({
  name,
  className = 'h-4 w-4',
}: {
  name: keyof typeof STROKE_ICONS;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`${className} shrink-0`}
    >
      <path d={STROKE_ICONS[name]} />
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

