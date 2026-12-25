// 인라인 SVG 아이콘 모음 (외부 아이콘 파일을 쓰지 않는다)

const paths = {
  play: <path d="m9 5 11 7-11 7Z" fill="currentColor" stroke="none" />,
  pause: <path d="M9 5v14M16 5v14" strokeWidth="3.5" />,
  restart: <path d="M4 10a8 8 0 1 1 1 7M4 4v6h6" />,
  overview: (
    <path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3ZM9 3v15M15 6v15" />
  ),
  locate: <path d="m12 3 8 18-8-4-8 4Z" fill="currentColor" stroke="none" />,
  back: <path d="m14 5-7 7 7 7" />,
  straight: <path d="M12 21V3m-7 7 7-7 7 7" strokeWidth="2.6" />,
  left: (
    <path d="M17 21V10a4 4 0 0 0-4-4H4m5-5L4 6l5 5" strokeWidth="2.6" />
  ),
  right: (
    <path d="M7 21V10a4 4 0 0 1 4-4h9m-5-5 5 5-5 5" strokeWidth="2.6" />
  ),
  arrived: <path d="m4 12 5 5L20 6" strokeWidth="2.6" />,
  check: <path d="m4 12 5 5L20 6" />,
  close: <path d="m6 6 12 12M6 18 18 6" />,
  mail: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <path d="m4 7 8 6 8-6" />
    </>
  ),
  pin: (
    <>
      <path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" />
      <circle cx="12" cy="10" r="2" />
    </>
  ),
  compass: (
    <>
      <path d="m12 3.5 4.2 8.5H7.8Z" fill="currentColor" stroke="none" />
      <path
        d="m12 20.5 4.2-8.5H7.8Z"
        fill="currentColor"
        stroke="none"
        opacity="0.3"
      />
    </>
  ),
  send: (
    <>
      <path d="m3 11 18-8-7 18-2.5-7.5Z" />
      <path d="m11.5 13.5 4-4" />
    </>
  ),
  compose: (
    <>
      <path d="M4 20h4L19 9a2.5 2.5 0 0 0-3.5-3.5L4.5 16.5Z" />
      <path d="m14 7 3 3" />
    </>
  ),
  inbox: (
    <>
      <path d="M4 13V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v7" />
      <path d="M4 13h5l1.5 3h7L19 13h1v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z" />
    </>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </>
  ),
  share: (
    <>
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>
  ),
  chevron: <path d="m9 5 7 7-7 7" />,
  trash: (
    <>
      <path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
      <path d="m6 7 1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12" />
      <path d="M10 11v6M14 11v6" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  reply: (
    <>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10a6 6 0 0 1 6 6v5" />
    </>
  ),
  heart: (
    <path d="M12 20s-7-4.5-7-9.5A4 4 0 0 1 12 7a4 4 0 0 1 7 3.5c0 5-7 9.5-7 9.5Z" />
  ),
  refresh: <path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4m11.4-11.4 1.4-1.4" />
    </>
  ),
  moon: <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 7 7 0 1 0 20 14.5Z" />,
  swap: (
    <>
      <path d="M7 4 3 8l4 4" />
      <path d="M3 8h14" />
      <path d="m17 20 4-4-4-4" />
      <path d="M21 16H7" />
    </>
  ),
  layers: (
    <>
      <path d="m12 3 9 5-9 5-9-5 9-5Z" />
      <path d="m3 13 9 5 9-5M3 17l9 5 9-5" />
    </>
  ),
};

export default function Icon({
  name,
  size = 24,
  className = "",
  strokeWidth = 1.8,
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {paths[name] || paths.straight}
    </svg>
  );
}
