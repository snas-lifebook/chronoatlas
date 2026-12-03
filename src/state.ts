// 단일 연도 상태 + URL 동기화 (F2·F8, TASKS 1.1). 뷰는 이 store만 구독한다 — 뷰끼리 직접 부르지 않는다(PLAN "한 상태, 네 뷰").
import type { Skin } from './map/style'; // 타입만 — 빌드에서 지워진다(state.ts는 런타임 의존이 없다)

export type View = '2d' | '3d';
export type HudMode = 'full' | 'slim' | 'off';
export interface State {
  year: number;
  sel: string | null;        // 선택 객체 id (type:슬러그)
  layers: string[] | null;   // null = 데이터셋 manifest 기본 레이어
  view: View;
  ds: string;
  scene: string | null;      // 장면 프리셋 id
  // 카메라(R35). 지도가 moveend에서 써 넣고 URL로 나간다 — '링크 복사'가 지금 화면을 담는다.
  // null = 아직 정해진 적 없음(장면·manifest 기본값을 쓴다).
  center: [number, number] | null;
  zoom: number | null;
  pitch: number | null;
  bearing: number | null;
  skin: Skin;                // 지도 스킨. 테마(밝게/어둡게)와 별개 축이다(DESIGN P12)
  board: string | null;      // 말판 id (R37). null = 꺼짐
  phase: number;             // 말판 페이즈 t. board가 있을 때만 의미
  present: boolean;          // 발표 모드. 크롬을 숨기고 [ ] 로 장면을 넘긴다
  slide: boolean;            // 슬라이드 모드(?slide=1). 발표 모드를 포함하고, 지도 글자와 설명창을 키운다(2026-12-03)
  hud: HudMode | null;       // 발표 설명창 단계(?hud=full|slim|off). null = 화면 크기에 맡긴다
  strip: boolean | null;     // 재위 띠(p1820 장면 아래). ?strip=1|0. null = 발표 모드는 켜고 슬라이드 모드는 끈다(지도가 먼저)
  panel: string | null;      // 도식 패널 강제(?panel=tetrarchy). null = 장면 연도가 정한다
  lines: boolean;            // 선(국경·성벽·도로·화살표) 보이기. 강·경로·속주·그래프는 제 토글이 있다(River 2026-09-18 「선들도 보거나 가릴 수 있어야」)
}
export interface Scene {
  id: string; title: string; year: number;
  to?: number /* 재생·MP4 구간 끝 */; sel?: string | null;
  center?: [number, number]; zoom?: number; pitch?: number; bearing?: number;
  view?: View;                     // 판도(탑다운)와 원정(입체)을 장면이 직접 고른다
  skin?: Skin; layers?: string[];  // R35 북마크: 스킨·켜진 레이어까지 담는다
  group?: string;                  // 프로젝트(발표자) 묶음. 장면 탭에서 머리글이 된다
  note?: string;
  board?: string; phase?: number;  // 말판 북마크 (R37)
  micro?: string;                  // 미시지도 id. 있으면 줌 문턱과 무관하게 그 지도가 켜진다 (OVERHAUL §3.2, R47)
  lines?: boolean;                 // 선 감춘 채 저장한 북마크(2026-09-18)
  hatchColors?: 'p1820-tetrarchy';  // 사선을 사람 색 대신 편 색으로(p20panels.sideHatchColors). 다른 묶음은 그대로
  panel?: 'none';                  // 'none' = 이 장면에서는 연도가 맞아도 사두정치 도식을 자동으로 띄우지 않는다(동방 전선처럼 도식이 초점을 가리는 장면). ?panel=tetrarchy 는 그래도 띄운다
  core?: boolean;                 // 발표 핵심 장. 그룹에 하나라도 있으면 ◀▶가 핵심만 밟는다, 나머지는 장면 고르기로 바로 간다(2026-10-25 River)
  events?: string[];               // 장면 의미체계(R53, OVERHAUL-IV): 이 장면이 다루는 정본 사건 id. 인스펙터가 사건 → 장면, HUD가 장면 → 사건으로 잇는다. 시대는 연도로 계산한다
}

