import type { ReactNode } from "react";

const paths: Record<string, ReactNode> = {
  home: <><path d="m3 11 9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/></>,
  mood: <><path d="M12 20v-8"/><path d="M12 15C5 16 3 12 3 6c6 0 10 4 9 9ZM12 12c-1-6 3-9 9-9 0 6-3 10-9 9Z"/></>,
  day: <><rect x="4" y="5" width="16" height="16" rx="3"/><path d="M8 3v4m8-4v4M4 10h16m-11 5 2 2 4-4"/></>,
  bell: <><path d="M5 16c2-2 2-4 2-7a5 5 0 0 1 10 0c0 3 0 5 2 7l1 2H4Z"/><path d="M10 21h4"/></>,
  link: <><path d="m9 15 6-6m-1-2 2-2a4 4 0 0 1 5 6l-3 3m-4 3-2 2a4 4 0 0 1-6-6l3-3"/></>,
  arrow: <path d="M4 12h15m-6-6 6 6-6 6"/>,
  chevron: <path d="m9 5 7 7-7 7"/>,
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/></>,
  drop: <path d="M12 2C10 6 5 11 5 15a7 7 0 0 0 14 0c0-4-5-9-7-13Z"/>,
  soil: <><path d="M3 14h18l-2 6H5Zm9 0v-4"/><path d="M12 11c-5 0-6-3-6-6 4 0 7 2 6 6Zm0-2c0-4 2-6 6-6 0 4-2 6-6 6Z"/></>,
  temp: <><path d="M9 14V6a3 3 0 0 1 6 0v8a5 5 0 1 1-6 0Z"/><path d="M12 8v9"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></>,
  heart: <path d="M12 20C8 17 3 14 3 9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 5-5 8-9 11Z"/>,
  spark: <><path d="m11 3 2.2 6.6 6.8 2.4-6.8 2.4L11 21l-2.2-6.6L2 12l6.8-2.4ZM19 2v4m-2-2h4"/></>,
  close: <path d="m5 5 14 14M19 5 5 19"/>,
};
export type GardenIconName = keyof typeof paths;
export default function GardenIcon({name, size=22}: {name:GardenIconName; size?:number}) {
  return <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}
