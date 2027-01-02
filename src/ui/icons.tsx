import type { ReactNode } from 'react';
import type { NodeType } from '../core/nodes';

const PATHS = {
  select: <path d="M4 2.500l8.500 5-3.700.9L7 12.500z" />,
  translate: <path d="M8 1.500v13M1.500 8h13M6.200 3.300L8 1.500l1.800 1.800M6.200 12.700L8 14.500l1.800-1.800M3.300 6.200L1.500 8l1.800 1.800M12.700 6.200L14.500 8l-1.800 1.800" />,
  rotate: <path d="M13.500 8a5.500 5.500 0 1 1-1.700-4M13.500 1.500V4.500h-3" />,
  scale: <path d="M2.500 9v4.500H7V9zM9 2.500h4.500V7M13.500 2.500L8.500 7.500" />,
  undo: <path d="M5.500 3L2.500 6l3 3M2.500 6h7a4 4 0 0 1 0 8H6" />,
  redo: <path d="M10.500 3l3 3-3 3M13.500 6h-7a4 4 0 0 0 0 8H10" />,
  magnet: <path d="M3 2.500v5.500a5 5 0 0 0 10 0V2.500h-3V8a2 2 0 0 1-4 0V2.500zM3 5h3M10 5h3" />,
  eye: <><path d="M1.500 8S4 3.500 8 3.500 14.500 8 14.500 8 12 12.500 8 12.500 1.500 8 1.500 8z" /><circle cx="8" cy="8" r="2" /></>,
  eyeOff: <path d="M1.500 7S4 11 8 11s6.500-4 6.500-4M4 10l-1 1.800M8 11v2M12 10l1 1.800" />,
  lock: <path d="M3.500 7.500h9v6h-9zM5.500 7.500V5a2.500 2.500 0 0 1 5 0v2.500" />,
  unlock: <path d="M3.500 7.500h9v6h-9zM5.500 7.500V5a2.500 2.500 0 0 1 4.800-1" />,
  chevron: <path d="M6 4l4 4-4 4" />,
  plus: <path d="M8 3v10M3 8h10" />,
  group: <path d="M1.500 4h4.500l1.500 1.500h7v7.500h-13z" />,
  character: <path d="M5.500 1.500h5v4h-5zM5 5.500h6v5H5zM5 5.500H2.500v5H5M11 5.500h2.500v5H11M5.500 10.500v4h5v-4M8 10.500v4" />,
  bone: <path d="M5.500 2.500h5v11h-5zM5.500 10.500h5" />,
  model: <path d="M2 8.500l3.500-1.800L9 8.500v3.700L5.500 14 2 12.200zM7 4l3.500-1.800L14 4v3.700l-3.500 1.800M7 4l3.500 1.800L14 4M7 4v2M10.500 5.800v3.500M2 8.500l3.500 1.800L9 8.500M5.500 10.300V14" />,
  cube: <path d="M8 3l4.500 2.300v5.400L8 13l-4.500-2.300V5.300z" />,
  box: <path d="M8 1.500l6 3v7l-6 3-6-3v-7zM2 4.500l6 3 6-3M8 7.500v7" />,
  item: <path d="M13.500 2.500l-1 3.500-6 6-2.500-2.500 6-6zM3 8.500l4.500 4.500M5 10.700L2.500 13.500" />,
  text: <path d="M2.500 3.500h9M7 3.500v9M13.500 5.500v7l-1.500 1.500" />,
  blocks: <path d="M8 1.500l3 1.500v3l-3 1.500-3-1.500V3zM5 6l-3 1.500v4L5 13l3-1.500 3 1.500 3-1.500v-4L11 6M8 7.500v4M5 9v4M11 9v4" />,
  plant: <path d="M8 14.500V7M8 9.500C5 9.500 3.500 8 3.500 5 6.500 5 8 6.500 8 9.500zM8 7c0-3 1.500-4.500 4.500-4.500C12.500 5.500 11 7 8 7zM5 14.500h6" />,
  water: <path d="M1.500 5.500c2-2 3.500-2 5 0s3 2 4.500 0 2.500-1.500 3.500-.5M1.500 10.500c2-2 3.500-2 5 0s3 2 4.500 0 2.500-1.500 3.500-.5" />,
  clouds: <path d="M1.500 12.500V9h3V6h3V3.500h4V7h3v5.500z" />,
  moon: <path d="M6 2.500h5v2H8.500v5h5v2h-2v2h-6v-2h-2v-7h2z" />,
  effect: <path d="M8 14.500c-3 0-4.500-1.800-4.500-4.200C3.500 7.500 6 6.500 6 3.500c2 .8 2.800 2 2.800 3.700.7-.4 1-1 1-1.900 1.700 1.300 2.700 3 2.700 5 0 2.400-1.500 4.200-4.500 4.200z" />,
  shaft: <path d="M4.500 1.500v11.500M11.500 1.500v11.500M7 4v8M9.300 2v10M2.500 13l5.500 1.800L13.500 13M4.500 13l3.500 1 3.500-1" />,
  pack: <path d="M2 2h12v12H2zM2 6h4M6 2v4M10 6h4M10 6v4M6 10h4M6 10v4" />,
  window: <path d="M2 3h12v10H2zM2 5.500h12M9 11h3" />,
  update: <path d="M8 2v8M4.800 7L8 10.200 11.200 7M2.500 13.500h11" />,
  settings: <><path d="M6.800 1.500h2.400l.4 1.900 1.300.700 1.800-.700 1.200 2.100-1.400 1.300v1.400l1.400 1.300-1.200 2.100-1.800-.700-1.300.700-.4 1.900H6.800l-.4-1.900-1.300-.700-1.800.700-1.200-2.100 1.400-1.300V6.800L2.100 5.500l1.200-2.100 1.800.700 1.300-.700z" /><circle cx="8" cy="7.500" r="2" /></>,
  search: <><circle cx="7" cy="7" r="4" /><path d="M10 10l3.500 3.500" /></>,
  mob: <path d="M2.500 2.500h3v2h5v-2h3v11h-11zM5 7.500h1.500M9.500 7.500H11M6.500 10.500h3" />,
  star: <path d="M8 1.800l1.900 4 4.300.500-3.200 3 .900 4.300L8 11.500l-3.900 2.100.900-4.300-3.200-3 4.300-.500z" />,
  home: <path d="M2 8l6-5.500L14 8M3.500 7v6.500h3.500V10h2v3.500h3.500V7" />,
  folder: <path d="M1.500 3.500h4.500l1.500 2h7v7.500h-13z" />,
  close: <path d="M4 4l8 8M12 4l-8 8" />,
  plane: <path d="M1.500 10.500l5-6h8l-5 6z" />,
  sun: <><circle cx="8" cy="8" r="2.800" /><path d="M8 1v2M8 13v2M1 8h2M13 8h2M3 3l1.400 1.400M11.600 11.600L13 13M13 3l-1.400 1.400M4.400 11.600L3 13" /></>,
  stage: <path d="M2 2.500h12v5.500c0 2-1 3-2 3.500l2 2H2l2-2C3 11 2 10 2 8z" />,
  help: <path d="M5.500 6a2.500 2.500 0 1 1 3.700 2.200C8.300 8.700 8 9.200 8 10M8 12.200v.6" />,
  particles: <path d="M3 3h1.500v1.500H3zM10 2h2v2h-2zM6.500 7h2.500v2.500H6.500zM2.500 11h2v2h-2zM12 9.500h1.500V11H12zM9.500 13H11" />,
  rim: <><path d="M9.500 2.500a5.500 5.500 0 0 1 0 11" /><path d="M7.500 4.500a3.500 3.500 0 1 0 0 7M12.500 2l1.500-1M14 8h1.500M12.500 14l1.500 1" /></>,
  point: <path d="M6 11.500c0-1.500-2-2.300-2-5a4 4 0 0 1 8 0c0 2.700-2 3.500-2 5zM6.500 14h3" />,
  spot: <path d="M6 2h4l1 4H5zM5 6l-3 8M11 6l3 8M8 8v5" />,
  camera: <path d="M1.500 4.500h8.500v7H1.500zM10 7l4.500-2.500v7L10 9z" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;
// Jeder Knotentyp braucht ein Symbol: Fehlt eines, meldet es der Compiler hier.
export const nodeIcon = (t: NodeType): IconName => t;

export const Icon = ({ name }: { name: IconName }) => (
  <svg className="icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.300" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
    {PATHS[name]}
  </svg>
);