/** 장면이 평면을 시키면 눕히고, 각도가 있으면 세운다. view가 있으면 그게 이긴다. */
export function viewOfScene(scene: Scene, fallback: View): View {
  if (scene.view === '2d' || scene.view === '3d') return scene.view;
  if (scene.pitch === 0) return '2d';
  if (scene.pitch != null && scene.pitch > 0) return '3d';
  return fallback;
}

/** 탑다운(pitch 0)을 '마지막 입체 각도'로 기억하면 V가 다시 눕힌 채로 돌아온다. */
export function rememberPitch3d(prev: number, pitch: number, view: View): number {
  if (view !== '3d' || pitch < 15) return prev;
  return pitch;
}

export const DEFAULTS: State = { year: -60, sel: null, layers: null, view: '3d', ds: 'rome', scene: null, center: null, zoom: null, pitch: null, bearing: null, skin: 'light', board: null, phase: 0, present: false, slide: false, hud: null, strip: null, panel: null, lines: true };

const KEYS: Record<string, keyof State> = { y: 'year', sel: 'sel', layers: 'layers', view: 'view', ds: 'ds', scene: 'scene', c: 'center', z: 'zoom', p: 'pitch', b: 'bearing', skin: 'skin', board: 'board', bt: 'phase', present: 'present', slide: 'slide', hud: 'hud', strip: 'strip', panel: 'panel', lines: 'lines' };

// 카메라 반올림. 상태에 들어가기 전에 깎는다 — URL을 짧게 하고, 부동소수 잡음으로
// store.set이 매번 "바뀌었다"고 판정해 리렌더가 도는 것을 막는다.
export const roundCam = (c: { lng: number; lat: number }, zoom: number, pitch: number, bearing: number) => ({
  center: [Math.round(c.lng * 1e4) / 1e4, Math.round(c.lat * 1e4) / 1e4] as [number, number],
  zoom: Math.round(zoom * 10) / 10,
  pitch: Math.round(pitch),
  bearing: Math.round(bearing),
});

const flag = (v: string | null) => v === '1' || v === 'true';

export function parseState(search: string, defaults: State = DEFAULTS): State {
  const q = new URLSearchParams(search);
  const year = Number(q.get('y'));
  const view = q.get('view');
  // 빈 문자열을 거른다 — Number('')는 0이라 ?z= 가 줌 0으로 통과한다
  const num = (k: string) => { const v = q.get(k); return v ? (Number.isFinite(Number(v)) ? Number(v) : null) : null; };
  const c = q.get('c')?.split(',').map(Number);
  return {
    year: q.has('y') && Number.isInteger(year) ? year : defaults.year,
    sel: q.get('sel') || defaults.sel,
    layers: q.get('layers') ? q.get('layers')!.split(',').filter(Boolean) : defaults.layers,
    view: view === '2d' || view === '3d' ? view : defaults.view,
    ds: q.get('ds') || defaults.ds,
    scene: q.get('scene') || defaults.scene,
    center: c?.length === 2 && c.every(Number.isFinite) ? [c[0], c[1]] : defaults.center,
    zoom: num('z') ?? defaults.zoom,
    pitch: num('p') ?? defaults.pitch,
    bearing: num('b') ?? defaults.bearing,
    skin: (q.get('skin') as Skin) || defaults.skin,
    board: q.get('board') || defaults.board,
    phase: (() => { const n = Number(q.get('bt')); return q.has('bt') && Number.isInteger(n) ? n : defaults.phase; })(),
    present: flag(q.get('present')) || flag(q.get('slide')),   // 슬라이드는 발표를 포함한다
    slide: flag(q.get('slide')),
    hud: (['full', 'slim', 'off'] as const).find(h => h === q.get('hud')) ?? defaults.hud,
    strip: q.get('strip') === '1' ? true : q.get('strip') === '0' ? false : defaults.strip,
    panel: q.get('panel') || defaults.panel,
    lines: q.get('lines') !== '0',
  };
}

export function serializeState(s: State, defaults: State = DEFAULTS): string {
  const q = new URLSearchParams();
  for (const [k, f] of Object.entries(KEYS)) {
    const v = s[f], d = defaults[f];
    if (v == null || JSON.stringify(v) === JSON.stringify(d)) continue;
    if (typeof v === 'boolean') { q.set(k, v ? '1' : '0'); continue; }
    q.set(k, Array.isArray(v) ? v.join(',') : String(v));
  }
  const str = q.toString();
  return str ? `?${str}` : '';
}

