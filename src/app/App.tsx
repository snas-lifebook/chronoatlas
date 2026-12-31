// 앱 셸 (DESIGN v3 §2, TASKS 1.8): 풀블리드 지도 위에 떠 있는 astryx 카드 5 + 타임라인 띠 + 각주 줄. 상태는 store 하나.
import { territorySel } from '../object';
import { ICON } from './icons';
import { useEffect, useRef, useSyncExternalStore, useState, useMemo, useCallback, lazy } from 'react';
import { Card, SegmentedControl, SegmentedControlItem, Switch, Text, Badge, Button, IconButton, Kbd } from '@astryxdesign/core';
import type { Dataset } from '../schema';
import { type Store, type Scene, type HudMode, applyScene, bookmarkOf, DEFAULTS } from '../state';
import { scenePrefs, setScenePref } from '../scenePrefs';
import { createEngine, allLayers, GROUP_COLOR, type Engine } from '../map/engine';
import { SKINS, chromeTone, type Skin } from '../map/style';
import { GROUP_LABEL } from '../graph/data';
// 검색·내보내기·콜아웃·그래프·QC·인스펙터·재생 바는 첫 화면에 필요 없다. 동적 청크로 뗀다(OVERHAUL §3.4 P0, R46).
const Search = lazy(() => import('./Search').then(m => ({ default: m.Search })));
const Promo = lazy(() => import('./Promo').then(m => ({ default: m.Promo })));
const Tour = lazy(() => import('./Tour').then(m => ({ default: m.Tour })));
const Inspector = lazy(() => import('./Inspector').then(m => ({ default: m.Inspector })));
const BattleBar = lazy(() => import('./BattleBar').then(m => ({ default: m.BattleBar })));
import { loadGraph, neighborsOf, type Graph } from '../graph/data';
import { yearBrief } from '../year';
import { phaseOf, pickBoard, type BoardData } from '../board';
import { peopleAtYear, peopleGeoJSON } from '../people';
import { PACK_EXTRA, PACK_BATTLES, PACK_CAST, PACK_EMBLEMS, PACK_MOVEMENTS, PACK_POLITY_COLORS, clientsAt, hiddenIds, legionsAt, packHatchAt, sceneBrief, loadSceneText, loadLegions, loadPack, packsFor, setHatchOverride } from '../packData';
import { setPersonTokenColors } from '../tokenColor';
import type { TetData, ReignData } from '../p20panels';
import { scenesInGroup, stepScene, presentGroupOf, presentGroups, groupOrder, isPresentGroup, PRESENT_GROUP, DETAIL_GROUP } from '../present';
import { legPhase, ROUTE_PHASES } from '../routes';
import { createBookmarks, BOOKMARK_GROUP } from '../bookmarks';
import { LIBRARY, libraryObject } from '../links';
import { shouldShowPromo, PROMO_KEY } from '../promo';
import { useNarrow } from './useNarrow';
import type { ResolvedCallout } from '../map/micro';
const Callouts = lazy(() => import('./Callouts').then(m => ({ default: m.Callouts })));
const MobileSheet = lazy(() => import('./MobileSheet').then(m => ({ default: m.MobileSheet })));
const BannerCard = lazy(() => import('./BannerCard').then(m => ({ default: m.BannerCard })));
const GraphPanel = lazy(() => import('./GraphPanel').then(m => ({ default: m.GraphPanel })));
// 점검 탭 같은 팀용 화면은 주소에 ?dev=1을 붙였을 때만 보인다
const DEV = new URLSearchParams(location.search).get('dev') === '1';
// 포인트 20 도식(2026-12-03): 사두정치 패널·재위 띠. 슬라이드/발표 때만 받는다(번들 게이트).
const Tetrarchy = lazy(() => import('./Tetrarchy').then(m => ({ default: m.Tetrarchy })));
const ReignStrip = lazy(() => import('./ReignStrip').then(m => ({ default: m.ReignStrip })));
const Qc = lazy(() => import('./Qc').then(m => ({ default: m.Qc })));
import { captionAt } from './caption';
import { Safe, Notice } from './Safe';
import './shell.css';

const fmt = (y: number) => (y < 0 ? `BC ${-y}` : `AD ${y}`);
const fmtKo = (y: number) => (y < 0 ? `기원전 ${-y}년` : `서기 ${y}년`);

// 레이어 카탈로그(P6): manifest.layers + 베이스맵 토글 + 데이터 없는 P1 레이어(흐리게).
const CATALOG: { id: string; label: string; p1?: boolean }[] = [
  { id: 'territory', label: '영토' }, { id: 'admin_regions', label: '속주' }, { id: 'settlements', label: '도시' },
  { id: 'battles', label: '전투' }, { id: 'movements', label: '이동 경로 (장면·발표)' },
  { id: 'relief', label: '지형 음영' }, { id: 'bathy', label: '수심' }, { id: 'rivers', label: '강·호수' }, { id: 'labels', label: '지명' },
  { id: 'wind', label: '바람', p1: true }, { id: 'current', label: '해류', p1: true }, { id: 'climate', label: '기후', p1: true }, { id: 'landmarks', label: '지형지물' }, { id: 'graph', label: '관계 그래프' },
  { id: 'people', label: '인물 위치' },
  { id: 'plains', label: '평야·곡창' },
  { id: 'board', label: '말판' },
];

type Theme = 'system' | 'light' | 'dark';
const readTheme = (): Theme => { try { return (localStorage.getItem('theme') as Theme) || 'system'; } catch { return 'system'; } };
const isDark = (t: Theme) => t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);

const MAP_KIND: Record<string, string> = { roma: '도시 지도', alexandria: '도시 지도', athens: '도시 지도', constantinople: '도시 지도', rubicon: '장소 지도', capri: '장소 지도' };

