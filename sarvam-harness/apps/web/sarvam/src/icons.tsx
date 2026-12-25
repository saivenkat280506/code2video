const paths: Record<string, string> = {
  plus: 'M12 5v14M5 12h14',
  chat: 'M21 12a8 8 0 0 1-11.5 7.2L4 20l1-4.6A8 8 0 1 1 21 12Z',
  plug: 'M9 3v5M15 3v5M7 8h10v3a5 5 0 0 1-10 0V8ZM12 16v5',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  skill: 'M12 3 2.5 8 12 13l9.5-5L12 3ZM4 13l8 4.2 8-4.2M4 16.5 12 21l8-4.5',
  agent: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM5 21a7 7 0 0 1 14 0',
  clock: 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',
  gear: 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1',
  puzzle: 'M10 4a2 2 0 1 1 4 0v2h4v4h-1a2 2 0 1 0 0 4h1v4h-4v-1a2 2 0 1 0-4 0v1H6v-4h1a2 2 0 1 0 0-4H6V6h4V4Z',
  terminal: 'M4 5h16v14H4zM7 9l3 3-3 3M12.5 15H17',
  folder: 'M3 6h6l2 2.5h10V19H3z',
  file: 'M6 3h8l4 4v14H6zM14 3v4h4',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.5 15.5 20 20',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  edit: 'M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4',
  tool: 'M14.5 6a4 4 0 0 0 5 5L11 19.5 6.5 15 14.5 6Z',
  send: 'M12 19V5M6 11l6-6 6 6',
  stop: 'M7 7h10v10H7z',
  clip: 'M20 11.5 12 19.5a5 5 0 0 1-7-7l8.5-8.5a3.5 3.5 0 0 1 5 5L10 17.5a2 2 0 0 1-3-3l7.5-7.5',
  panel: 'M4 5h16v14H4zM9.5 5v14',
  close: 'M6 6l12 12M18 6 6 18',
  trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',
  chevron: 'm9 6 6 6-6 6',
  down: 'm6 9 6 6 6-6',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z',
  speaker: 'M4 9h4l5-4v14l-5-4H4zM17 9a4 4 0 0 1 0 6',
  mic: 'M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3ZM6 11a6 6 0 0 0 12 0M12 17v4',
  wave: 'M4 10v4M8 6v12M12 9v6M16 4v16M20 10v4',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  pr: 'M6 3v12M6 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 17V9a3 3 0 0 0-3-3h-4M13 3l-2 3 2 3',
  bug: 'M8 9h8v6a4 4 0 0 1-8 0V9ZM9 9a3 3 0 0 1 6 0M4 13h4M16 13h4M5 8l3 2M19 8l-3 2M5 19l3-2M19 19l-3-2',
  code: 'M5 4h14v16H5zM10 9l-2 3 2 3M14 9l2 3-2 3',
  archive: 'M4 5h16v4H4zM5 9v10h14V9M10 13h4',
  translate: 'M4 5h8M8 3v2M6 5c0 4 2 7 5 8M10 5c0 3-2 6-5 8M13 21l4-9 4 9M14.5 18h5',
  book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5ZM8 7h7',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19',
  home: 'M4 11 12 4l8 7v9h-5v-6H9v6H4z',
  key: 'M14.5 4a5.5 5.5 0 1 1-4.3 8.9L4 19.1V21h3v-2h2v-2h2l1.1-1.1A5.5 5.5 0 0 1 14.5 4ZM16 7.5a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z',
  copy: 'M8 8h11v12H8zM5 16V4h11',
  check: 'm5 12 5 5 9-10',
  filter: 'M4 5h16l-6 7v6l-4 2v-8L4 5Z',
  browser: 'M3 5h18v14H3zM3 9h18M6 7h.01M9 7h.01',
  back: 'M19 12H5M11 6l-6 6 6 6',
  forward: 'M5 12h14M13 6l6 6-6 6',
  reload: 'M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5',
  external: 'M14 5h5v5M19 5l-8 8M11 5H5v14h14v-6',
  expand: 'M14 4h6v6M20 4l-6 6M10 20H4v-6M4 20l6-6',
  shrink: 'M20 10h-6V4M14 10l6-6M4 14h6v6M10 14l-6 6',
}

export function Icon({ name, size = 16 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === 'more' ? 2.6 : 1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name] ?? paths.tool} />
    </svg>
  )
}

/** The brand mark: an orange-to-indigo tile. */
export function Mark({ size = 22 }: { size?: number }) {
  return <span className="mark" style={{ width: size, height: size }} aria-hidden="true" />
}
