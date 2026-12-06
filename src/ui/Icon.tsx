import type { CSSProperties } from 'react';

// Flat 1.5px-stroke icon set drawn for this game, 20px grid.
const PATHS: Record<string, string> = {
  briefing: 'M4 3.5h12v13H4zM7 7h6M7 10h6M7 13h4',
  decisions: 'M5 15.5l2.5-.5 8-8-2-2-8 8zM12 6l2 2M4 17.5h12',
  results: 'M3.5 16.5h13M5.5 13.5v-4M9 13.5V6M12.5 13.5v-6M16 13.5V4',
  popularity: 'M10 10.5a3 3 0 100-6 3 3 0 000 6zM4.5 16.5c.8-3 2.9-4.5 5.5-4.5s4.7 1.5 5.5 4.5',
  parliament: 'M3 16.5h14M4.5 16.5V9M8 16.5V9M12 16.5V9M15.5 16.5V9M2.5 8L10 3.5 17.5 8z',
  party: 'M5 17V3.5M5 4h9.5l-2 3 2 3H5',
  timeline: 'M10 3v14M10 5.5h5M10 10h-5M10 14.5h4',
  career: 'M3.5 16.5h3v-4h3v-4h3v-4h4',
  sun: 'M10 13a3 3 0 100-6 3 3 0 000 6zM10 2.5v1.8M10 15.7v1.8M2.5 10h1.8M15.7 10h1.8M4.7 4.7l1.3 1.3M14 14l1.3 1.3M4.7 15.3L6 14M14 6l1.3-1.3',
  moon: 'M15.5 12.5A6 6 0 017.5 4.5a6 6 0 108 8z',
  up: 'M10 15V5M5.5 9.5L10 5l4.5 4.5',
  down: 'M10 5v10M5.5 10.5L10 15l4.5-4.5',
  check: 'M4.5 10.5l3.5 3.5 7.5-8',
  x: 'M5 5l10 10M15 5L5 15',
  chevron: 'M8 5l5 5-5 5',
  back: 'M12 5l-5 5 5 5',
  clock: 'M10 17a7 7 0 100-14 7 7 0 000 14zM10 6v4l2.5 2',
  menu: 'M3.5 6h13M3.5 10h13M3.5 14h13',
  mic: 'M10 12.5a2.5 2.5 0 002.5-2.5V5.5a2.5 2.5 0 00-5 0V10a2.5 2.5 0 002.5 2.5zM5.5 9.5a4.5 4.5 0 009 0M10 14v3',
  users: 'M7.5 9.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM2.5 16c.5-2.5 2.4-4 5-4s4.5 1.5 5 4M13 4.8a2.5 2.5 0 010 4.4M14.5 12c1.5.4 2.6 1.7 3 4',
  paper: 'M3.5 4.5h10v11a1.5 1.5 0 001.5 1.5H5a1.5 1.5 0 01-1.5-1.5zM13.5 8h3v7.5a1.5 1.5 0 01-3 0M6 7.5h5M6 10.5h5M6 13.5h3',
  scales: 'M10 3.5v13M6 16.5h8M4 6.5h12M4 6.5l-2 5h4zM16 6.5l-2 5h4z',
  coins: 'M8 8.5c3 0 5-1 5-2.2S11 4 8 4 3 5 3 6.3s2 2.2 5 2.2zM3 6.3v3.5c0 1.2 2 2.2 5 2.2M3 9.8v3.5c0 1.2 2 2.2 5 2.2M12 11.5c3 0 5-1 5-2.2V12.8c0 1.2-2 2.2-5 2.2s-5-1-5-2.2',
  home: 'M3.5 9L10 3.5 16.5 9M5.5 7.5v9h9v-9',
  door: 'M5.5 17V3.5h9V17M3.5 17h13M11.5 10.5h.5',
  megaphone: 'M3.5 8v4h3l6 3.5v-11L6.5 8zM15 8a3 3 0 010 4',
  handshake: 'M2.5 9l3-3 3 1.5L11 6l3 0 3.5 3M5.5 11l3 3c.6.6 1.4.6 2 0l4.5-4.5M8 9.5l2.5 2.5',
  pound: 'M13.5 5.5A3 3 0 008 6.5V16M5.5 10.5H11M5.5 16H15',
  pin: 'M10 17s5-4.8 5-9a5 5 0 00-10 0c0 4.2 5 9 5 9zM10 10a2 2 0 100-4 2 2 0 000 4z',
  phone: 'M5 3.5h3l1.5 4-2 1.2a8 8 0 003.8 3.8l1.2-2 4 1.5v3a1.5 1.5 0 01-1.6 1.5A13 13 0 013.5 5.1 1.5 1.5 0 015 3.5z',
  edit: 'M4 16h3l8.5-8.5-3-3L4 13zM11 6l3 3',
  alert: 'M10 3.5l7.5 13h-15zM10 8.5v3.5M10 14.3v.2',
  play: 'M6.5 4.5v11l9-5.5z',
  flag: 'M5 17V3.5M5 4h10v6.5H5',
  pipe: 'M3.5 6.5h9M3.5 10h13M3.5 13.5h6M14 4.5l2.5 2-2.5 2',
  quote: 'M5 9.5h3.5v4H5v-1.5c0-2 .8-3.5 2.5-4.5M11.5 9.5H15v4h-3.5v-1.5c0-2 .8-3.5 2.5-4.5',
  door2: 'M4 17h12M6 17V3.5h8V17',
  gear: 'M10 12.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4',
  download: 'M10 3.5v9M6 9l4 4 4-4M4 16.5h12',
  trophy: 'M6.5 3.5h7v4a3.5 3.5 0 01-7 0zM6.5 5H3.5c0 2 1 3.5 3.2 3.5M13.5 5h3c0 2-1 3.5-3.2 3.5M10 11v3M7 16.5h6',
  vote: 'M3.5 11.5h13v5h-13zM6.5 11.5l3-7 5 2-2 5',
  plus: 'M10 4v12M4 10h12',
  minus: 'M4 10h12',
  map: 'M3 5.5l4.5-2 5 2 4.5-2v11l-4.5 2-5-2-4.5 2zM7.5 3.5v11M12.5 5.5v11',
  volume: 'M3.5 8v4h3l4 3.5v-11L6.5 8zM13.5 7.5a3.5 3.5 0 010 5M15.5 5a6.5 6.5 0 010 10',
  mute: 'M3.5 8v4h3l4 3.5v-11L6.5 8zM14 8l4 4M18 8l-4 4',
  dot: 'M10 11a1 1 0 100-2 1 1 0 000 2z',
};

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 18, style, className }: { name: IconName | string; size?: number; style?: CSSProperties; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" style={style} className={className} aria-hidden>
      <path d={PATHS[name] ?? PATHS.dot} />
    </svg>
  );
}