// 연도를 따로 보여 주는 자리에서는 제목 끝의 같은 연도를 뗀다. 범위(BC 48–47)는 남긴다.
const noYear = (t: string) => t.replace(/ · (BC|AD) \d+([~–]\d+)?$/, '');
export function App({ d, store, root, ds, scenes, boards }: { d: Dataset; store: Store; root: string; ds: string; scenes: Scene[]; boards: BoardData[] }) {
  const s = useSyncExternalStore(store.subscribe, store.get);
  const mapRef = useRef<HTMLDivElement>(null);
  const engRef = useRef<Engine | null>(null);
  // 즉석 북마크(R44): localStorage의 장면이 「내 북마크」 그룹으로 파일 장면에 합쳐진다. 엔진(syncDetailMaps)에는 파일 장면만 준다(micro는 파일 장면에만 있다).
  const bm = useMemo(() => createBookmarks(ds), [ds]);
  const [marks, setMarks] = useState<Scene[]>(() => bm.list());
  const [prefs, setPrefs] = useState(() => ({ ...scenePrefs }));
  const allScenes = useMemo(() => [...scenes, ...marks], [scenes, marks]);
  const allRef = useRef(allScenes); allRef.current = allScenes;   // 키 핸들러는 한 번만 붙는다. 최신 목록은 ref로
  const [newTitle, setNewTitle] = useState(''); const [newGroup, setNewGroup] = useState(''); const [importNote, setImportNote] = useState('');
  // 장면 의미체계(R53, OVERHAUL-IV): 객체 → 그 객체를 다루는 장면. 사건은 scene.events, 인물·장소는 scene.sel(장면의 주인공)로 잇는다.
  const scenesOf = useCallback((id: string) => allRef.current.filter(sc => sc.sel === id || sc.events?.includes(id)), []);
  // 좁은 화면 읽기 모드(R50): 시트 하나가 설명·콜아웃·객체·재생을 맡는다
  const narrow = useNarrow();
  const [microCallouts, setMicroCallouts] = useState<ResolvedCallout[]>([]);
  const [focusCallout, setFocusCallout] = useState<string | null>(null);
  const [, setTextTick] = useState(0);
  useEffect(() => { loadSceneText().then(() => setTextTick(t => t + 1)); }, []);   // 발표 설명문이 오면 HUD를 다시 그린다
  useEffect(() => { loadLegions().then(() => setDataTick(t => t + 1)); }, []);     // 군단 표가 오면 말의 병력 줄을 다시 세운다(자산 URL, R46)
  const [theme, setTheme] = useState<Theme>(readTheme);
  const [tab, setTab] = useState('maps');
  const [explorerOpen, setExplorerOpen] = useState(() => matchMedia('(min-width: 1024px)').matches);
  const [notice, setNotice] = useState<string | null>(null);
  const exportFailed = () => setNotice('내보내기를 하지 못했어요.');
  // 발표 설명창. **지도를 가린다는 지적**(River)에 세 단계와 좌우 전환을 붙였다.
  // slim에서도 연도와 말 이름은 남는다 — 「가려도 년도나 핵심 인물 정도는 뜨게」.
  // 좁은 화면에서는 **간략으로 시작한다.** 전체 설명창은 실측 620px이라 390px 폰에서
  // 화면을 통째로 덮어 지도가 한 픽셀도 안 보였다. H로 언제든 전체로 펼친다.
  // 단계는 store에 있어 ?hud=full|slim|off 로 링크된다. 값이 없으면 화면 크기가 정한다.
  const hud: HudMode = s.hud ?? (matchMedia('(max-width: 620px)').matches ? 'slim' : 'full');
  const setHud = (f: HudMode | ((x: HudMode) => HudMode)) => store.set({ hud: typeof f === 'function' ? f(store.get().hud ?? hud) : f });
  const [hudSide, setHudSide] = useState<'left' | 'right'>('left');
  const [playing, setPlaying] = useState(false);
  const [graph, setGraph] = useState<Graph | null>(null);
  const [searching, setSearching] = useState<false | 'find' | 'path'>(false);
  const [pathTo, setPathTo] = useState<string | null>(null); // F14: 선택 → 이 객체까지 최단 관계 경로
  const [exporting, setExporting] = useState<number | null>(null);
  const [dataTick, setDataTick] = useState(0); // 영토 버킷이 바뀌면 범례 다시
  // 지금 어느 미시 지도인가. Callouts가 `documentElement.dataset.micro`에 적는 값을 읽는다 —
  // 판정 로직을 두 군데 두면 갈린다(콜아웃은 줌 + 거리를 같이 본다).
  const [micro, setMicro] = useState<string | null>(null);
  // 범례는 **화면에 실제로 그려진 것**만 세는데(아래 legend), 그 판정은 지도가 한 번
  // 그려진 뒤에만 참이다. 첫 계산 때는 아직 아무것도 안 그려져 있어 전부 보여 주는
  // 쪽으로 떨어졌다 — 실측 23줄. idle에서 한 번 흔들어 다시 세게 한다.
  const [drawTick, setDrawTick] = useState(0);
  // 지도 스킨(P1 Azgaar식). 웹 UI 크롬은 안 바뀐다(P12).
  // 북마크가 스킨까지 담아야 해서 store에 있다 — URL로 나가고 URL에서 돌아온다(R35).
  const skin = s.skin, setSkin = (k: Skin) => store.set({ skin: k });
  // 스킨은 지도에 바로 입힌다(Azgaar식 미리보기). 크롬(카드·툴바)은 astryx 그대로 — P12는 'UI 토큰 불변'이지 '지도 불변'이 아니다. 내보내기는 보이는 그대로.
  useEffect(() => { document.documentElement.dataset.skin = skin; }, [skin]);   // 리본·카드 CSS가 스킨을 본다(OVERHAUL-II §3.2)
  const firstSkin = useRef(true);
  useEffect(() => { if (firstSkin.current) { firstSkin.current = false; return; } const eng = engRef.current; if (!eng) return; const cur = isDark(theme) ? 'dark' : 'light'; eng.setSkin(skin === cur ? null : skin); }, [skin]);
  const withSkin = <T,>(fn: () => Promise<T>): Promise<T> => fn();

  // 관계 그래프(2.1) + 「그 해」(R36): graph.json 지연 로드. 첫 페인트는 안 막는다(main.tsx의 Promise.all 밖이다).
  // 선택 없이도 받는다 — 「그 해의 인물·일」이 연도만 바뀌어도 필요하기 때문이다.
  // 어차피 첫 진입 장면이 카이사르를 고르고 있어 예전에도 늘 받아 왔다.
  const [promo, setPromo] = useState(() => { try { return shouldShowPromo(location.search, localStorage.getItem(PROMO_KEY)); } catch { return false; } });
  const [tour, setTour] = useState(() => {
    try {
      const q = new URLSearchParams(location.search);
      if (q.get('promo') === '0' || store.get().present) return false;
      return !localStorage.getItem('tour-seen-v1');
    } catch { return false; }
  });
  useEffect(() => { loadGraph(`${root}datasets/${ds}`).then(setGraph).catch(() => {}); }, []);
  // 자료실에서 ?sel=로 들어온 첫 진입(장면 없음): 그래프가 오면 그 객체로 카메라
  const centeredOnce = useRef(false);
  useEffect(() => {
    if (centeredOnce.current || !graph || !s.sel || s.scene) return; centeredOnce.current = true;
    const ll = graph.nodes.get(s.sel)?.lonlat; if (ll) engRef.current?.map.easeTo({ center: ll, zoom: Math.max(engRef.current!.map.getZoom(), 5.5), duration: 900, padding: { right: 380 } });
  }, [graph]);
  useEffect(() => {
    const eng = engRef.current; if (!eng) return;
    if (!s.sel || !graph || /^(landmark|territory):/.test(s.sel)) { eng.setEgo(null, '', []); return; }
    eng.setEgo(s.sel, graph.nodes.get(s.sel)?.name ?? '', neighborsOf(graph, s.sel, s.year));
  }, [s.sel, s.year, graph]);
  // zoom을 넘기는 이유: 같은 칸의 말을 벌리는 폭이 화면 기준이어야 한다(people.spreadDeg).
  const people = useMemo(() => peopleAtYear(s.year, { graph, movements: [...d.movements.features, ...PACK_MOVEMENTS], territory: d.territory.features, teaching: PACK_CAST, zoom: s.zoom ?? undefined, hidden: new Set(hiddenIds('settlements')) }), [s.year, s.zoom, graph, d, dataTick]);
  // 설명창은 **말을 가리지 않는 쪽**에 선다(QA 2026-09-17: 갈리아·최대 판도 51 장면에서 카이사르가 설명창 밑에 있었다). 장면이 바뀌어 카메라가 선 뒤 양쪽에 말이 몇 개 깔리는지 세어 적은 쪽으로. M으로 언제든 바꾼다
  useEffect(() => {
    if (!s.present || hud !== 'full') return;
    // 말은 그래프·교보재가 온 뒤에 서므로 1.5초에 없을 수 있다. 4초에 한 번 더 본다(2026-09-18 갈리아 장면에서 첫 판정이 빈 손이었다)
    const check = () => {
      const el = document.querySelector('.shell-present-hud') as HTMLElement | null; const map = engRef.current?.map; if (!el || !map) return;
      const r = el.getBoundingClientRect(); const W = map.getCanvas().clientWidth;
      // 말의 실제 자리는 그려진 people-dot(같은 칸의 말을 벌린 좌표)이다. people[].at은 벌리기 전 자리라 알레시아의 둘이 같은 점에 있다
      let dots: { x: number; y: number }[] = [];
      // 스킨 전환으로 스타일이 다시 서는 순간엔 층이 없다. 없는 층을 조회하면 MapLibre가 throw 대신 console.error를 낸다(try/catch로 못 막는다, 2026-09-21 라이브 스모크)
      if (!map.getLayer('people-dot')) return;
      try { dots = map.queryRenderedFeatures({ layers: ['people-dot'] }).map(f => map.project((f.geometry as { coordinates: [number, number] }).coordinates)); } catch { return; }
      const pts = dots.filter(p => p.y >= r.top - 40 && p.y <= r.bottom + 40);
      const inL = pts.filter(p => p.x <= r.width + 24 + 40).length, inR = pts.filter(p => p.x >= W - r.width - 24 - 40).length;
      if (inL > inR) setHudSide('right'); else if (inR > inL) setHudSide('left');
    };
    const t1 = setTimeout(check, 1500), t2 = setTimeout(check, 4000);   // flyTo(1.2초)가 끝난 뒤, 그리고 말이 선 뒤
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [s.scene, s.present, people]);
  useEffect(() => {
    const palette = Object.fromEntries(d.actors.map(a => [a.id, a.color]));
    engRef.current?.setPeople(peopleGeoJSON(people, palette, id => legionsAt(id, s.year), s.slide ? 1.5 : 1));   // 슬라이드: 수도 말과 이름표를 1.5배
  }, [people, d, s.year, s.slide, dataTick]);

  useEffect(() => { engRef.current = createEngine(mapRef.current!, d, store, root, ds, isDark(readTheme()), boards, scenes); engRef.current.onData(() => setDataTick(t => t + 1));
    engRef.current.map.on('idle', () => setDrawTick(t => t + 1)); (window as any).__ca = { map: engRef.current.map, store, clientsAt, boards, micro: () => engRef.current?.micro() ?? null, battle: () => engRef.current?.battle() ?? null }; /* 검수 스크립트(P13·P14)용 훅 */ return () => engRef.current?.map.remove(); }, []);
  // 슬라이드 모드: 지도 글자 1.6배(뒷자리에서 읽히게). 껐다 켜면 원래 크기로 돌아온다
  useEffect(() => {
    const map = engRef.current?.map; if (!s.slide || !map) return;
    let off: (() => void) | undefined, dead = false;
    import('./slide').then(m => { if (!dead) off = m.keepSlideScale(map, 1.6); }).catch(() => setNotice('슬라이드 글자 크기를 불러오지 못했어요.'));
    return () => { dead = true; off?.(); };
  }, [s.slide]);
  const firstTheme = useRef(true);
  useEffect(() => {
    document.documentElement.dataset.theme = isDark(theme) ? 'dark' : 'light';
    try { localStorage.setItem('theme', theme); } catch {}
    if (firstTheme.current) { firstTheme.current = false; return; } // 첫 스타일은 엔진 생성 때 이미 맞췄다
    const cur = isDark(theme) ? 'dark' : 'light';
    if (skin === 'light' || skin === 'dark') { setSkin(cur as Skin); engRef.current?.setDark(isDark(theme)); } // 테마 따라가는 스킨
    else { engRef.current?.setDark(isDark(theme)); engRef.current?.setSkin(skin); } // 고지도·신문톤·작전은 테마와 무관 — 다시 입힌다(재빌드 2회, 드문 일)
  }, [theme]);

  // 재생: 5년/350ms. 끝에 닿으면 멈춘다.
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => { const y = store.get().year + 5; if (y >= d.manifest.time.to) { setYear(d.manifest.time.to); setPlaying(false); } else setYear(y); }, 350);
    return () => clearInterval(t);
  }, [playing]);

  // 키보드 전부(DESIGN §2)
  const startPresentRef = useRef(() => {});
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      const st = store.get(), step = e.shiftKey ? 10 : 1;
      if (e.key === 'ArrowLeft') setYear(Math.max(d.manifest.time.from, st.year - step));
      else if (e.key === 'ArrowRight') setYear(Math.min(d.manifest.time.to, st.year + step));
      else if (e.key === ' ') { e.preventDefault(); setPlaying(p => !p); }
      else if (e.key === 'Escape') { if (!document.querySelector(':popover-open')) store.set({ sel: null }); }
      else if (e.key === '/' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) { e.preventDefault(); setSearching('find'); }
      else if (e.key === 'v' || e.key === 'V') store.set({ view: st.view === '2d' ? '3d' : '2d' }); // '3'은 레이어 3(도시)와 충돌해 V로
      else if (e.key === 'l' || e.key === 'L') store.set({ lines: !st.lines });   // 선 토글(2026-09-18)
      else if (e.key === 'f' || e.key === 'F') { if (st.present) exitPresent(); else startPresentRef.current(); }
      // H 설명창 접기(전체 → 간략 → 숨김 → 전체) · M 좌우 옮기기. 발표 중에 손이 가는 키다.
      else if (e.key === 'h' || e.key === 'H') setHud(x => (x === 'full' ? 'slim' : x === 'slim' ? 'off' : 'full'));
      else if (e.key === 'm' || e.key === 'M') setHudSide(x => (x === 'left' ? 'right' : 'left'));
      else if (e.key === '[' || e.key === ']') {
        e.preventDefault();
        const group = presentGroupOf(allRef.current, st.scene);
        const next = stepScene(scenesInGroup(allRef.current, group), st.scene, e.key === ']' ? 1 : -1);
        if (next) goScene(next);
      }
      else if (/^[1-9]$/.test(e.key)) { const l = CATALOG.filter(c => !c.p1)[Number(e.key) - 1]; if (l) toggleLayer(l.id); }
      else if ((e.key === 'p' || e.key === 'P') && st.board) { const b = engRef.current?.battle(); if (b) (b.playing() ? b.pause() : b.play()); }   // 전투 재생(R54)
      else if ((e.key === '.' || e.key === ',') && st.board) { const b = engRef.current?.battle(); if (b) { const v = e.key === '.' ? Math.floor(b.t()) + 1 : Math.ceil(b.t()) - 1; b.seek(v); store.set({ phase: Math.max(0, Math.min(v, b.board()!.phases.length - 1)) }); } }
    };
    addEventListener('keydown', onKey); return () => removeEventListener('keydown', onKey);
  }, []);

  const on = new Set(s.layers ?? allLayers(d));
  const toggleLayer = (id: string) => {
    const st = store.get();
    if (id === 'board') {
      if (st.board) { store.set({ board: null, phase: 0 }); return; }
      const b = pickBoard(boards, st.year); if (!b) return;
      store.set({ board: b.id, phase: 0, year: b.year, center: b.center, zoom: b.zoom ?? 11, bearing: b.bearing ?? 0, pitch: 0 });
      return;
    }
    const cur = new Set(st.layers ?? allLayers(d)); cur.has(id) ? cur.delete(id) : cur.add(id); store.set({ layers: [...cur] });
  };
  const goScene = (sc: Scene) => { applyScene(store, scenePrefs.focus ? sc : { ...sc, sel: undefined }); engRef.current?.flyTo(sc); };
  // 세부 지도에서 「↩ 발표」가 돌아갈 그룹. 발표 그룹이 하나(카이사르 팩)일 때는 상수였는데 포인트 묶음이 생겨 **왔던 그룹**을 기억한다(R59).
  const lastPresentRef = useRef(PRESENT_GROUP);
  useEffect(() => { const g = presentGroupOf(allScenes, s.scene); if (isPresentGroup(g)) lastPresentRef.current = g; }, [s.scene, allScenes]);
  // 발표 시작: 보던 장면이 발표·세부 장면이면 그 자리에서, 아니면 마지막 발표 그룹의 첫 장부터(HUD 제목과 지도가 어긋나지 않게).
  // 사람이 연도를 장면 구간 밖으로 옮기면 메인 지도다. 발표 중에는 장면을 지킨다
  const setYear = (year: number) => {
    const st = store.get(), sc = allRef.current.find(x => x.id === st.scene);
    store.set(sc && !st.present && (year < sc.year || year > (sc.to ?? sc.year)) ? { year, scene: null } : { year });
  };
  // 발표가 바꾼 지도 모양(레이어·평면·스킨)은 끝낼 때 되돌린다. 발표 주소로 바로 온 사람은 기본값으로
  const beforeRef = useRef({ layers: DEFAULTS.layers, view: DEFAULTS.view, skin: DEFAULTS.skin });
  const exitPresent = () => store.set({ present: false, slide: false, scene: null, ...beforeRef.current });
  const startPresent = () => {
    const st = store.get(), g = curScene?.group;
    beforeRef.current = { layers: st.layers, view: st.view, skin: st.skin };
    if (!g || !(isPresentGroup(g) || g === DETAIL_GROUP || g === BOOKMARK_GROUP)) { const first = scenesInGroup(allScenes, lastPresentRef.current)[0]; if (first) goScene(first); }
    store.set({ present: true });
  };
  startPresentRef.current = startPresent;
  // 포인트 묶음 교보재(p12·p345·p911)는 그 해나 그 장면에 들어설 때 받는다(R59). 처음 받은 묶음만 엔진을 다시 싣고 말·범례를 다시 센다.
  useEffect(() => {
    for (const id of packsFor(s.year, s.scene)) loadPack(id).then(fresh => { if (fresh) { engRef.current?.refreshPack(); setDataTick(t => t + 1); } });
  }, [s.year, s.scene]);
  // 말판·세부 지도에 들어서면 목록을 접는다
  useEffect(() => { if (s.board || micro) setExplorerOpen(false); }, [s.board, micro]);
  // dataTick: 영토 버킷이 바뀌면 d.territory.features가 통째로 갈린다 — 그때 다시 센다.
  const brief = useMemo(() => yearBrief(s.year, { graph, territory: d.territory.features, events: d.events, battles: [...d.battles.features, ...PACK_BATTLES] }),
    [s.year, graph, dataTick]);
  // 북마크 복사(R35). 제목·그룹은 사람이 파일에서 고치는 자리라 여기선 기본값만 채운다 — 지어내지 않는다.
  const [copied, setCopied] = useState<'url' | 'json' | null>(null);
  const copy = async (kind: 'url' | 'json', text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(kind); setTimeout(() => setCopied(null), 2400); } catch { /* 권한 없으면 조용히 */ }
  };
  const bookmarkId = () => {
    const st = store.get();
    return `${st.sel ? st.sel.split(':').slice(1).join(':') : 'view'}-${st.year < 0 ? `bc${-st.year}` : `ad${st.year}`}`;
  };
  const bookmarkTitle = () => [fmtKo(store.get().year), captionAt(d.events, store.get().year)].filter(Boolean).join(' · ');
  // 장면 탭은 프로젝트(발표자)별로 묶는다. group이 없으면 「장면」 한 덩어리(R35).
  const sceneGroups = useMemo(() => {
    const m = new Map<string, Scene[]>();
    // 세부 지도는 「지도·전투」 탭에 있다. 여기 또 넣지 않는다.
    for (const sc of allScenes) if (sc.group !== DETAIL_GROUP) (m.get(sc.group ?? '장면') ?? m.set(sc.group ?? '장면', []).get(sc.group ?? '장면')!).push(sc);
    return [...m].sort((a, b) => groupOrder(a[0]) - groupOrder(b[0]));
  }, [allScenes]);
  const curScene = useMemo(() => allScenes.find(sc => sc.id === s.scene) ?? null, [allScenes, s.scene]);

  // 「지도·전투」 탭(River 2026-12-30): 세부 지도를 가진 장면을 전투·도시·장소로, 그 아래 정본 전투를 연대순으로.
  const detailGroups = useMemo(() => {
    const inMap = scenes.filter(sc => sc.micro).sort((a, b) => a.year - b.year);
    return ['전투 지도', '도시 지도', '장소 지도'].map(k => [k, inMap.filter(sc => (MAP_KIND[sc.micro!] ?? '전투 지도') === k)] as const).filter(g => g[1].length);
  }, [scenes]);
  // 여러 곳에서 치른 전쟁은 점이 여럿(#2…)이다. 첫 점만 올린다.
  const battleList = useMemo(() => d.battles.features.filter(f => !String(f.properties.id).includes('#'))
    .sort((a, b) => a.properties.year - b.properties.year), [d]);
  const goBattle = (f: (typeof battleList)[number]) => {
    store.set({ year: f.properties.year, sel: f.properties.id, scene: null, board: null });
    engRef.current?.map.easeTo({ center: (f.geometry as { coordinates: [number, number] }).coordinates, zoom: 6, duration: 600, padding: { right: 380 } });
  };

  // 인물·장소 탭: 이 해의 인물과 큰 도시. 전투는 「지도·전투」 탭 연표에 있다.
  const objects = useMemo(() => [
    ['이 해의 인물', people.map(p => ({ id: p.id, name: p.name, sub: p.placeName }))],
    ['도시', d.settlements.features.filter(f => f.properties.rank <= 2).map(f => ({ id: f.properties.id as string, name: f.properties.name_ko as string, sub: f.properties.name_ancient as string | null }))],
  ] as const, [d, people]);
  const locate = (id: string) => {
    const f = [...d.settlements.features, ...d.battles.features, ...PACK_BATTLES].find(f => f.properties.id === id);
    const person = people.find(p => p.id === id);
    const ll = f?.geometry.coordinates ?? person?.at ?? graph?.nodes.get(id)?.lonlat ?? null;
    store.set({ sel: id });
    if (ll) engRef.current?.map.easeTo({ center: ll, duration: 600, padding: { right: 380 } });
  };
  const span = d.manifest.time.to - d.manifest.time.from;
  // 범례(2.4, P7): 지금 연도·켜진 레이어에 있는 것만. 없으면 항목도 없다.
  const legend = useMemo(() => {
    // sel이 있으면 눌러서 그 객체를 연다. extra(13번째 나라부터)는 「더 보기」에만 나오고 한 줄 범례·내보내기에서는 「그 외 n개」로 접힌다.
    const items: { swatch: React.CSSProperties; label: string; sel?: string; extra?: boolean; rest?: boolean }[] = [];
    if (on.has('territory')) {
      // **폴리티 단위로** 센다. 예전엔 actor 단위라 「기타중립」 한 줄이 파르티아·아르메니아·
      // 트라키아·나바테아·유대를 통째로 대표했다 — 지도에서 색이 갈렸으니 범례도 갈려야 한다.
      //
      // 다만 **그 해에 살아 있는 것**이 아니라 **지금 화면에 그려진 것**만 센다. 연도만
      // 보면 인도스키타이·월지·쿠시·Himyarite처럼 프레임 밖 폴리티까지 들어와 실측 23줄이
      // 됐다(River의 알렉산드리아 화면). 지도에 없는 색을 범례가 설명할 이유가 없다.
      const drawn = new Set<string>();
      try {
        const mp = engRef.current?.map;
        if (mp?.getLayer('territory-fill')) for (const f of mp.queryRenderedFeatures({ layers: ['territory-fill'] })) {
          const n = (f.properties as { name?: string })?.name; if (n) drawn.add(String(n));
        }
      } catch { /* 스타일 전환 중이면 조용히 */ }
      const live = d.territory.features.filter(f => (f.properties.valid_from ?? -1e6) <= s.year && s.year < (f.properties.valid_to ?? 1e6)
        && (drawn.size === 0 || drawn.has(String((f.properties as { name?: string }).name ?? ''))));
      // 면적 순(버킷이 그 순서다) 12개까지, 나머지는 「그 외 n개」(OVERHAUL-III III-2, R32). 알렉산드리아 화면 실측 19줄이 범례를 먹었다.
      // 팔레트 밖 색은 fetch-external이 구운 `color`(이름 해시)와 같은 값 — 지도와 범례가 다른 색이면 범례가 거짓말이다.
      const byName = new Map<string, string>();
      for (const f of live) {
        const p = f.properties as { name?: string; actor?: string; color?: string };
        const n = String(p.name ?? '');
        if (!n || byName.has(n)) continue;
        const actor = d.actors.find(a => a.id === p.actor);
        byName.set(n, PACK_POLITY_COLORS[n] ?? (p.actor === '기타중립' ? p.color : undefined) ?? actor?.color ?? '#8A8F98');
      }
      const LEGEND_MAX = 12; let i = 0;
      for (const [n, c] of byName) items.push({ swatch: { background: c, opacity: 0.7 }, label: n, sel: territorySel({ name: n }), extra: i++ >= LEGEND_MAX });
      if (byName.size > LEGEND_MAX) items.push({ swatch: { background: 'transparent', border: '1px dashed var(--color-border)' }, label: `그 외 ${byName.size - LEGEND_MAX}개`, rest: true });
    }
    // 속국·동맹 사선. 지금 해에 실제로 칠해진 것이 있을 때만 — 없는 범례는 안 띄운다.
    if (on.has('territory')) {
      const cl = clientsAt(s.year);
      const rome = d.actors.find(a => a.id === '로마')?.color ?? '#A4243B';
      const hatch = (o: number): React.CSSProperties => ({
        backgroundImage: `repeating-linear-gradient(45deg, ${rome} 0 2px, transparent 2px 5px)`,
        opacity: o, border: '1px solid var(--color-border)' });
      if (cl.client.length) items.push({ swatch: hatch(0.85), label: '로마의 속국' });
      if (cl.ally.length) items.push({ swatch: hatch(0.5), label: '로마의 동맹' });
      // 묶음 사선(삼두 분할·기증·황제/원로원 속주, R59). 그 해에 실제로 칠해진 배우만.
      const ph = packHatchAt(s.year);
      for (const a of [...new Set(ph.rows.map(r => r.actor))]) items.push({
        swatch: { backgroundImage: `repeating-linear-gradient(45deg, ${ph.colors[a] ?? '#8A8F98'} 0 2px, transparent 2px 5px)`, opacity: 0.9, border: '1px solid var(--color-border)' }, label: a });
    }
    if (on.has('settlements')) items.push({ swatch: { background: '#b8860b', borderRadius: '50%', border: '1px solid #3a2f22' }, label: '도시' });
    if (on.has('battles') && d.battles.features.some(f => (f.properties.valid_from ?? -1e6) <= s.year)) items.push({ swatch: { background: '#333', borderRadius: '50%', border: '2px solid #fff', boxShadow: '0 0 0 1px #999' }, label: '전투·사건' });
    if (on.has('graph') && s.sel && graph) {
      const groups = new Set(neighborsOf(graph, s.sel, s.year).map(n => n.group));
      for (const g of ['hostile', 'ally', 'rule', 'lineage', 'member', 'act', 'locate', 'make']) if (groups.has(g)) items.push({ swatch: { background: GROUP_COLOR[g], height: 2, alignSelf: 'center' }, label: GROUP_LABEL[g] });
    }
    // 경로 국면(여정) 색. **지금 화면에 있는 국면만** — 일곱을 다 늘어놓으면 범례가 화면을 먹는다.
    // 색만 갈라 놓고 범례를 안 주면 무슨 색이 무슨 원정인지 알 길이 없다(레퍼런스 지도도 범례를 단다).
    if (on.has('movements')) {
      const seen = new Set<string>();
      try {
        const mp = engRef.current?.map;
        if (mp?.getLayer('movement')) for (const f of mp.queryRenderedFeatures({ layers: ['movement'] })) seen.add(legPhase(f.properties as any));
      } catch { /* 스타일 전환 중 */ }
      for (const ph of ROUTE_PHASES) if (seen.has(ph.id)) items.push({ swatch: { background: ph.color, height: 3, alignSelf: 'center' }, label: ph.label });
    }
    if (on.has('people')) items.push({ swatch: { background: '#A4243B', borderRadius: '50%', border: '1.5px solid #fff' }, label: '인물 위치' });
    if (s.board) items.push({ swatch: { background: 'transparent', border: '1.5px solid var(--color-text-secondary)', borderRadius: 2 }, label: '말판 · 교보재' });
    return items;
  }, [d, s.year, s.sel, s.layers, s.board, graph, dataTick, drawTick, micro]);
  const legendRow = (l: (typeof legend)[number]) => l.sel
    ? <button type="button" key={l.label} onClick={() => { document.getElementById('shell-legend-all')?.hidePopover(); store.set({ sel: l.sel! }); }}><i style={l.swatch} />{l.label}</button>
    : <span key={l.label}><i style={l.swatch} />{l.label}</span>;
  // dataset.micro는 Callouts가 effect로 쓴다 — 같은 tick에 읽으면 한 프레임 늦으므로 관찰한다.
  useEffect(() => {
    const el = document.documentElement;
    const read = () => setMicro(el.dataset.micro ?? null);
    read();
    const mo = new MutationObserver(read);
    mo.observe(el, { attributes: true, attributeFilter: ['data-micro'] });
    return () => mo.disconnect();
  }, []);
  // ?play=284-324&step=1 : 슬라이드에서 연도를 저절로 올려(해마다 1.2초) 영토 변화를 화면 녹화로 보인다. 선택 기능, 주소에 없으면 아무 일도 없다.
  useEffect(() => {
    const q = new URLSearchParams(location.search); const m = /^(-?\d+)-(-?\d+)$/.exec(q.get('play') ?? ''); if (!m || !s.slide) return;
    const [a, b] = [+m[1], +m[2]], step = Math.max(1, +(q.get('step') ?? 1) || 1);
    let y = a; store.set({ year: y });
    const t = setInterval(() => { y += step; if (y > b) { clearInterval(t); return; } store.set({ year: y }); }, 1200);
    return () => clearInterval(t);
  }, [s.slide]);
  // 포인트 20: 사선·말·이름을 사람마다 제 색으로(장면 hatchColors). 영토 채움은 옅게 해 사람 색 채움이 분홍에 묻히지 않게
  const tetLoaded = !!PACK_EXTRA['p1820-tetrarchy'];
  const hatchScene = curScene?.hatchColors === 'p20-person';
  useEffect(() => {
    const data = tetLoaded ? PACK_EXTRA['p1820-tetrarchy'] as TetData : undefined;
    if (!hatchScene || !data) { setHatchOverride(null); setPersonTokenColors(null); engRef.current?.resyncHatch(); setDataTick(t => t + 1); return; }
    import('../p20panels').then(m => {
      const map = m.personColorMap(data); if (!map) return;
      setHatchOverride(map); setPersonTokenColors(id => { const k = m.personKey(id); return map[k] ?? null; });
      engRef.current?.resyncHatch(); setDataTick(t => t + 1);
    }).catch(() => setNotice('인물 색 자료를 불러오지 못했어요.'));
  }, [hatchScene, tetLoaded]);
  useEffect(() => { engRef.current?.setTerritoryDim(hatchScene ? 0.12 : 1); }, [hatchScene, s.skin, dataTick]);
  const liveBoard = useMemo(() => {
    const b = boards.find(x => x.id === s.board);
    if (!b) return null;
    const phase = phaseOf(b, s.phase);
    return { board: b, phase, idx: Math.max(0, b.phases.findIndex(p => p.t === phase.t)) };
  }, [boards, s.board, s.phase]);

  // 포인트 20 도식. 사두정치 패널은 연도 293~306(또는 ?panel=tetrarchy|strip), 재위 띠는 p1820 장면에서 발표 모드일 때.
  const tetData = PACK_EXTRA['p1820-tetrarchy'] as TetData | undefined, reignData = PACK_EXTRA['p1820-reigns'] as ReignData | undefined;
  const tetYear = Math.max(293, Math.min(306, s.year));
  // 슬라이드 모드는 지도가 먼저: 도식과 띠는 주소로 부를 때만(panel=tetrarchy|strip, strip=1). 일반 발표 모드는 연도·장면이 정한다.
  const auto = !s.slide && s.year >= 293 && s.year <= 306 && curScene?.panel !== 'none';
  const showTet = s.present && !!tetData && s.panel !== 'off' && (s.panel === 'tetrarchy' || s.panel === 'strip' || auto);
  const showStrip = s.present && !!reignData && s.panel !== 'off' && (s.strip ?? !s.slide) && !!s.scene?.startsWith('p1820-');
  // 장군 배너 카드(OVERHAUL-II §3.4): 고른 인물이 그 해 지도에 말로 서 있을 때만. 발표 때는 말 옆, 평소엔 왼쪽 열(지도를 안 가리게)
  const banner = !narrow && s.sel?.startsWith('person:') && (() => {
        const p = people.find(x => x.id === s.sel); if (!p || !engRef.current) return null;
        const node = graph?.nodes.get(p.id);
        const latin = node?.aliases?.find(a => /^[A-Za-z][A-Za-z .'-]+$/.test(a)) ?? null;
        const line = brief.happenings.find(h => h.id === p.id)?.label ?? null;
        return <Safe><BannerCard map={engRef.current.map} at={p.at} name={p.name} latin={latin} color={d.actors.find(a => a.id === p.faction)?.color ?? '#6B6F76'}
          portrait={p.asset ? `${root}${p.asset}` : null} emblem={p.faction && PACK_EMBLEMS.has(p.faction) ? `${root}assets/emblems/${p.faction}.png` : null}
          legion={legionsAt(p.id, s.year)} line={line} dock={!s.present} onClose={() => store.set({ sel: null })} /></Safe>;
      })();
  // 판 없이 지도 위에 얹는 글자(연도·제목·각주·「그 해」)의 색은 **스킨**에서 온다.
  // OS 테마를 따라가면 밝은 스킨 위에 흰 글씨가 얹혀 1.2:1이 된다 — style.ts chromeTone.
  return (
    <main className={`shell${s.present ? ' is-present' : ''}${s.slide ? ' is-slide' : ''}${showStrip ? ' has-strip' : ''}${s.slide && hud === 'off' ? ' no-nav' : ''}${s.slide && s.panel === 'tetrarchy' ? ' has-p20-split' : ''}`} style={chromeTone(s.skin) as React.CSSProperties}>
      <div ref={mapRef} className="shell-map" />
      {/* 미시 지도 콜아웃. 줌으로 켜진다 — 「로마로 들어가면 보여지겠지」(River). C로 토글. */}
      <Safe><Callouts map={engRef.current?.map ?? null} engine={engRef.current} root={root} ds={ds} narrow={narrow} year={s.year} onResolved={setMicroCallouts} onPin={setFocusCallout} /></Safe>
      {narrow && <Safe><MobileSheet years={[d.manifest.time.from, d.manifest.time.to]} year={s.year} yearLabel={fmtKo(s.year)} onYear={setYear} sel={s.sel} scene={curScene} brief={sceneBrief(s.scene)} callouts={microCallouts} board={liveBoard?.board ?? null} engine={engRef.current} focus={focusCallout}
        onPick={id => { const c = microCallouts.find(x => x.id === id); if (c) engRef.current?.map.easeTo({ center: c.at, duration: 400 }); }}
        selNode={s.sel ? <Safe><Inspector d={d} store={store} sel={s.sel} year={s.year} base={`${root}datasets/${ds}`} root={root} dark={isDark(theme)} boards={boards} scenesOf={scenesOf} onScene={goScene} onHoverNeighbor={() => {}} onLocate={locate} /></Safe> : null} /></Safe>}

      {promo && <Safe><Promo root={root} onClose={() => setPromo(false)} /></Safe>}
      {tour && !promo && !s.present && <Safe><Tour narrow={narrow} onClose={() => setTour(false)} /></Safe>}
      {searching && <Safe><Search base={`${root}datasets/${ds}`} placeholder={searching === 'path' ? '어디까지? 이름 · 이명 · 초성' : undefined} onPick={id => { if (searching === 'path') setPathTo(id); else locate(id); setSearching(false); }} onClose={() => setSearching(false)} /></Safe>}

      {/* 「그 해에 누가·어디가·무엇이」(R36). 규칙은 src/year.ts 머리에 적어 놨다 — 중요도를 지어내지 않는다.
          자리는 타이틀 옆이다. 탐색 카드(top 116)·툴바(bottom 120 중앙)·인스펙터(right 360)를 피하면 여기뿐이다. */}
      {(brief.people.length > 0 || brief.nations.length > 0 || brief.happenings.length > 0) && (
        <div className="shell-year-brief" data-map-cover="top">
          {brief.people.length > 0 && (
            <div className="yb-row"><span className="yb-k">인물</span>
              <span className="yb-v">{brief.people.map(p => (
                <button key={p.id} onClick={() => locate(p.id)} title={`그 해에 활성인 관계 ${p.n}건`}>{p.name}</button>
              ))}</span></div>
          )}
          {brief.nations.length > 0 && (
            <div className="yb-row"><span className="yb-k">국가</span>
              <span className="yb-v">{brief.nations.map(n => <button key={n.name} onClick={() => locate(territorySel(n))}>{n.name}</button>)}
                {brief.nationsMore > 0 && <em className="more">그 외 {brief.nationsMore}</em>}</span></div>
          )}
          {brief.happenings.length > 0 && (
            <div className="yb-row"><span className="yb-k">그 해</span>
              <span className="yb-v">{brief.happenings.map(h => (
                h.id ? <button key={h.label} onClick={() => locate(h.id!)}>{h.label}</button> : <em key={h.label}>{h.label}</em>
              ))}</span></div>
          )}
        </div>
      )}

      {s.present && (() => {
        const group = presentGroupOf(allScenes, s.scene);
        const list = scenesInGroup(allScenes, group);
        const i = Math.max(0, list.findIndex(sc => sc.id === s.scene));
        const cur = list[i] ?? curScene ?? undefined;
        // 설명창이 지도를 가린다(River). H로 **전체 → 간략 → 숨김**을 돌고 M으로 좌우를 바꾼다.
        // 간략에서도 **연도와 말 이름은 남긴다** — River가 「토글로 가려도 년도나 핵심 인물
        // 정도는 뜨게 해야 한다」고 했다. 숨김에서는 되돌릴 단추 하나만 남는다.
        if (hud === 'off') {
          if (s.slide) return null;   // 슬라이드 + hud=off: 지도만
          return <button className={`shell-hud-peek is-${hudSide}`} onClick={() => setHud('full')}
                         title="설명 보이기 (H)">{fmt(s.year)} ▸</button>;
        }
        const brief_ = sceneBrief(cur?.id ?? null);
        return <div className={`shell-present-hud is-${s.slide ? 'left' : hudSide}${hud === 'slim' ? ' is-slim' : ''}`}>
          <div className="ph-head">
            <div className="ph-k">{i + 1} / {list.length}</div>
            <div className="ph-ctl">
              <button onClick={() => setHudSide(x => (x === 'left' ? 'right' : 'left'))}
                      title="좌우 옮기기 (M)">{hudSide === 'left' ? '▸' : '◂'}</button>
              <button onClick={() => setHud(x => (x === 'full' ? 'slim' : 'off'))}
                      title="접기 (H)">{hud === 'full' ? '－' : '×'}</button>
            </div>
          </div>
          <div className="ph-t">{noYear(cur?.title ?? '')}</div>
          <div className="ph-y">{fmt(s.year)}</div>
          {/* 장면 의미체계(R53): 시대 + 이 장면이 다루는 정본 사건. 사건을 누르면 인스펙터가 열린다(거기서 다른 장면으로 건너간다) */}
          {hud === 'full' && (() => {
            const era = (d.manifest.eras ?? []).find(e => !e.sub && e.from <= s.year && s.year < e.to)?.label;
            const evs = (cur?.events ?? []).map(id => ({ id, name: graph?.nodes.get(id)?.name ?? id.slice(id.indexOf(':') + 1) }));
            return (era || evs.length) ? <div className="chip-row ph-chips">
              {era && <span className="chip is-era">{era}</span>}
              {evs.map(e => <button key={e.id} type="button" className="chip" onClick={() => store.set({ sel: e.id })}>{e.name}</button>)}
            </div> : null;
          })()}
          {hud === 'full' && cur?.note && <div className="ph-n">{cur.note}</div>}
          {hud === 'full' && brief_ && <>
            {brief_.stat && <div className="ph-stat"><b>{brief_.stat.value}</b><span>{brief_.stat.label}</span></div>}
            {brief_.event_ko && <div className="ph-ev">{brief_.event_ko}</div>}
            {brief_.look_for && <div className="ph-look">볼 것 · {brief_.look_for}</div>}
          </>}
          {people.length > 0 && (
            <div className="ph-row"><span className="ph-rk">지도 위</span>
              <span className="ph-rv">{people.map(p => (
                <button key={p.id} onClick={() => locate(p.id)}>{p.name}</button>
              ))}</span></div>
          )}
          {hud === 'full' && brief.people.length > 0 && (
            <div className="ph-row"><span className="ph-rk">인물</span>
              <span className="ph-rv">{brief.people.map(p => (
                <button key={p.id} onClick={() => locate(p.id)} title={`그 해에 활성인 관계 ${p.n}건`}>{p.name}</button>
              ))}</span></div>
          )}
          {hud === 'full' && brief.happenings.length > 0 && (
            <div className="ph-row"><span className="ph-rk">그 해</span>
              <span className="ph-rv">{brief.happenings.map(h => (
                h.id ? <button key={h.label} onClick={() => locate(h.id!)}>{h.label}</button> : <em key={h.label}>{h.label}</em>
              ))}</span></div>
          )}
        </div>;
      })()}

      {/* 사두정치 도식: 설명창의 반대쪽 위. 압축형(?panel=strip)은 위 가운데 출연진 띠 */}
      {showTet && <Safe>
        <div className={s.panel === 'strip' ? 'p20-cast-wrap' : `p20-panel is-${s.slide ? 'right' : hudSide === 'left' ? 'right' : 'left'}${s.sel ? ' has-sel' : ''}`}>
          <Tetrarchy data={tetData} year={tetYear} sel={s.sel} onSelect={id => store.set({ sel: id })} compact={s.panel === 'strip'} />
        </div>
      </Safe>}
      {showStrip && <Safe>
        <ReignStrip colors={tetData?.personColors} data={reignData} year={s.year} sel={s.sel} slide={s.slide} onYear={y => store.set({ year: y })} onSelect={id => store.set({ sel: id })} />
      </Safe>}

      {/* 바탕 도판 고지 · 시대 불일치 한 줄.
          **JSON에만 적어 두면 발표자가 모른다.** 로마 도판은 아우렐리아누스 성벽(서기 271년)과
          아우구스투스 14구역(기원전 7년)을, 알렉산드리아 도판은 1866년 당시 도시를 함께 그린다.
          화면에서 무대에 서는 사람이 그 한마디를 할 수 있어야 한다. 전문은 title 속성에. */}
      {s.present && (() => {
        const bm = micro ? engRef.current?.micro()?.basemap : null;
        if (!bm || (bm.from_year != null && s.year < bm.from_year)) return null;   // 도판을 안 깐 해에는 고지도 안내도 없다(R59)
        return <div className="shell-scan-note" title={bm.caveat ?? ''}>{bm.short_caveat ?? bm.title}</div>;
      })()}

      {/* 장면 넘기기 — 손가락용. `[` `]`는 키보드가 없으면 못 쓴다(River: 모바일).
          발표 모드에서만 띄운다. 일반 모드는 툴바·타임라인이 이미 아래를 채운다. */}
      {s.present && (() => {
        const group = presentGroupOf(allScenes, s.scene);
        const list = scenesInGroup(allScenes, group);
        const i = Math.max(0, list.findIndex(sc => sc.id === s.scene));
        const go = (dir: -1 | 1) => { const n = stepScene(list, s.scene, dir); if (n) goScene(n); };
        // 두 그룹을 오간다. 세부 지도는 본 발표 여덟 장과 따로 걸어야 흐름이 안 끊기는데,
        // 그렇다고 손가락으로 갈 길이 없으면 github.io에서 도달 자체가 안 된다(River).
        const inDetail = group === DETAIL_GROUP;
        const other = inDetail ? lastPresentRef.current : DETAIL_GROUP;
        const otherList = scenesInGroup(allScenes, other);
        return (
          <nav className="shell-scene-nav" aria-label="장면 넘기기">
            <button onClick={() => go(-1)} title="앞 장면 ([)" aria-label="앞 장면">◀</button>
            <span className="sn-n">{(() => { const core = list.filter(sc => sc.core); const k = core.findIndex(sc => sc.id === s.scene);
              return core.length ? (k >= 0 ? `${k + 1} / ${core.length}` : `· / ${core.length}`) : `${i + 1} / ${list.length}`; })()}</span>
            <button onClick={() => go(1)} title="다음 장면 (])" aria-label="다음 장면">▶</button>
            {/* 장면 고르기: 핵심(●)이 아닌 장도 화살표 없이 바로 간다(2026-10-25 River) */}
            <select className="sn-t sn-pick" aria-label="장면 고르기" value={list[i]?.id ?? ''}
                    onChange={e => { const n = allScenes.find(sc => sc.id === e.target.value); if (n) goScene(n); }}>
              {[...new Set([...presentGroups(allScenes), DETAIL_GROUP, BOOKMARK_GROUP, group])].map(g => { const l = scenesInGroup(allScenes, g); if (!l.length) return null; const core = l.some(x => x.core);
                return <optgroup key={g} label={g}>{l.map(sc => <option key={sc.id} value={sc.id}>{core ? (sc.core ? '● ' : '· ') : ''}{sc.title}</option>)}</optgroup>; })}
            </select>
            {otherList.length > 0 && (
              <button className="sn-jump" onClick={() => goScene(otherList[0])}
                      title={inDetail ? '발표 장면으로 돌아간다' : `세부 지도 ${otherList.length}장`}>
                {inDetail ? '↩ 발표' : `세부 ${otherList.length} ▸`}
              </button>
            )}
            <button className="sn-jump" onClick={exitPresent} title="발표 끝내기 (F)">끝내기</button>
          </nav>
        );
      })()}

      <header className="shell-title" data-map-cover="top">
        <a className="shell-home" href={root} aria-label="처음 화면으로">
          <Text size="sm" color="secondary">크로노아틀라스 · 로마사 지도</Text>
          <div className="shell-year">{fmt(s.year)}</div>
          <Text size="sm" color="secondary">{d.manifest.title}</Text>
        </a>
      </header>

      <div className="shell-left">
      {!explorerOpen && !narrow && <button className="shell-explorer-pill" onClick={() => setExplorerOpen(true)}>탐색 ▸</button>}
      {explorerOpen && !narrow && <Card padding={3} elevation="low" className="shell-explorer">
        <div className="shell-explorer-head">
        <div className="shell-tabs" role="tablist" aria-label="탐색">
          {([['maps', '지도·전투'], ['scenes', '장면'], ['objects', '인물·장소'], ['layers', '레이어'], ...(DEV ? [['qc', '점검']] : [])] as [string, string][]).map(([v, l]) =>
            <button key={v} role="tab" aria-selected={tab === v} className={tab === v ? 'is-on' : ''} onClick={() => setTab(v)}>{l}</button>)}
        </div>
        <IconButton label="접기" size="sm" variant="ghost" icon={<span>◂</span>} onClick={() => setExplorerOpen(false)} />
        </div>
        {tab === 'maps' && (
          <div className="shell-scenes">
            {detailGroups.map(([kind, list]) => (
              <div key={kind} className="scene-group">
                <Text size="sm" color="secondary">{kind}</Text>
                <ol className="shell-list">
                  {list.map((sc, i) => (
                    <li key={sc.id} className={sc.id === s.scene ? 'is-sel' : ''} onClick={() => goScene(sc)}>
                      <span className="num">{String(i + 1).padStart(2, '0')}</span>
                      <span className="name">{noYear(sc.title)}<small>{fmtKo(sc.year)}{boards.some(b => b.id === sc.board) ? ' · 전투 재생' : ''}</small></span>
                      <span className="arrow">↗</span>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
            <div className="scene-group">
              <Text size="sm" color="secondary">전투·전쟁 연표</Text>
              <ol className="shell-list">
                {battleList.map((f, i) => (
                  <li key={f.properties.id} className={f.properties.id === s.sel ? 'is-sel' : ''} onClick={() => goBattle(f)}>
                    <span className="num">{String(i + 1).padStart(2, '0')}</span>
                    <span className="name">{f.properties.name_ko}<small>{fmtKo(f.properties.year)}</small></span>
                    <span className="arrow">↗</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}
        {tab === 'objects' && (
          <div className="shell-scenes">
            {objects.filter(([, list]) => list.length).map(([kind, list]) => (
              <div key={kind} className="scene-group">
                <Text size="sm" color="secondary">{kind}</Text>
                <ol className="shell-list">
                  {list.slice(0, 40).map((o, i) => (
                    <li key={o.id} className={o.id === s.sel ? 'is-sel' : ''} onClick={() => locate(o.id)}>
                      <span className="num">{String(i + 1).padStart(2, '0')}</span>
                      <span className="name">{o.name}<small>{o.sub}</small></span>
                      <span className="arrow">↗</span>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        )}
        {tab === 'layers' && (
          <div className="shell-layers">
            <div className="skin-block">
              <Text size="sm" color="secondary">지도 스킨</Text>
              <SegmentedControl label="지도 스킨" value={skin} onChange={v => setSkin(v as Skin)} size="sm">
                {SKINS.map(k => <SegmentedControlItem key={k.id} value={k.id} label={k.label} />)}
              </SegmentedControl>
            </div>
            {CATALOG.map((c, i) => (
              <div key={c.id} className={`row${c.p1 ? ' is-p1' : ''}`}>
                <Switch label={c.label} value={c.id === 'board' ? !!s.board : !c.p1 && on.has(c.id)} onChange={() => toggleLayer(c.id)} size="sm" isDisabled={!!c.p1} />
                {c.p1 ? <Badge label="준비 중" /> : i < 9 && <Kbd keys={String(i + 1)} />}
              </div>
            ))}
            {/* 선 토글(River 2026-09-18): 국경 테·성벽·도로·전투 화살표·평야 점선. 강·경로·속주·그래프는 위의 제 토글 */}
            {/* 장면 설정(River 2026-10-15): 발표 때 슬라이드처럼 넘기기, 장면 강조 끄기. 이 기기에 남는다 */}
            <div className="skin-block"><Text size="sm" color="secondary">장면</Text></div>
            <div className="row"><Switch label="장면 전환 애니메이션" value={prefs.motion} onChange={() => { setScenePref('motion', !prefs.motion); setPrefs({ ...scenePrefs }); }} size="sm" /></div>
            <div className="row"><Switch label="장면 강조 (주인공·강조면)" value={prefs.focus} onChange={() => { const v = !prefs.focus; setScenePref('focus', v); setPrefs({ ...scenePrefs }); if (!v) store.set({ sel: null }); engRef.current?.rescene(); }} size="sm" /></div>
            <div className="row"><Switch label="세부 지도 설명 카드" value={prefs.callouts} onChange={() => { setScenePref('callouts', !prefs.callouts); setPrefs({ ...scenePrefs }); }} size="sm" /></div>
            <div className="row"><Switch label="선 (국경·성벽·도로·화살표)" value={s.lines} onChange={() => store.set({ lines: !s.lines })} size="sm" /><Kbd keys="l" /></div>
            <div className="row layers-empty"><Text size="sm" color="secondary">바람·해류·기후 층은 아직 준비 중이에요.</Text></div>
          </div>
        )}
        {DEV && tab === 'qc' && <Safe><Qc base={`${root}datasets/${ds}`} onLocate={locate} /></Safe>}
        {tab === 'scenes' && (
          <div className="shell-scenes">
            <Text size="sm" color="secondary">책 「로마제국쇠망사」의 30개 포인트 순서입니다.</Text>
            {sceneGroups.map(([group, list]) => (
              <div key={group} className="scene-group">
                <div className="bm-row"><Text size="sm" color="secondary">{group}</Text>
                  {/* 프로젝트(발표자)별 내보내기(R53): 이 묶음에 내 북마크가 있으면 그것만 파일로 */}
                  {marks.some(m => (m.group ?? BOOKMARK_GROUP) === group) && <button className="bm-del" onClick={() => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bm.exportJson(group)], { type: 'application/json' })); a.download = `chronoatlas-${ds}-${group.replace(/[\\/:*?"<>|\s]+/g, '_')}.json`; a.click(); URL.revokeObjectURL(a.href); }}>이 묶음 내보내기</button>}
                </div>
                <ol className="shell-list">
                  {list.map((sc, i) => (
                    <li key={sc.id} className={sc.id === s.scene ? 'is-sel' : ''} onClick={() => goScene(sc)}>
                      <span className="num">{String(i + 1).padStart(2, '0')}</span>
                      <span className="name">{noYear(sc.title)}<small>{fmtKo(sc.year)}</small></span>
                      {marks.some(m => m.id === sc.id) && <button className="bm-del" aria-label="삭제" onClick={e => { e.stopPropagation(); setMarks(bm.remove(sc.id)); }}>지우기</button>}
                      <span className="arrow">↗</span>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
            {/* 즉석 북마크(R44): 서버 없이 localStorage에 저장한다. 다이얼로그 없음(CDP 검증이 막힌다). 파일에 남길 것은 내보내기·조각 복사로. */}
            <div className="scene-new">
              <div className="bm-row">
                <input className="bm-title" value={newTitle} onChange={e => setNewTitle(e.currentTarget.value)} placeholder={bookmarkTitle()} aria-label="북마크 제목" />
                <input className="bm-title bm-group" value={newGroup} onChange={e => setNewGroup(e.currentTarget.value)} placeholder={BOOKMARK_GROUP} aria-label="묶음(발표자·프로젝트)" list="bm-groups" />
                <datalist id="bm-groups">{bm.groups().map(g => <option key={g} value={g} />)}</datalist>
                <Button label="지금 화면 저장" size="sm" variant="secondary" isDisabled={!bm.available}
                  onClick={() => { setMarks(bm.save(bookmarkOf(store.get(), { id: bookmarkId(), title: newTitle.trim() || bookmarkTitle(), group: newGroup.trim() || BOOKMARK_GROUP, layers: [...on] }))); setNewTitle(''); }} />
              </div>
              {!bm.available && <Text size="sm" color="secondary">이 브라우저는 저장 공간을 막아 두었다. 링크 복사만 된다.</Text>}
              <div className="bm-row">
                <Button label={copied === 'url' ? '복사됨' : '이 화면 링크 복사'} size="sm" variant="ghost" onClick={() => copy('url', location.href)} />
                <Button label={copied === 'json' ? '복사됨' : '북마크 조각 복사'} size="sm" variant="ghost" onClick={() => copy('json', JSON.stringify(bookmarkOf(store.get(), { id: bookmarkId(), title: bookmarkTitle(), layers: [...on] }), null, 2))} />
                <Button label="내보내기" size="sm" variant="ghost" isDisabled={!marks.length} onClick={() => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bm.exportJson()], { type: 'application/json' })); a.download = `chronoatlas-bookmarks-${ds}.json`; a.click(); URL.revokeObjectURL(a.href); }} />
                <label className="bm-import"><input type="file" accept="application/json" onChange={async e => { const f = e.currentTarget.files?.[0]; if (!f) return; const r = bm.importJson(await f.text()); setMarks(bm.list()); setImportNote(`${r.added}개 가져옴${r.dropped ? `, ${r.dropped}개 버림` : ''}`); e.currentTarget.value = ''; }} />가져오기</label>
              </div>
              {importNote && <Text size="sm" color="secondary">{importNote}</Text>}
            </div>
          </div>
        )}
      </Card>}
      {!s.present && banner}
      {liveBoard && engRef.current && !narrow && <Safe><BattleBar engine={engRef.current} store={store} board={liveBoard.board} /></Safe>}
      </div>
      {s.present && banner}

      {s.sel && !narrow && <div className="shell-right">
        <Safe><Inspector d={d} store={store} sel={s.sel} year={s.year} base={`${root}datasets/${ds}`} root={root} dark={isDark(theme)} boards={boards} scenesOf={scenesOf} onScene={goScene} getMapCanvas={() => engRef.current?.map.getCanvas() ?? null}
          onHoverNeighbor={id => engRef.current?.pulse(id)} onLocate={locate} pathTo={pathTo} onAskPath={() => setSearching('path')} onClearPath={() => setPathTo(null)} /></Safe>
        {graph?.nodes.has(s.sel) && on.has('graph') && neighborsOf(graph, s.sel, s.year).length > 0 && <Safe><GraphPanel graph={graph} sel={s.sel} year={s.year} onSelect={locate} onHover={id => engRef.current?.pulse(id)} /></Safe>}
      </div>}

      <div className="shell-env">
        <div className="shell-zoom">
          <IconButton label="확대" size="sm" variant="secondary" icon={<span>+</span>} onClick={() => engRef.current?.zoom(1)} />
          <IconButton label="축소" size="sm" variant="secondary" icon={<span>−</span>} onClick={() => engRef.current?.zoom(-1)} />
        </div>
      </div>

      {!s.present && <a href={root} className={`shell-home-btn${narrow ? ' is-narrow' : ''}`} aria-label="처음 화면으로">{ICON.home}</a>}
      {narrow && !s.present && <span className="shell-year-chip">{fmtKo(s.year)}</span>}
      {narrow && !s.present && <button type="button" className="shell-present-start" onClick={startPresent}>▷ 발표</button>}
      <nav className="shell-toolbar">
        <Tool label="전체 보기" onClick={() => { store.set({ scene: null }); engRef.current?.home(); }}>{ICON.home}</Tool>
        <Tool label={playing ? '정지' : '재생'} active={playing} onClick={() => setPlaying(p => !p)}>{playing ? ICON.pause : ICON.play}</Tool>
        <Tool label={s.view === '2d' ? '입체' : '평면'} onClick={() => store.set({ view: s.view === '2d' ? '3d' : '2d' })}>{ICON.view}</Tool>
        <Tool label="검색" onClick={() => setSearching('find')}>{ICON.search}</Tool>
        <Tool label="발표" onClick={startPresent}>{ICON.present}</Tool>
        <button type="button" className="shell-tool" popoverTarget="shell-more">{exporting != null ? `${Math.round(exporting * 100)}%` : '더 보기'} <span aria-hidden="true">⋯</span></button>
      </nav>
      <div id="shell-more" className="shell-more" popover="auto">
        <div className="shell-more-tools">
        <Tool label="지명" active={on.has('labels')} onClick={() => toggleLayer('labels')}>{ICON.labels}</Tool>
        <Tool label="PNG" onClick={async () => {
          const eng = engRef.current; if (!eng) return;
          try {
          const { renderPng, download } = await import('../export/png');
          const blob = await withSkin(() => renderPng(eng.map.getCanvas(), { year: fmt(s.year), subtitle: captionAt(d.events, s.year), dark: skin === 'dark',
            legend: legend.filter(l => !l.extra).map(l => ({ color: String(l.swatch.background ?? '#888'), label: l.label })), credit: `크로노아틀라스 · Natural Earth(PD) · Pleiades(CC BY) · Cliopatria/Seshat(CC BY)${skin === 'satellite' ? ' · NASA Blue Marble(PD)' : ''} · 정본 온톨로지` }));
          download(blob, `chronoatlas_${fmt(s.year).replace(' ', '')}${s.sel ? '_' + s.sel.split(':')[1] : ''}.png`);
          } catch (e) { console.error(e); exportFailed(); }
        }}>{ICON.download}</Tool>
        <Tool label="데이터" onClick={async () => {
          try {
          const [{ download }, { timeSlice, pointsCsv }] = await Promise.all([import('../export/png'), import('../export/data')]);
          const tag = fmt(s.year).replace(' ', '');
          download(new Blob([JSON.stringify(timeSlice(d, s.year))], { type: 'application/geo+json' }), `chronoatlas_${ds}_${tag}.geojson`);
          setTimeout(() => download(new Blob([pointsCsv(d, s.year)], { type: 'text/csv;charset=utf-8' }), `chronoatlas_${ds}_${tag}_points.csv`), 300);
          } catch (e) { console.error(e); exportFailed(); }
        }}>{ICON.data}</Tool>
        <Tool label={exporting != null ? `${Math.round(exporting * 100)}%` : 'MP4'} onClick={async () => {
          const eng = engRef.current; if (!eng || exporting != null) return;
          // 현재 장면 구간(없으면 현재 연도 ±20) 을 1년/프레임 12fps로. 끝나면 원래 연도로.
          const sc = curScene; const from = sc ? sc.year : s.year - 20, to = sc ? (sc.to ?? Math.min(d.manifest.time.to, sc.year + 20)) : Math.min(d.manifest.time.to, s.year + 20);
          const y0 = s.year; setExporting(0);
          try {
            const [{ renderMp4 }, { download }] = await Promise.all([import('../export/mp4'), import('../export/png')]);
            const blob = await withSkin(() => renderMp4({ from, to, mapCanvas: eng.map.getCanvas(), setYear: y => store.set({ year: y }), onProgress: setExporting,
              overlay: y => ({ year: fmt(y), subtitle: captionAt(d.events, y), dark: skin === 'dark', legend: legend.filter(l => !l.extra).map(l => ({ color: String(l.swatch.background ?? '#888'), label: l.label })), credit: `크로노아틀라스 · Natural Earth(PD) · Pleiades(CC BY) · Cliopatria/Seshat(CC BY)${skin === 'satellite' ? ' · NASA Blue Marble(PD)' : ''} · 정본 온톨로지` }) }));
            download(blob, `chronoatlas_${fmt(from).replace(' ', '')}-${fmt(to).replace(' ', '')}.mp4`);
          } catch (e) { console.error(e); exportFailed(); } finally { store.set({ year: y0 }); setExporting(null); }
        }}>{ICON.video}</Tool>
        <Tool label="전체 화면" onClick={() => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()}>{ICON.full}</Tool>
        {/* 자료실로(River 2026-09-18 「크로노아틀라스에서도 로마쇠망사 자료실로 갈 수 있어야」): 객체가 골라져 있으면 그 객체 화면, 아니면 첫 화면. 새 탭 */}
        <Tool label="소개" onClick={() => open(`${root}about.html`, '_blank', 'noopener')}>{ICON.info}</Tool>
        <Tool label="사용법" onClick={() => { document.getElementById('shell-more')?.hidePopover?.(); setTour(true); }}>{ICON.help}</Tool>
        <Tool label="자료실" onClick={() => { const n = s.sel ? graph?.nodes.get(s.sel) : null; open(n ? libraryObject(s.sel!, n.name) : LIBRARY, '_blank', 'noopener'); }}>{ICON.book}</Tool>
        </div>
        <SegmentedControl label="테마" value={theme} onChange={v => setTheme(v as Theme)} size="sm">
          <SegmentedControlItem value="light" label="밝게" />
          <SegmentedControlItem value="dark" label="어둡게" />
          <SegmentedControlItem value="system" label="시스템" />
        </SegmentedControl>
        <Text size="sm" color="secondary"><Kbd keys="left" /><Kbd keys="right" /> 연도 <Kbd keys="space" /> 재생 <Kbd keys="v" /> 평면/입체 · 인물·장소 {d.manifest.counts?.entities ?? ''}개</Text>
      </div>
      {notice && <Notice text={notice} />}

      <footer className="shell-timeline">
        <div className="shell-eras" aria-hidden>
          {(d.manifest.eras ?? []).map(e => {
            const l = Math.max(0, (e.from - d.manifest.time.from) / span) * 100, r = Math.min(1, (e.to - d.manifest.time.from) / span) * 100;
            return <span key={e.id} className={`era${e.sub ? ' sub' : ''}${s.year >= e.from && s.year < e.to ? ' is-now' : ''}`} style={{ left: `${l}%`, width: `${r - l}%` }} onClick={() => setYear(e.from)}>{e.label}</span>;
          })}
        </div>
        <div className="shell-ticks">
          {d.events.map(e => <i key={e.year + e.label} style={{ left: `${((e.year - d.manifest.time.from) / span) * 100}%` }} title={`${fmtKo(e.year)} ${e.label}`} onClick={() => setYear(e.year)} />)}
        </div>
        <input type="range" className="shell-slider" min={d.manifest.time.from} max={d.manifest.time.to} value={s.year} onChange={e => setYear(Number(e.currentTarget.value))} aria-label="연도" />
        <div className="shell-tl-meta">
          <Text size="sm" color="secondary">{[fmtKo(s.year), captionAt(d.events, s.year)].filter(Boolean).join(' · ')}</Text>
          <div className="shell-legend">{legend.filter(l => !l.extra).map(legendRow)}</div>
          {legend.length > 0 && <button type="button" className="shell-legend-btn" popoverTarget="shell-legend-all">범례 더 보기</button>}
          <div id="shell-legend-all" className="shell-legend is-all" popover="auto">{legend.filter(l => !l.rest).map(legendRow)}</div>
        </div>
      </footer>

      <div className="shell-footnote">
        <Text size="sm" color="secondary"><a className="lib-link" href={`${root}credits.html`} target="_blank" rel="noreferrer">출처와 라이선스 ↗</a>{d.manifest.basemap?.length ? ' · Natural Earth(PD) · Pleiades·Cliopatria(CC BY)' : ''}</Text>
      </div>
    </main>
  );
}

function Tool({ label, active, onClick, children }: { label: string; active?: boolean; onClick: () => void; children: React.ReactNode }) {
  // 보이는 글자가 곧 접근명(WCAG 2.5.3). 아이콘은 장식이라 숨긴다.
  return (
    <button type="button" className={`shell-tool${active ? ' is-active' : ''}`} onClick={onClick} aria-pressed={active}>
      <span className="ico" aria-hidden="true">{children}</span><span>{label}</span>
    </button>
  );
}
