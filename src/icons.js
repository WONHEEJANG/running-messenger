const paths = {
  play: '<path d="m9 5 11 7-11 7Z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M9 5v14M16 5v14" stroke-width="3.5"/>',
  restart: '<path d="M4 10a8 8 0 1 1 1 7M4 4v6h6"/>',
  overview: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3ZM9 3v15M15 6v15"/>',
  locate: '<path d="m12 3 8 18-8-4-8 4Z" fill="currentColor" stroke="none"/>',
  back: '<path d="m14 5-7 7 7 7"/>',
  straight: '<path d="M12 21V3m-7 7 7-7 7 7" stroke-width="2.6"/>',
  left: '<path d="M17 21V10a4 4 0 0 0-4-4H4m5-5L4 6l5 5" stroke-width="2.6"/>',
  right: '<path d="M7 21V10a4 4 0 0 1 4-4h9m-5-5 5 5-5 5" stroke-width="2.6"/>',
  arrived: '<path d="m4 12 5 5L20 6" stroke-width="2.6"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/>',
  pin: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
  compass:
    '<path d="m12 4 4 8h-8Z" fill="#ff636b" stroke="none"/><path d="m12 20 4-8H8Z" fill="#f4f6fa" stroke="none"/>',
};
export function icon(name, className = "") {
  return (
    '<svg class="' +
    className +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    (paths[name] || paths.straight) +
    "</svg>"
  );
}