export function createStore(initial: State) {
  let state = initial;
  const subs = new Set<(s: State) => void>();
  return {
    get: () => state,
    set(patch: Partial<State>) {
      const next = { ...state, ...patch };
      if (JSON.stringify(next) === JSON.stringify(state)) return;
      state = next;
      subs.forEach(fn => fn(state));
    },
    subscribe(fn: (s: State) => void) { subs.add(fn); return () => subs.delete(fn); },
  };
}
export type Store = ReturnType<typeof createStore>;

// 장면 프리셋 적용. 우선순위는 **URL에 명시된 값 > 장면값 > 지금 값**이다.
// '링크 복사'는 location.href를 그대로 복사하는데 scene은 한 번 박히면 지워지지 않아
// 공유 링크가 늘 ?y=...&scene=... 꼴이 된다. 이 우선순위가 없으면 받는 사람 화면이
// 언제나 장면의 기본값으로 되돌아간다(완료 판정 8).
// search를 안 주면(장면 탭 클릭) 장면값을 그대로 전부 적용한다.
export function applyScene(store: Store, scene: Scene, search = '') {
  const q = new URLSearchParams(search), cur = store.get();
  const hasYear = q.has('y') && Number.isInteger(Number(q.get('y'))); // parseState와 같은 판정
  store.set({
    year: hasYear ? cur.year : scene.year,
    sel: q.has('sel') ? cur.sel : scene.sel ?? null,
    scene: scene.id,
    center: q.has('c') ? cur.center : scene.center ?? cur.center,
    zoom: q.has('z') ? cur.zoom : scene.zoom ?? cur.zoom,
    pitch: q.has('p') ? cur.pitch : scene.pitch ?? cur.pitch,
    bearing: q.has('b') ? cur.bearing : scene.bearing ?? cur.bearing,
    view: q.has('view') ? cur.view : viewOfScene(scene, cur.view),
    skin: q.has('skin') ? cur.skin : scene.skin ?? cur.skin,
    layers: q.has('layers') ? cur.layers : scene.layers ?? cur.layers,
    board: q.has('board') ? cur.board : scene.board ?? null,
    phase: q.has('bt') ? cur.phase : scene.phase ?? 0,
    lines: q.has('lines') ? cur.lines : scene.lines ?? true,
  });
}

// 지금 화면을 장면 프리셋 한 조각으로. data/scenes/<ds>.json 에 붙여넣는다(R35).
// 서버가 없으니 저장은 URL과 파일뿐이다 — 이 함수는 '파일' 쪽 산출물을 만든다.
export function bookmarkOf(s: State, opts: { id: string; title: string; group?: string; layers: string[] }): Scene {
  return {
    id: opts.id, title: opts.title, ...(opts.group ? { group: opts.group } : {}),
    year: s.year, sel: s.sel,
    ...(s.center ? { center: s.center } : {}), ...(s.zoom != null ? { zoom: s.zoom } : {}),
    ...(s.pitch != null ? { pitch: s.pitch } : {}), ...(s.bearing != null ? { bearing: s.bearing } : {}),
    ...(s.view !== DEFAULTS.view ? { view: s.view } : {}),
    skin: s.skin, layers: opts.layers,
    ...(s.board ? { board: s.board, phase: s.phase } : {}),
    ...(s.lines === false ? { lines: false } : {}),
  };
}

// URL ↔ store. 뒤로가기(popstate)는 store로, store 변경은 replaceState로(히스토리 오염 0).
export function bindUrl(store: Store) {
  let syncing = false;
  store.subscribe(s => { if (!syncing) history.replaceState(null, '', serializeState(s) || location.pathname); });
  addEventListener('popstate', () => {
    // ds는 main.tsx가 부팅 때 한 번 읽어 데이터셋을 통째로 받는다. 뒤로가기로 ds가 바뀌면
    // 상태만 갈아끼울 수 없다. 안 그러면 주소는 초한지인데 화면은 로마인 채로 남는다.
    if (parseState(location.search).ds !== store.get().ds) { location.reload(); return; }
    syncing = true; store.set(parseState(location.search)); syncing = false;
  });
}
