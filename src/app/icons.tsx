// 도구 막대 아이콘 한 벌: 16px, 선 1.5, currentColor. 유니코드 기호가 글꼴마다 굵기·크기가 달랐다.
const svg = (d: string) => <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
export const ICON = {
  home: svg('M2.5 7.5 8 3l5.5 4.5M4 6.5V13h8V6.5'),
  play: svg('M5 3.5v9l7-4.5z'),
  pause: svg('M5.5 3.5v9M10.5 3.5v9'),
  view: svg('M8 2.5 14 8l-6 5.5L2 8z'),
  search: svg('M7 11.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM10.5 10.5 13.5 13.5'),
  present: svg('M2.5 3h11v8h-11zM8 11v2.5M5.5 13.5h5'),
  labels: svg('M3 3h5l5 5-5 5-5-5zM6 6h.01'),
  download: svg('M8 2.5v8M4.5 7.5 8 11l3.5-3.5M3 13.5h10'),
  data: svg('M3 4.5c0-2.5 10-2.5 10 0s-10 2.5-10 0v7c0 2.5 10 2.5 10 0v-7M3 8c0 2.5 10 2.5 10 0'),
  video: svg('M2.5 4h8v8h-8zM10.5 7l3-2v6l-3-2'),
  full: svg('M3 6V3h3M10 3h3v3M13 10v3h-3M6 13H3v-3'),
  help: svg('M6 6a2 2 0 1 1 3 1.7c-.7.4-1 .8-1 1.6M8 12h.01'),
  info: svg('M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM8 7.5V11M8 5h.01'),
  book: svg('M8 4c-1.5-1.2-3.5-1.3-5.5-.8v9c2-.5 4-.4 5.5.8 1.5-1.200 3.500-1.300 5.500-.8v-9c-2-.500-4-.400-5.500.8zM8 4v9'),
};
