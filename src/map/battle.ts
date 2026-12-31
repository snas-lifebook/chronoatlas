// src/map/battle.ts: 말판 v2 렌더 + 재생 (OVERHAUL §3.6, R54). 지연 로드 청크. 초기 번들에 안 실린다.
//
// 시안 C(작전지도) 방향을 2D MapLibre 레이어로 구현한다.
// 병종별 고해상도 캔버스 모델/엠블럼(보병 방패·기병 사선·경보병 투창·전투코끼리 탑뷰 미니어처·
// 지휘관 원형 룬델 군기 메달·함대 충각선/돛/침몰 잔해 편대), 교전 충격파·기동 화살표 차별화·
// 패주 대열 와해·모바일 이름표 축약 및 충돌 회피를 포함한다.
// 성능: 안 바뀐 소스 setData 생략, 레이아웃 속성 변경 캐시, 정지 유닛 dots 캐시,
// 재생 중 라벨/맥동 저빈도 갱신으로 CPU 4배 감속 환경에서도 기존 라이브 이상의 프레임을 유지한다.
import type * as maplibregl from 'maplibre-gl';
import {
  BATTLE_LAYERS,
  interpolate,
  battleGeoJSON,
  shapeOf,
  strengthLabel,
  distanceKm,
  type Arm,
  type BoardData,
  type BoardPhase,
  type BoardQuote,
  type Frame,
  type FrameUnit,
  type LonLat,
} from '../board';

export { BATTLE_LAYERS };

const PHASE_MS = 5000, OPEN_MS = 2500, QUOTE_MS = 1500;
const LABEL_MIN_MS = 250, PULSE_MIN_MS = 250, DATA_MIN_MS = 66;
const INK = '#2B2419', PAPER = '#F3ECDD', BRONZE = '#B8860B', ELEPHANT_GRAY = '#6E6356', ELEPHANT_DARK = '#4A4137', IVORY = '#F5ECD8', WRECK_WOOD = '#4B3A2A';
const EMPTY = { type: 'FeatureCollection', features: [] } as const;
const SPECIAL_ARMS: Arm[] = ['elephant', 'command', 'fleet'];

/** 지도를 덮는 것들. 새 패널은 data-map-cover 속성만 달면 된다. */
const COVERS = '.ca-chips,.shell-explorer,.shell-right,.shell-present-hud,.shell-board,.shell-toolbar,.shell-timeline,.mobile-sheet,.ca-callout-col,[data-map-cover]';
type Box = { left: number; top: number; right: number; bottom: number };

/** 덮개마다 가장 싸게 비키는 변 하나를 골라 여백으로 만든다. 남는 창이 너무 작아지지 않게 축마다 70%에서 눌러 둔다. */
export function coverPadding(w: number, h: number, boxes: Box[], gap = 40): Box {
  const pad = { left: 0, top: 0, right: 0, bottom: 0 };
  for (const b of boxes) {
    if (b.right <= b.left || b.bottom <= b.top) continue;
    const cost: [keyof Box, number, number][] = [['left', b.right, w], ['right', w - b.left, w], ['top', b.bottom, h], ['bottom', h - b.top, h]];
    const [side, px] = cost.reduce((a, c) => (c[1] / c[2] < a[1] / a[2] ? c : a));
    pad[side] = Math.max(pad[side], px);
  }
  for (const [a, b, size] of [['left', 'right', w], ['top', 'bottom', h]] as const) {
    pad[a] += gap; pad[b] += gap;
    const k = Math.min(1, (size * 0.7) / (pad[a] + pad[b]));
    pad[a] *= k; pad[b] *= k;
  }
  return pad;
}

/** 전 페이즈의 싸우는 부대를 감싸는 범위. 페이즈를 넘겨도 카메라가 안 흔들린다. 패주·전멸·화살표 끝까지 담으면 전열이 작아져 뭉친다. */
export function boardBounds(board: BoardData): [LonLat, LonLat] {
  const pts = board.phases.flatMap(p => p.units.filter(u => u.status !== 'routed' && u.status !== 'destroyed').flatMap(u => u.shape ? [...u.shape.front, ...u.shape.back] : [u.at]));
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  return [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]];
}

// ── 결정론적 해시 · 보간 보조 ────────────────────────────────────────────────────
function hash01(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 10000) / 10000;
}
const easeInOutCubic = (f: number) => (f < 0.5 ? 4 * f * f * f : 1 - Math.pow(-2 * f + 2, 3) / 2);
const mix = (a: LonLat, b: LonLat, f: number): LonLat => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
function lineLerp(line: LonLat[], f: number): LonLat {
  if (!line.length) return [0, 0];
  if (line.length === 1) return line[0];
  const seg = line.slice(1).map((p, i) => Math.hypot(p[0] - line[i][0], p[1] - line[i][1]));
  const total = seg.reduce((s, x) => s + x, 0);
  if (!total) return line[line.length - 1];
  let want = Math.max(0, Math.min(1, f)) * total;
  for (let i = 0; i < seg.length; i++) {
    if (want <= seg[i] || i === seg.length - 1) { const k = seg[i] ? want / seg[i] : 1; return mix(line[i], line[i + 1], k); }
    want -= seg[i];
  }
  return line[line.length - 1];
}
function metersToLonLat(origin: LonLat, dxM: number, dyM: number): LonLat {
  const cos = Math.cos((origin[1] * Math.PI) / 180) || 1;
  return [origin[0] + dxM / (111320 * cos), origin[1] + dyM / 111320];
}
function offsetBearing(origin: LonLat, deg: number, meters: number): LonLat {
  const rad = (deg * Math.PI) / 180;
  return metersToLonLat(origin, Math.sin(rad) * meters, Math.cos(rad) * meters);
}

// ── 표시용 이름표 축약 & 병력 통합 ───────────────────────────────────────────────
function formatStrength(u: { arm: Arm; strength?: number }): string | null {
  if (!u.strength) return null;
  const s = strengthLabel(u.strength);
  return u.arm === 'fleet' ? `${s}척` : s;
}
function formatLabel(u: { label: string; arm: Arm; strength?: number }, narrow: boolean): string {
  let text = u.label.trim();
  if (narrow) {
    text = text.replace(/\s*\([^)]*\)/g, '').replace(/\s*·\s*성으로 물러난다/, '').replace(/^카르타고 쪽\s*/, '').replace(/^로마 시민\s*/, '로마 ').replace(/아프리카누스$/, '').trim();
    if (text.length > 12) text = text.replace(/\s+/g, ' ');
  }
  const str = formatStrength(u);
  if (str && !u.label.includes(str) && !(u.arm === 'infantry' && /만|천/.test(text))) {
    return narrow ? `${text} ${str}` : `${text}\n${str}`;
  }
  if (narrow && str && !text.includes(str) && u.arm === 'fleet') return `${text} ${str}`;
  return text;
}
const ARM_PRIORITY: Record<Arm, number> = { command: 1, fleet: 2, elephant: 3, infantry: 4, cavalry: 5, light: 6 };

// ── 고해상도 캔버스 아이콘 (pixelRatio: 2) ───────────────────────────────────────
function makeCanvas(px: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const g = c.getContext('2d')!;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  return [c, g];
}

/** 병종 전술 엠블럼 (64×64, 대형 중앙에 아담하게 배치). */
function armEmblem(arm: 'infantry' | 'cavalry' | 'light', px = 64): ImageData {
  const [, g] = makeCanvas(px);
  const cx = px / 2, cy = px / 2;
  if (arm === 'infantry') {
    g.strokeStyle = PAPER; g.lineWidth = 6.5;
    g.beginPath(); g.moveTo(cx - 18, cy + 16); g.lineTo(cx + 18, cy - 16); g.moveTo(cx + 18, cy + 16); g.lineTo(cx - 18, cy - 16); g.stroke();
    g.strokeStyle = INK; g.lineWidth = 2.8;
    g.beginPath(); g.moveTo(cx - 18, cy + 16); g.lineTo(cx + 18, cy - 16); g.moveTo(cx + 18, cy + 16); g.lineTo(cx - 18, cy - 16); g.stroke();
    g.fillStyle = PAPER; g.strokeStyle = INK; g.lineWidth = 3;
    g.beginPath(); g.roundRect(cx - 12, cy - 15, 24, 30, 5); g.fill(); g.stroke();
    g.strokeStyle = BRONZE; g.lineWidth = 2;
    g.beginPath(); g.moveTo(cx, cy - 11); g.lineTo(cx, cy + 11); g.moveTo(cx - 8, cy); g.lineTo(cx + 8, cy); g.stroke();
    g.fillStyle = BRONZE; g.strokeStyle = INK; g.lineWidth = 1.6;
    g.beginPath(); g.arc(cx, cy, 4.2, 0, Math.PI * 2); g.fill(); g.stroke();
  } else if (arm === 'cavalry') {
    g.fillStyle = PAPER; g.strokeStyle = INK; g.lineWidth = 3;
    g.beginPath(); g.arc(cx, cy, 17, 0, Math.PI * 2); g.fill(); g.stroke();
    g.strokeStyle = INK; g.lineWidth = 3.2;
    g.beginPath(); g.moveTo(cx - 11, cy + 11); g.lineTo(cx + 11, cy - 11); g.stroke();
    g.fillStyle = BRONZE; g.strokeStyle = INK; g.lineWidth = 1.8;
    g.beginPath(); g.moveTo(cx + 12, cy - 12); g.lineTo(cx + 2, cy - 10); g.lineTo(cx + 10, cy - 2); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = INK; g.beginPath(); g.arc(cx - 6, cy - 6, 2.2, 0, Math.PI * 2); g.fill();
  } else {
    g.strokeStyle = PAPER; g.lineWidth = 6.5;
    g.beginPath(); g.moveTo(cx - 16, cy + 16); g.lineTo(cx + 14, cy - 14); g.moveTo(cx + 16, cy + 16); g.lineTo(cx - 14, cy - 14); g.stroke();
    g.strokeStyle = INK; g.lineWidth = 2.6;
    g.beginPath(); g.moveTo(cx - 16, cy + 16); g.lineTo(cx + 14, cy - 14); g.moveTo(cx + 16, cy + 16); g.lineTo(cx - 14, cy - 14); g.stroke();
    for (const [dx, s] of [[14, 1], [-14, -1]] as const) {
      g.fillStyle = INK;
      g.beginPath(); g.moveTo(cx + dx, cy - 14); g.lineTo(cx + dx - s * 8, cy - 11); g.lineTo(cx + dx - s * 3, cy - 6); g.closePath(); g.fill();
    }
    g.fillStyle = PAPER; g.strokeStyle = INK; g.lineWidth = 2.4;
    g.beginPath(); g.arc(cx, cy + 3, 6.5, 0, Math.PI * 2); g.fill(); g.stroke();
  }
  return g.getImageData(0, 0, px, px);
}

/** 전투코끼리 탑뷰 미니어처 (88×88, 북향 0° 기준). body + SDF howdah. */
function elephantBodyIcon(routed = false, px = 88): ImageData {
  const [, g] = makeCanvas(px);
  const cx = px / 2, cy = px * 0.56;
  g.save();
  if (routed) { g.translate(cx, cy); g.rotate(0.18); g.translate(-cx, -cy); }
  g.fillStyle = 'rgba(28, 22, 14, 0.25)';
  g.beginPath(); g.ellipse(cx + 3, cy + 5, 19, 25, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = INK; g.lineWidth = 3.2;
  g.beginPath(); g.moveTo(cx, cy + 20); g.quadraticCurveTo(cx + (routed ? -5 : 2), cy + 29, cx + (routed ? -7 : 0), cy + 32); g.stroke();
  g.fillStyle = IVORY; g.strokeStyle = INK; g.lineWidth = 2;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(cx + s * 7, cy - 13);
    g.quadraticCurveTo(cx + s * 14, cy - 26, cx + s * 9, cy - 37);
    g.quadraticCurveTo(cx + s * 5, cy - 27, cx + s * 4, cy - 15);
    g.closePath(); g.fill(); g.stroke();
  }
  g.fillStyle = ELEPHANT_GRAY; g.strokeStyle = INK; g.lineWidth = 2.6;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.ellipse(cx + s * (routed ? 22 : 19), cy - 8, routed ? 11 : 9, 13, s * (routed ? -0.45 : -0.25), 0, Math.PI * 2);
    g.fill(); g.stroke();
    g.fillStyle = ELEPHANT_DARK;
    g.beginPath(); g.ellipse(cx + s * (routed ? 21 : 18), cy - 7, 5, 8, s * -0.25, 0, Math.PI * 2); g.fill();
    g.fillStyle = ELEPHANT_GRAY;
  }
  g.strokeStyle = PAPER; g.lineWidth = 6;
  g.beginPath(); g.ellipse(cx, cy, 16, 22, 0, 0, Math.PI * 2); g.stroke();
  g.fillStyle = ELEPHANT_GRAY; g.strokeStyle = INK; g.lineWidth = 2.8;
  g.beginPath(); g.ellipse(cx, cy, 16, 22, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  g.beginPath(); g.ellipse(cx, cy - 12, 12.5, 11, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = ELEPHANT_GRAY; g.strokeStyle = INK; g.lineWidth = 2.6;
  g.beginPath();
  g.moveTo(cx - 4.5, cy - 18);
  if (routed) {
    g.quadraticCurveTo(cx - 8, cy - 32, cx - 18, cy - 36);
    g.lineTo(cx - 14, cy - 41);
    g.quadraticCurveTo(cx - 2, cy - 33, cx + 4.5, cy - 18);
  } else {
    g.quadraticCurveTo(cx - 4, cy - 33, cx - 2.5, cy - 41);
    g.lineTo(cx + 2.5, cy - 41);
    g.quadraticCurveTo(cx + 4, cy - 33, cx + 4.5, cy - 18);
  }
  g.closePath(); g.fill(); g.stroke();
  g.fillStyle = WRECK_WOOD; g.strokeStyle = INK; g.lineWidth = 2.2;
  g.beginPath(); g.roundRect(cx - 11, cy - 5, 22, 18, 3); g.fill(); g.stroke();
  g.restore();
  return g.getImageData(0, 0, px, px);
}

function elephantHowdahSDF(px = 88): ImageData {
  const [, g] = makeCanvas(px);
  const cx = px / 2, cy = px * 0.56;
  g.fillStyle = '#000';
  g.beginPath(); g.roundRect(cx - 9, cy - 3, 18, 14, 2); g.fill();
  return g.getImageData(0, 0, px, px);
}

function cmdDiscSDF(px = 80): ImageData {
  const [, g] = makeCanvas(px);
  g.fillStyle = '#000';
  g.beginPath(); g.arc(px / 2, px / 2, 26, 0, Math.PI * 2); g.fill();
  return g.getImageData(0, 0, px, px);
}

function cmdFrameIcon(px = 80): ImageData {
  const [, g] = makeCanvas(px);
  const cx = px / 2, cy = px / 2;
  g.fillStyle = 'rgba(28, 22, 14, 0.28)';
  g.beginPath(); g.arc(cx + 2, cy + 4, 30, 0, Math.PI * 2); g.fill();
  g.strokeStyle = PAPER; g.lineWidth = 7;
  g.beginPath(); g.arc(cx, cy, 28, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = INK; g.lineWidth = 3.2;
  g.beginPath(); g.arc(cx, cy, 30, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = BRONZE; g.lineWidth = 4.2;
  g.beginPath(); g.arc(cx, cy, 26, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = INK; g.lineWidth = 1.6;
  g.beginPath(); g.arc(cx, cy, 23.5, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = IVORY; g.lineWidth = 2.6;
  g.beginPath(); g.moveTo(cx, cy + 16); g.lineTo(cx, cy - 12); g.stroke();
  g.fillStyle = IVORY; g.strokeStyle = INK; g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(cx, cy - 3);
  g.quadraticCurveTo(cx - 12, cy - 6, cx - 15, cy - 14);
  g.quadraticCurveTo(cx - 6, cy - 12, cx, cy - 9);
  g.quadraticCurveTo(cx + 6, cy - 12, cx + 15, cy - 14);
  g.quadraticCurveTo(cx + 12, cy - 6, cx, cy - 3);
  g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#E8C563'; g.strokeStyle = INK; g.lineWidth = 1.6;
  g.beginPath(); g.arc(cx, cy - 14, 4.2, 0, Math.PI * 2); g.fill(); g.stroke();
  g.strokeStyle = IVORY; g.lineWidth = 2.8;
  g.beginPath(); g.moveTo(cx - 8, cy + 7); g.lineTo(cx + 8, cy + 7); g.stroke();
  g.fillStyle = '#E8C563';
  g.beginPath(); g.moveTo(cx, cy + 12); g.lineTo(cx + 4, cy + 16); g.lineTo(cx, cy + 20); g.lineTo(cx - 4, cy + 16); g.closePath(); g.fill();
  return g.getImageData(0, 0, px, px);
}

/** 고대 군선 선체(SDF, icon-color = 세력색, 북향 0°). 캔버스에 크게 채워 1440×900에서도 선명히 읽힌다. */
function shipHullSDF(px = 96): ImageData {
  const [, g] = makeCanvas(px);
  const cx = px / 2;
  g.fillStyle = '#000';
  g.beginPath();
  g.moveTo(cx, 12);
  g.quadraticCurveTo(cx + 18, 30, cx + 16.5, 58);
  g.quadraticCurveTo(cx + 13, 81, cx + 7, 89);
  g.lineTo(cx - 7, 89);
  g.quadraticCurveTo(cx - 13, 81, cx - 16.5, 58);
  g.quadraticCurveTo(cx - 18, 30, cx, 12);
  g.closePath(); g.fill();
  return g.getImageData(0, 0, px, px);
}

/** 고대 군선 디테일(굵고 선명한 노·청동 충각·갑판 능선·부푼 사각 돛). */
function shipDetailIcon(withSail = false, px = 96): ImageData {
  const [, g] = makeCanvas(px);
  const cx = px / 2;

  // 수면 그림자
  g.fillStyle = 'rgba(22, 30, 38, 0.24)';
  g.beginPath(); g.ellipse(cx + 3, 54, 17, 36, 0, 0, Math.PI * 2); g.fill();

  // 좌우 노 5쌍 (굵고 간격을 넓혀 축소 시에도 또렷하게!)
  const span = withSail ? 29 : 41;
  g.strokeStyle = PAPER; g.lineWidth = 6.2;
  for (let i = 0; i < 5; i++) {
    const y = 32 + i * 10.5;
    g.beginPath(); g.moveTo(cx - 12, y); g.lineTo(cx - span, y + 6); g.moveTo(cx + 12, y); g.lineTo(cx + span, y + 6); g.stroke();
  }
  g.strokeStyle = WRECK_WOOD; g.lineWidth = 3.2;
  for (let i = 0; i < 5; i++) {
    const y = 32 + i * 10.5;
    g.beginPath(); g.moveTo(cx - 12, y); g.lineTo(cx - span, y + 6); g.moveTo(cx + 12, y); g.lineTo(cx + span, y + 6); g.stroke();
  }

  // 선체 양피지 림 + 짙은 잉크 외곽선
  const hullPath = () => {
    g.beginPath();
    g.moveTo(cx, 11);
    g.quadraticCurveTo(cx + 18.5, 30, cx + 17, 58);
    g.quadraticCurveTo(cx + 13.5, 81, cx + 7.5, 89);
    g.lineTo(cx - 7.5, 89);
    g.quadraticCurveTo(cx - 13.5, 81, cx - 17, 58);
    g.quadraticCurveTo(cx - 18.5, 30, cx, 11);
    g.closePath();
  };
  g.strokeStyle = PAPER; g.lineWidth = 7.5; hullPath(); g.stroke();
  g.strokeStyle = INK; g.lineWidth = 3.2; hullPath(); g.stroke();

  // 청동 충각(rostrum) 뱃머리
  g.fillStyle = BRONZE; g.strokeStyle = INK; g.lineWidth = 2.4;
  g.beginPath(); g.moveTo(cx, 2); g.lineTo(cx + 7.5, 22); g.lineTo(cx - 7.5, 22); g.closePath(); g.fill(); g.stroke();

  // 갑판 중앙선 & 양옆 뱃전선
  g.strokeStyle = 'rgba(243,236,221,0.72)'; g.lineWidth = 2.6;
  g.beginPath(); g.moveTo(cx, 24); g.lineTo(cx, 82); g.stroke();
  g.strokeStyle = 'rgba(43,36,25,0.45)'; g.lineWidth = 1.8;
  g.beginPath(); g.moveTo(cx - 8, 30); g.lineTo(cx - 8, 78); g.moveTo(cx + 8, 30); g.lineTo(cx + 8, 78); g.stroke();

  // 선미 장식
  g.fillStyle = BRONZE; g.strokeStyle = INK; g.lineWidth = 1.8;
  g.beginPath(); g.arc(cx, 86, 4.8, 0, Math.PI * 2); g.fill(); g.stroke();

  if (withSail) {
    // 바람에 크게 부풀어 오른 사각 돛
    g.strokeStyle = WRECK_WOOD; g.lineWidth = 4.2;
    g.beginPath(); g.moveTo(cx - 34, 52); g.lineTo(cx + 34, 52); g.stroke();
    g.fillStyle = IVORY; g.strokeStyle = INK; g.lineWidth = 2.8;
    g.beginPath();
    g.moveTo(cx - 31, 52);
    g.quadraticCurveTo(cx, 27, cx + 31, 52);
    g.quadraticCurveTo(cx, 42, cx - 31, 52);
    g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = '#8F242B'; g.lineWidth = 2.6;
    g.beginPath(); g.moveTo(cx, 38); g.lineTo(cx, 48); g.stroke();
    g.strokeStyle = 'rgba(43,36,25,0.36)'; g.lineWidth = 2;
    for (const dx of [-14, 14]) { g.beginPath(); g.moveTo(cx + dx, 41); g.lineTo(cx + dx, 49); g.stroke(); }
  } else {
    g.fillStyle = WRECK_WOOD; g.strokeStyle = INK; g.lineWidth = 1.8;
    g.beginPath(); g.arc(cx, 50, 4.8, 0, Math.PI * 2); g.fill(); g.stroke();
  }
  return g.getImageData(0, 0, px, px);
}

/** 격침된 군선 잔해 (88×88). 두 동강 난 선체 + 선명한 물거품 링 + 붉은 침몰 X. */
function shipWreckIcon(px = 88): ImageData {
  const [, g] = makeCanvas(px);
  const cx = px / 2, cy = px / 2;
  // 물거품 링 (바다 위 대비 강화)
  g.fillStyle = 'rgba(243,236,221,0.45)';
  g.beginPath(); g.ellipse(cx, cy, 34, 24, -0.2, 0, Math.PI * 2); g.fill();
  g.strokeStyle = PAPER; g.lineWidth = 3.2;
  g.beginPath(); g.ellipse(cx, cy, 32, 22, -0.2, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = 'rgba(43,36,25,0.38)'; g.lineWidth = 2;
  g.beginPath(); g.ellipse(cx, cy, 24, 16, -0.2, 0, Math.PI * 2); g.stroke();
  // 두 동강 난 선체
  g.save();
  g.translate(cx - 11, cy + 3); g.rotate(-0.6);
  g.fillStyle = WRECK_WOOD; g.strokeStyle = INK; g.lineWidth = 2.8;
  g.beginPath(); g.roundRect(-18, -7.5, 25, 15, 5); g.fill(); g.stroke();
  g.restore();
  g.save();
  g.translate(cx + 12, cy - 3); g.rotate(0.45);
  g.fillStyle = WRECK_WOOD; g.strokeStyle = INK; g.lineWidth = 2.8;
  g.beginPath(); g.roundRect(-10, -7, 25, 14, 5); g.fill(); g.stroke();
  g.restore();
  // 부러진 노 파편
  g.strokeStyle = INK; g.lineWidth = 2.8;
  g.beginPath(); g.moveTo(cx - 24, cy - 15); g.lineTo(cx - 9, cy - 8); g.moveTo(cx + 14, cy + 16); g.lineTo(cx + 27, cy + 9); g.stroke();
  // 뚜렷한 침몰 X
  g.strokeStyle = PAPER; g.lineWidth = 8.5;
  g.beginPath(); g.moveTo(cx - 14, cy - 14); g.lineTo(cx + 14, cy + 14); g.moveTo(cx + 14, cy - 14); g.lineTo(cx - 14, cy + 14); g.stroke();
  g.strokeStyle = '#9E1F28'; g.lineWidth = 4.4;
  g.beginPath(); g.moveTo(cx - 14, cy - 14); g.lineTo(cx + 14, cy + 14); g.moveTo(cx + 14, cy - 14); g.lineTo(cx - 14, cy + 14); g.stroke();
  return g.getImageData(0, 0, px, px);
}

/** 교전 아이콘 (80×80): 방패 버스트 + 교차 글라디우스. */
function clashIcon(px = 80): ImageData {
  const [, g] = makeCanvas(px);
  const cx = px / 2, cy = px / 2;
  g.fillStyle = PAPER; g.strokeStyle = '#A4243B'; g.lineWidth = 2.6;
  g.beginPath();
  const spikes = 10;
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? 27 : 15;
    const a = (i * Math.PI) / spikes - Math.PI / 2;
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.closePath(); g.fill(); g.stroke();
  for (const s of [-1, 1]) {
    g.save();
    g.translate(cx, cy); g.rotate(s * Math.PI / 4);
    g.fillStyle = '#E5DFD3'; g.strokeStyle = INK; g.lineWidth = 2.1;
    g.beginPath(); g.moveTo(0, -23); g.lineTo(4.2, -13); g.lineTo(3.4, 9); g.lineTo(-3.4, 9); g.lineTo(-4.2, -13); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = BRONZE; g.strokeStyle = INK; g.lineWidth = 1.8;
    g.beginPath(); g.roundRect(-8, 8, 16, 4.5, 2); g.fill(); g.stroke();
    g.fillStyle = WRECK_WOOD; g.fillRect(-2.4, 12.5, 4.8, 7.5);
    g.fillStyle = BRONZE; g.beginPath(); g.arc(0, 21.5, 3.2, 0, Math.PI * 2); g.fill(); g.stroke();
    g.restore();
  }
  return g.getImageData(0, 0, px, px);
}

function destroyedMarkIcon(px = 48): ImageData {
  const [, g] = makeCanvas(px);
  const cx = px / 2, cy = px / 2;
  g.fillStyle = 'rgba(243,236,221,0.75)'; g.strokeStyle = INK; g.lineWidth = 2;
  g.beginPath(); g.arc(cx, cy, 13, 0, Math.PI * 2); g.fill(); g.stroke();
  g.strokeStyle = INK; g.lineWidth = 3;
  g.beginPath(); g.moveTo(cx - 6, cy - 6); g.lineTo(cx + 6, cy + 6); g.moveTo(cx + 6, cy - 6); g.lineTo(cx - 6, cy + 6); g.stroke();
  return g.getImageData(0, 0, px, px);
}

// ── 추가 모델 레이어 GeoJSON 생성 ────────────────────────────────────────────────
type Feat = { type: 'Feature'; id?: string; properties: Record<string, unknown>; geometry: { type: string; coordinates: unknown } };
type FC = { type: 'FeatureCollection'; features: Feat[] };

function wakePolygon(at: LonLat, facing: number, lenM: number, spreadM: number): LonLat[] {
  const back = (facing + 180) % 360;
  const tip = offsetBearing(at, back, lenM * 0.12);
  const left = offsetBearing(offsetBearing(at, back, lenM), (back + 90) % 360, spreadM);
  const right = offsetBearing(offsetBearing(at, back, lenM), (back + 270) % 360, spreadM);
  const inner = offsetBearing(at, back, lenM * 0.7);
  return [tip, left, inner, right, tip];
}

function isNearRetreatArrow(u: FrameUnit, phase: BoardPhase): boolean {
  return (phase.arrows ?? []).some(a => a.kind === 'retreat' && distanceKm(a.from, u.at) < 2.2);
}

/** 함대 편대 배치. 1440×900에서 배가 뭉치지 않고 한 척씩 뚜렷이 읽히게 간격을 넉넉히 잡는다. */
function fleetLayout(u: FrameUnit, zoom: number, sailing: boolean): { at: LonLat; facing: number; state: 'active' | 'routed' | 'destroyed'; size: number }[] {
  const s = shapeOf(u, zoom, 28);
  const frontMid = lineLerp(s.front, 0.5), backMid = lineLerp(s.back, 0.5);
  const baseFacing = u.facing ?? 0;
  const state: 'active' | 'routed' | 'destroyed' = u.status === 'destroyed' ? 'destroyed' : (u.status === 'routed' || sailing) ? 'routed' : 'active';
  const big = (u.strength ?? 0) >= 150;
  // 대형 전열(예: 로마 200척)은 2열×2척(4척), 일반 편대는 1열 2~3척으로 시원하게 배치해 배 실루엣을 키운다.
  const rows = big ? 2 : 1;
  const cols = state === 'destroyed' ? 2 : big ? 2 : 2;
  const sideDeg = (baseFacing + 90) % 360;
  const backDeg = (baseFacing + 180) % 360;
  // 줌 11.9에서 1px ≈ 10m → 배가 서로 안 겹치되 편대가 단단하고 응집력 있게 읽히는 간격
  const mpp = (156543.03 * Math.cos((u.at[1] * Math.PI) / 180)) / 2 ** zoom;
  const colGapM = Math.max(460, mpp * (big ? 46 : 44));
  const rowGapM = Math.max(500, mpp * 48);
  const center = mix(frontMid, backMid, 0.5);
  const out: { at: LonLat; facing: number; state: 'active' | 'routed' | 'destroyed'; size: number }[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const sideOff = (c - (cols - 1) / 2) * colGapM;
      const depthOff = (r - (rows - 1) / 2) * rowGapM;
      let p = offsetBearing(offsetBearing(center, sideDeg, sideOff), backDeg, depthOff);
      let ang = baseFacing;
      if (state === 'routed') {
        const j1 = hash01(`${u.id}:${r}:${c}:a`) - 0.5;
        const j2 = hash01(`${u.id}:${r}:${c}:b`) - 0.5;
        p = metersToLonLat(p, j1 * 240, j2 * 240);
        ang = (baseFacing + j1 * 32 + 360) % 360;
      } else if (state === 'destroyed') {
        const j1 = hash01(`${u.id}:${r}:${c}:d1`) - 0.5;
        p = metersToLonLat(p, j1 * 260, (c - 0.5) * 180);
        ang = (baseFacing + (c === 0 ? -24 : 28) + 360) % 360;
      }
      out.push({ at: p, facing: ang, state, size: big ? 1.06 : 0.96 });
    }
  }
  return out;
}

function elephantLayout(u: FrameUnit): { at: LonLat; facing: number; routed: boolean }[] {
  const f = u.facing ?? 0;
  const side = (f + 90) % 360;
  const routed = u.status === 'routed';
  return [-150, 0, 150].map((m, idx) => {
    let p = offsetBearing(u.at, side, m);
    let ang = f;
    if (routed) {
      const j = hash01(`${u.id}:e:${idx}`) - 0.5;
      p = metersToLonLat(p, j * 140, (idx - 1) * 55);
      ang = (f + (idx - 1) * 28 + 360) % 360;
    }
    return { at: p, facing: ang, routed };
  });
}

function scatterDots(coords: LonLat[], seed: string): LonLat[] {
  return coords.map((p, k) => {
    const jx = (hash01(`${seed}:x:${k}`) - 0.5) * 90;
    const jy = (hash01(`${seed}:y:${k}`) - 0.5) * 90;
    return metersToLonLat(p, jx, jy);
  });
}

function buildModels(board: BoardData, frame: Frame, t: number, palette: Record<string, string>, zoom: number): FC {
  const color = (actor: string) => palette[actor] ?? '#8A8F98';
  const models: FC = { type: 'FeatureCollection', features: [] };
  const curPhase = board.phases[Math.min(board.phases.length - 1, frame.at)];
  const seenIds = new Set<string>();
  const allUnits: FrameUnit[] = [...frame.units];
  if (Math.abs(t - frame.at) < 0.35 || frame.frac > 0.65) {
    for (const pu of curPhase.units) {
      if (pu.status === 'destroyed' && !frame.units.some(x => x.id === pu.id && x.opacity > 0.01)) {
        allUnits.push({ ...pu, opacity: 0.9 });
      }
    }
  }
  const mpp = (156543.03 * Math.cos((board.center[1] * Math.PI) / 180)) / 2 ** zoom;
  const wakeLen = Math.min(720, Math.max(220, mpp * 18));
  const wakeW = Math.min(240, Math.max(70, mpp * 5.8));

  for (const u of allUnits) {
    if (seenIds.has(u.id)) continue;
    seenIds.add(u.id);
    const col = color(u.actor);
    const base = { id: u.id, board: board.id, actor: u.actor, color: col, label: u.label, arm: u.arm, status: u.status ?? 'active' };

    if (u.arm === 'fleet') {
      const sailing = u.status === 'routed' || isNearRetreatArrow(u, curPhase);
      const ships = fleetLayout(u, zoom, sailing);
      ships.forEach((sh, k) => {
        if (sh.state !== 'destroyed') {
          models.features.push({
            type: 'Feature',
            id: `${u.id}#wake-${k}`,
            properties: { ...base, kind: 'fleet-wake', opacity: +(Math.min(1, u.opacity) * (sh.state === 'routed' ? 0.35 : 0.44)).toFixed(3) },
            geometry: { type: 'Polygon', coordinates: [wakePolygon(sh.at, sh.facing, wakeLen, wakeW)] },
          });
        }
        models.features.push({
          type: 'Feature',
          id: `${u.id}#ship-${k}`,
          properties: {
            ...base,
            kind: 'fleet-ship',
            shipState: sh.state,
            facing: sh.facing,
            size: sh.size,
            opacity: +(sh.state === 'destroyed' ? 0.95 : sh.state === 'routed' ? Math.max(0.75, u.opacity) : u.opacity).toFixed(3),
          },
          geometry: { type: 'Point', coordinates: sh.at },
        });
      });
    } else if (u.arm === 'elephant') {
      if (u.opacity <= 0.02 && u.status !== 'destroyed') continue;
      elephantLayout(u).forEach((el, k) => {
        models.features.push({
          type: 'Feature',
          id: `${u.id}#ele-${k}`,
          properties: { ...base, kind: 'elephant', routed: el.routed, facing: el.facing, opacity: +Math.max(el.routed ? 0.72 : 0.95, u.opacity).toFixed(3) },
          geometry: { type: 'Point', coordinates: el.at },
        });
      });
    } else if (u.arm === 'command') {
      if (u.opacity <= 0.02) continue;
      models.features.push({
        type: 'Feature',
        id: `${u.id}#cmd`,
        properties: { ...base, kind: 'command', opacity: +u.opacity.toFixed(3) },
        geometry: { type: 'Point', coordinates: u.at },
      });
    } else if (u.status === 'destroyed') {
      models.features.push({
        type: 'Feature',
        id: `${u.id}#dead`,
        properties: { ...base, kind: 'destroyed-mark', opacity: 0.65 },
        geometry: { type: 'Point', coordinates: u.at },
      });
    } else if (u.opacity > 0.1) {
      const s = shapeOf(u, zoom, 28);
      const center = mix(lineLerp(s.front, 0.5), lineLerp(s.back, 0.5), 0.5);
      models.features.push({
        type: 'Feature',
        id: `${u.id}#emb`,
        properties: { ...base, kind: 'emblem', icon: `emb-${u.arm}`, opacity: +(u.opacity * (u.status === 'routed' ? 0.62 : 0.8)).toFixed(3) },
        geometry: { type: 'Point', coordinates: center },
      });
    }
  }
  return models;
}

function buildFx(board: BoardData, frame: Frame, palette: Record<string, string>): FC {
  const color = (actor: string) => palette[actor] ?? '#8A8F98';
  const fx: FC = { type: 'FeatureCollection', features: [] };
  const prevPhase = board.phases[Math.max(0, frame.i)];
  const curPhase = board.phases[Math.min(board.phases.length - 1, frame.at)];
  for (const u of curPhase.units) {
    const prev = prevPhase.units.find(x => x.id === u.id);
    if (prev?.path && prev.path.length >= 2 && frame.i < board.phases.length - 1) {
      fx.features.push({
        type: 'Feature',
        id: `${u.id}#trail`,
        properties: { kind: 'trail', color: color(u.actor), opacity: u.status === 'routed' ? 0.48 : 0.62 },
        geometry: { type: 'LineString', coordinates: prev.path },
      });
    } else if (u.status === 'routed' && prev && distanceKm(prev.at, u.at) > 0.22) {
      fx.features.push({
        type: 'Feature',
        id: `${u.id}#rtrail`,
        properties: { kind: 'trail', color: color(u.actor), opacity: 0.48 },
        geometry: { type: 'LineString', coordinates: [prev.at, u.at] },
      });
    }
  }
  frame.clashes.forEach((c, idx) => {
    fx.features.push({
      type: 'Feature',
      id: `clash-pulse-${idx}`,
      properties: { kind: 'clash-pulse' },
      geometry: { type: 'Point', coordinates: c.at },
    });
  });
  return fx;
}

// ── 메인 컨트롤러 ────────────────────────────────────────────────────────────────
export function createBattle(
  map: maplibregl.Map,
  opts: { palette: Record<string, string>; before?: () => string | undefined; onSelect: (sel: string) => void; hideLabels?: (names: string[]) => void },
) {
  let board: BoardData | null = null, t = 0, frame: Frame | null = null;
  let raf = 0, last = 0, holdUntil = 0, isPlaying = false;
  let lastNarrow: boolean | null = null;
  let lastArrowKey = '', lastMarkKey = '', lastFxKey = '', lastHiddenKey = '', lastModelsKey = '';
  let lastUnitsEmpty = false, lastModelsEmpty = false;
  let lastLabelMs = 0, lastPulseMs = 0, lastPulseIdx = -1, lastDataMs = 0;
  const labelCache = new Map<string, string>();
  const dotsCache = new Map<string, LonLat[]>();
  const frameFns = new Set<(t: number, f: Frame) => void>();
  const phaseFns = new Set<(i: number, p: BoardPhase) => void>();
  const quoteFns = new Set<(q: BoardQuote | null) => void>();

  const isNarrow = () => map.getContainer().clientWidth <= 640;

  function addImages() {
    for (const arm of ['infantry', 'cavalry', 'light'] as const) {
      if (!map.hasImage(`emb-${arm}`)) map.addImage(`emb-${arm}`, armEmblem(arm), { pixelRatio: 2 });
    }
    if (!map.hasImage('ele-body')) map.addImage('ele-body', elephantBodyIcon(false), { pixelRatio: 2 });
    if (!map.hasImage('ele-routed')) map.addImage('ele-routed', elephantBodyIcon(true), { pixelRatio: 2 });
    if (!map.hasImage('ele-howdah')) map.addImage('ele-howdah', elephantHowdahSDF(), { pixelRatio: 2, sdf: true });
    if (!map.hasImage('cmd-disc')) map.addImage('cmd-disc', cmdDiscSDF(), { pixelRatio: 2, sdf: true });
    if (!map.hasImage('cmd-frame')) map.addImage('cmd-frame', cmdFrameIcon(), { pixelRatio: 2 });
    if (!map.hasImage('ship-hull')) map.addImage('ship-hull', shipHullSDF(), { pixelRatio: 2, sdf: true });
    if (!map.hasImage('ship-detail')) map.addImage('ship-detail', shipDetailIcon(false), { pixelRatio: 2 });
    if (!map.hasImage('ship-sail')) map.addImage('ship-sail', shipDetailIcon(true), { pixelRatio: 2 });
    if (!map.hasImage('ship-wreck')) map.addImage('ship-wreck', shipWreckIcon(), { pixelRatio: 2 });
    if (!map.hasImage('battle-clash')) map.addImage('battle-clash', clashIcon(), { pixelRatio: 2 });
    if (!map.hasImage('battle-destroyed')) map.addImage('battle-destroyed', destroyedMarkIcon(), { pixelRatio: 2 });
  }

  function ensure() {
    if (map.getSource('battle-units')) return;
    const before = opts.before?.();
    for (const id of ['battle-units', 'battle-labels', 'battle-arrows', 'battle-marks', 'battle-models', 'battle-fx']) {
      map.addSource(id, { type: 'geojson', data: EMPTY as any, promoteId: 'id' });
    }
    addImages();
    lastNarrow = null;

    const notSpecial = ['!', ['in', ['get', 'arm'], ['literal', SPECIAL_ARMS]]] as any;

    // 1. 기동/패주 궤적
    map.addLayer({
      id: 'battle-trail',
      type: 'line',
      source: 'battle-fx',
      filter: ['==', ['get', 'kind'], 'trail'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': ['get', 'color'], 'line-width': 2.0, 'line-dasharray': [2, 2.2], 'line-opacity': ['get', 'opacity'] },
    }, before);

    // 2. 기동 화살표 (advance 실선 · flank 강조 점선 · retreat 반투명 파선)
    map.addLayer({
      id: 'battle-arrow',
      type: 'fill',
      source: 'battle-arrows',
      filter: ['==', ['get', 'kind'], 'arrow'],
      paint: {
        'fill-color': ['get', 'color'],
        'fill-opacity': ['case', ['==', ['get', 'move'], 'retreat'], 0.44, ['==', ['get', 'move'], 'flank'], 0.72, 0.64],
      },
    }, before);
    map.addLayer({
      id: 'battle-arrow-line',
      type: 'line',
      source: 'battle-arrows',
      filter: ['all', ['==', ['get', 'kind'], 'arrow'], ['==', ['get', 'move'], 'advance']],
      layout: { 'line-join': 'round' },
      paint: { 'line-color': INK, 'line-width': 1.25, 'line-opacity': 0.76 },
    }, before);
    map.addLayer({
      id: 'battle-arrow-dash',
      type: 'line',
      source: 'battle-arrows',
      filter: ['all', ['==', ['get', 'kind'], 'arrow'], ['!=', ['get', 'move'], 'advance']],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': ['case', ['==', ['get', 'move'], 'flank'], PAPER, INK],
        'line-width': ['case', ['==', ['get', 'move'], 'flank'], 1.8, 1.3],
        'line-dasharray': [2.4, 1.8],
        'line-opacity': ['case', ['==', ['get', 'move'], 'flank'], 0.92, 0.65],
      },
    }, before);

    // 3. 육군 대형 (battle-shadow blur·fill-pattern 제거로 GPU 비용 대폭 절감, 병사 점 가독성 향상)
    map.addLayer({
      id: 'battle-body',
      type: 'fill',
      source: 'battle-units',
      filter: ['all', ['==', ['get', 'kind'], 'body'], notSpecial],
      paint: {
        'fill-color': ['get', 'color'],
        'fill-opacity': ['*', ['case', ['==', ['get', 'arm'], 'light'], 0.2, ['==', ['get', 'status'], 'routed'], 0.26, 0.36], ['get', 'opacity']],
      },
    }, before);
    map.addLayer({
      id: 'battle-body-line',
      type: 'line',
      source: 'battle-units',
      filter: ['all', ['==', ['get', 'kind'], 'body'], notSpecial, ['!=', ['get', 'arm'], 'light'], ['!=', ['get', 'status'], 'routed']],
      layout: { 'line-join': 'round' },
      paint: { 'line-color': INK, 'line-width': 1.55, 'line-opacity': ['get', 'opacity'] },
    }, before);
    map.addLayer({
      id: 'battle-body-dash',
      type: 'line',
      source: 'battle-units',
      filter: ['all', ['==', ['get', 'kind'], 'body'], notSpecial, ['any', ['==', ['get', 'arm'], 'light'], ['==', ['get', 'status'], 'routed']]],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': INK, 'line-width': 1.35, 'line-dasharray': [2.2, 1.8], 'line-opacity': ['get', 'opacity'] },
    }, before);
    map.addLayer({
      id: 'battle-front',
      type: 'fill',
      source: 'battle-units',
      filter: ['all', ['==', ['get', 'kind'], 'front'], notSpecial, ['!=', ['get', 'arm'], 'light']],
      paint: { 'fill-color': INK, 'fill-opacity': ['*', 0.54, ['get', 'opacity']] },
    }, before);

    // 4. 병사 점
    map.addLayer({
      id: 'battle-dots',
      type: 'circle',
      source: 'battle-units',
      filter: ['all', ['==', ['get', 'kind'], 'dots'], notSpecial],
      paint: {
        'circle-color': ['get', 'color'],
        'circle-opacity': ['get', 'opacity'],
        'circle-radius': ['interpolate', ['exponential', 1.8], ['zoom'], 11, 1.35, 13, 2.35, 15, 4.1],
        'circle-stroke-color': PAPER,
        'circle-stroke-width': 0.35,
        'circle-stroke-opacity': ['*', 0.72, ['get', 'opacity']],
        'circle-pitch-alignment': 'map',
      },
    }, before);

    // 5. 보병·기병·경보병 전술 엠블럼
    map.addLayer({
      id: 'battle-emblem',
      type: 'symbol',
      source: 'battle-models',
      filter: ['==', ['get', 'kind'], 'emblem'],
      layout: {
        'icon-image': ['get', 'icon'],
        'icon-size': ['interpolate', ['linear'], ['zoom'], 10.5, 0.28, 12.5, 0.38, 14.5, 0.48],
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
      paint: { 'icon-opacity': ['*', 0.82, ['get', 'opacity']] },
    }, before);

    // 6. 함대 항적 + 개별 군선 편대 (선체 크기 대폭 확대, 격침 잔해는 선체 위에 배치!)
    map.addLayer({
      id: 'battle-fleet-wake',
      type: 'fill',
      source: 'battle-models',
      filter: ['==', ['get', 'kind'], 'fleet-wake'],
      paint: { 'fill-color': PAPER, 'fill-opacity': ['get', 'opacity'] },
    }, before);
    map.addLayer({
      id: 'battle-fleet-ship',
      type: 'symbol',
      source: 'battle-models',
      filter: ['all', ['==', ['get', 'kind'], 'fleet-ship'], ['!=', ['get', 'shipState'], 'destroyed']],
      layout: {
        'icon-image': 'ship-hull',
        'icon-size': ['interpolate', ['linear'], ['zoom'], 10.5, ['*', ['get', 'size'], 0.78], 12, ['*', ['get', 'size'], 1.02], 14, ['*', ['get', 'size'], 1.3]],
        'icon-rotate': ['get', 'facing'],
        'icon-rotation-alignment': 'map',
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
      paint: { 'icon-color': ['get', 'color'], 'icon-opacity': ['get', 'opacity'] },
    }, before);
    map.addLayer({
      id: 'battle-fleet-detail',
      type: 'symbol',
      source: 'battle-models',
      filter: ['all', ['==', ['get', 'kind'], 'fleet-ship'], ['!=', ['get', 'shipState'], 'destroyed']],
      layout: {
        'icon-image': ['case', ['==', ['get', 'shipState'], 'routed'], 'ship-sail', 'ship-detail'],
        'icon-size': ['interpolate', ['linear'], ['zoom'], 10.5, ['*', ['get', 'size'], 0.78], 12, ['*', ['get', 'size'], 1.02], 14, ['*', ['get', 'size'], 1.3]],
        'icon-rotate': ['get', 'facing'],
        'icon-rotation-alignment': 'map',
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
      paint: { 'icon-opacity': ['get', 'opacity'] },
    }, before);
    map.addLayer({
      id: 'battle-fleet-wreck',
      type: 'symbol',
      source: 'battle-models',
      filter: ['all', ['==', ['get', 'kind'], 'fleet-ship'], ['==', ['get', 'shipState'], 'destroyed']],
      layout: {
        'icon-image': 'ship-wreck',
        'icon-size': ['interpolate', ['linear'], ['zoom'], 10.5, 0.72, 12, 0.92, 14, 1.15],
        'icon-rotate': ['get', 'facing'],
        'icon-rotation-alignment': 'map',
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
      paint: { 'icon-opacity': ['get', 'opacity'] },
    }, before);

    // 7. 전투코끼리 미니어처
    map.addLayer({
      id: 'battle-elephant',
      type: 'symbol',
      source: 'battle-models',
      filter: ['==', ['get', 'kind'], 'elephant'],
      layout: {
        'icon-image': ['case', ['==', ['get', 'routed'], true], 'ele-routed', 'ele-body'],
        'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.42, 13, 0.62, 15, 0.82],
        'icon-rotate': ['get', 'facing'],
        'icon-rotation-alignment': 'map',
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
      paint: { 'icon-opacity': ['get', 'opacity'] },
    }, before);
    map.addLayer({
      id: 'battle-elephant-howdah',
      type: 'symbol',
      source: 'battle-models',
      filter: ['==', ['get', 'kind'], 'elephant'],
      layout: {
        'icon-image': 'ele-howdah',
        'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.42, 13, 0.62, 15, 0.82],
        'icon-rotate': ['get', 'facing'],
        'icon-rotation-alignment': 'map',
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
      paint: { 'icon-color': ['get', 'color'], 'icon-opacity': ['get', 'opacity'] },
    }, before);

    // 8. 지휘관 원형 룬델 군기 메달
    map.addLayer({
      id: 'battle-command-disc',
      type: 'symbol',
      source: 'battle-models',
      filter: ['==', ['get', 'kind'], 'command'],
      layout: {
        'icon-image': 'cmd-disc',
        'icon-size': ['interpolate', ['linear'], ['zoom'], 10.5, 0.62, 13, 0.78, 15, 0.92],
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
      paint: { 'icon-color': ['get', 'color'], 'icon-opacity': ['get', 'opacity'] },
    }, before);
    map.addLayer({
      id: 'battle-command',
      type: 'symbol',
      source: 'battle-models',
      filter: ['==', ['get', 'kind'], 'command'],
      layout: {
        'icon-image': 'cmd-frame',
        'icon-size': ['interpolate', ['linear'], ['zoom'], 10.5, 0.62, 13, 0.78, 15, 0.92],
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
      paint: { 'icon-opacity': ['get', 'opacity'] },
    }, before);

    // 9. 육군 궤멸 흔적
    map.addLayer({
      id: 'battle-destroyed',
      type: 'symbol',
      source: 'battle-models',
      filter: ['==', ['get', 'kind'], 'destroyed-mark'],
      layout: {
        'icon-image': 'battle-destroyed',
        'icon-size': 0.52,
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
      paint: { 'icon-opacity': ['*', 0.72, ['get', 'opacity']] },
    }, before);

    // 10. 교전 충격파 링 + 교차 글라디우스
    map.addLayer({
      id: 'battle-clash-pulse',
      type: 'circle',
      source: 'battle-fx',
      filter: ['==', ['get', 'kind'], 'clash-pulse'],
      paint: {
        'circle-radius': 24,
        'circle-color': 'transparent',
        'circle-stroke-color': '#A4243B',
        'circle-stroke-width': 2.5,
        'circle-stroke-opacity': 0.52,
      },
    }, before);
    map.addLayer({
      id: 'battle-clash',
      type: 'symbol',
      source: 'battle-marks',
      layout: {
        'icon-image': 'battle-clash',
        'icon-size': 0.68,
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
        'text-optional': true,
        'text-field': ['get', 'label'],
        'text-font': ['KlokanTech Noto Sans CJK Regular'],
        'text-size': 11,
        'text-offset': [0, 2.0],
        'text-anchor': 'top',
      },
      paint: { 'text-color': '#7A1B22', 'text-halo-color': PAPER, 'text-halo-width': 1.8 },
    }, before);

    // 11. 통합 이름표 (별도 소스 battle-labels로 분리해 재생 중 콜리전 재계산 빈도 제한!)
    map.addLayer({
      id: 'battle-label',
      type: 'symbol',
      source: 'battle-labels',
      minzoom: 9,
      layout: {
        'text-field': ['get', 'displayLabel'],
        'text-font': ['KlokanTech Noto Sans CJK Regular'],
        'text-size': ['case', ['==', ['get', 'isCmd'], true], 13, 11.5],
        'text-max-width': 8.5,
        'text-line-height': 1.15,
        'text-variable-anchor': ['top', 'bottom', 'right', 'left'],
        'text-radial-offset': ['case', ['==', ['get', 'isCmd'], true], 1.7, ['==', ['get', 'arm'], 'fleet'], 1.9, 1.35],
        'text-justify': 'auto',
        'text-padding': 5,
        'text-allow-overlap': false,
        'text-ignore-placement': false,
        'text-optional': true,
        'symbol-sort-key': ['get', 'sortKey'],
      },
      paint: {
        'text-color': INK,
        'text-halo-color': PAPER,
        'text-halo-width': ['case', ['==', ['get', 'isCmd'], true], 2.2, 1.8],
        'text-opacity': ['get', 'opacity'],
      },
    }, before);

    const clickable = ['battle-body', 'battle-fleet-ship', 'battle-fleet-detail', 'battle-fleet-wreck', 'battle-elephant', 'battle-command', 'battle-label', 'battle-destroyed'];
    for (const lid of clickable) {
      map.on('click', lid, e => { const f = e.features?.[0]; if (f && board) opts.onSelect(`unit:${board.id}:${f.properties?.id}`); });
      map.on('mouseenter', lid, () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', lid, () => { map.getCanvas().style.cursor = ''; });
    }
    map.on('zoomend', () => { if (board && !isPlaying) render(true); });
    map.on('resize', () => { if (board) render(true); });
  }

  /** narrow 값이 실제로 바뀔 때만 setLayoutProperty 호출 (매 프레임 symbol layout 리빌드 방지!). */
  function applyResponsiveTypography(narrow: boolean) {
    if (lastNarrow === narrow || !map.getLayer('battle-label')) return;
    lastNarrow = narrow;
    map.setLayoutProperty('battle-label', 'text-size', narrow ? ['case', ['==', ['get', 'isCmd'], true], 11.5, 10.5] : ['case', ['==', ['get', 'isCmd'], true], 13, 11.5]);
    map.setLayoutProperty('battle-label', 'text-max-width', narrow ? 6.5 : 8.5);
    map.setLayoutProperty('battle-label', 'text-padding', narrow ? 8 : 5);
    map.setLayoutProperty('battle-label', 'text-radial-offset', narrow ? 1.15 : ['case', ['==', ['get', 'isCmd'], true], 1.7, ['==', ['get', 'arm'], 'fleet'], 1.9, 1.35]);
    if (map.getLayer('battle-clash')) {
      map.setLayoutProperty('battle-clash', 'text-size', narrow ? 9.5 : 11);
      map.setLayoutProperty('battle-clash', 'icon-size', narrow ? 0.56 : 0.68);
    }
  }

  function render(force = false, nowMs = performance.now()) {
    if (!board) {
      if (lastHiddenKey) { opts.hideLabels?.([]); lastHiddenKey = ''; }
      lastArrowKey = lastMarkKey = lastFxKey = lastModelsKey = '';
      lastUnitsEmpty = lastModelsEmpty = true;
      for (const id of ['battle-units', 'battle-labels', 'battle-arrows', 'battle-marks', 'battle-models', 'battle-fx']) {
        (map.getSource(id) as maplibregl.GeoJSONSource | undefined)?.setData(EMPTY as any);
      }
      frame = null;
      return;
    }
    // 재생 중 GeoJSON 직렬화·워커 타일링 과부하를 막는다(최대 ~30Hz 갱신, 페이즈 경계는 force로 즉시 반영).
    if (!force && isPlaying && nowMs - lastDataMs < DATA_MIN_MS) return;
    lastDataMs = nowMs;
    ensure();
    const narrow = isNarrow();
    applyResponsiveTypography(narrow);

    const effT = isPlaying ? Math.floor(t) + easeInOutCubic(t - Math.floor(t)) : t;
    frame = interpolate(board, effT);
    const zoom = map.getZoom();
    const zoomBucket = Math.round(zoom * 2);
    const palette = { '카이사르파': opts.palette['로마'] ?? '#A4243B', '폼페이우스파': '#2F5D8A', '안토니우스파': '#2F5D8A', '삼두파': opts.palette['로마'] ?? '#A4243B', '공화파': '#2F5D8A', '파르티아': '#7A5C2E', ...opts.palette };
    const g = battleGeoJSON(frame, palette, board.id, zoom);

    // 1) 정적/저변동 소스: 화살표·교전 표식·궤적/펄스는 페이즈 경계(및 줌) 바뀔 때만 setData
    const arrowKey = `${board.id}:${frame.at}:${zoomBucket}`;
    if (force || arrowKey !== lastArrowKey) {
      lastArrowKey = arrowKey;
      (map.getSource('battle-arrows') as maplibregl.GeoJSONSource).setData(g.arrows as any);
    }
    const markKey = `${board.id}:${frame.at}`;
    if (force || markKey !== lastMarkKey) {
      lastMarkKey = markKey;
      (map.getSource('battle-marks') as maplibregl.GeoJSONSource).setData(g.marks as any);
    }
    const fxKey = `${board.id}:${frame.i}:${frame.at}`;
    if (force || fxKey !== lastFxKey) {
      lastFxKey = fxKey;
      (map.getSource('battle-fx') as maplibregl.GeoJSONSource).setData(buildFx(board, frame, palette) as any);
    }

    // 2) 숨길 지도 라벨 캐시
    const labelSetKey = `${board.id}:${frame.units.map(u => u.id).join(',')}`;
    if (force || labelSetKey !== lastHiddenKey) {
      lastHiddenKey = labelSetKey;
      opts.hideLabels?.([...new Set(frame.units.map(u => u.label))]);
    }

    // 3) battle-units (폴리곤 + 병사 점, 라벨·깃발 제외해 콜리전 비용 제거!) & battle-labels 분리
    const unitById = new Map(frame.units.map(u => [u.id, u]));
    const geoFeatures: Feat[] = [];
    const labelFeatures: Feat[] = [];
    for (const f of g.units.features) {
      const k = f.properties.kind;
      if (k === 'flag') continue;
      const uid = String(f.properties.id ?? '');
      const u = unitById.get(uid);
      if (k === 'label') {
        if (!u || u.status === 'destroyed') continue;
        const cKey = `${narrow ? 1 : 0}:${u.id}:${u.label}:${u.strength ?? ''}`;
        let displayLabel = labelCache.get(cKey);
        if (!displayLabel) { displayLabel = formatLabel(u, narrow); labelCache.set(cKey, displayLabel); }
        labelFeatures.push({
          ...f,
          properties: {
            ...f.properties,
            displayLabel,
            isCmd: u.arm === 'command',
            sortKey: u.status === 'routed' ? 8 : ARM_PRIORITY[u.arm] ?? 6,
          },
        });
        continue;
      }
      if (k === 'dots' && u && f.geometry.type === 'MultiPoint') {
        const s = u.shape;
        const coords = f.geometry.coordinates as LonLat[];
        const dk = s
          ? `${uid}:${u.status ?? 'a'}:${coords.length}:${s.front[0][0].toFixed(5)},${s.front[0][1].toFixed(5)}:${s.back[s.back.length - 1][0].toFixed(5)},${s.back[s.back.length - 1][1].toFixed(5)}`
          : `${uid}:${u.status ?? 'a'}:${coords.length}:${u.at[0].toFixed(5)},${u.at[1].toFixed(5)}`;
        let outCoords = dotsCache.get(dk);
        if (!outCoords) {
          outCoords = u.status === 'routed' ? scatterDots(coords, uid) : coords;
          if (dotsCache.size > 400) dotsCache.clear();
          dotsCache.set(dk, outCoords);
        }
        geoFeatures.push({ ...f, geometry: { ...f.geometry, coordinates: outCoords } });
        continue;
      }
      // 해전/코끼리/지휘관은 battle-body·front 필터에서 버려지므로 setData 페이로드에서 미리 제외한다!
      if (u && SPECIAL_ARMS.includes(u.arm)) continue;
      geoFeatures.push(f);
    }

    if (force || geoFeatures.length > 0 || !lastUnitsEmpty) {
      lastUnitsEmpty = geoFeatures.length === 0;
      (map.getSource('battle-units') as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features: geoFeatures } as any);
    }

    // 라벨 콜리전은 재생 중 220ms 간격으로만 갱신해 CPU 스파이크를 막는다!
    if (force || !isPlaying || nowMs - lastLabelMs >= LABEL_MIN_MS) {
      lastLabelMs = nowMs;
      (map.getSource('battle-labels') as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features: labelFeatures } as any);
    }

    // 4) 모델 소스 (좌표·상태·줌이 안 바뀌었거나 비어 있던 상태가 이어지면 setData 생략!)
    const modelsKey = `${board.id}:${zoomBucket}:${frame.at}:${frame.units.map(u => `${u.id}:${u.at[0].toFixed(4)},${u.at[1].toFixed(4)}:${(u.facing ?? 0).toFixed(0)}:${u.status ?? 'a'}:${Math.round(u.opacity * 10)}`).join('|')}`;
    if (force || modelsKey !== lastModelsKey) {
      lastModelsKey = modelsKey;
      const models = buildModels(board, frame, effT, palette, zoom);
      if (force || models.features.length > 0 || !lastModelsEmpty) {
        lastModelsEmpty = models.features.length === 0;
        (map.getSource('battle-models') as maplibregl.GeoJSONSource).setData(models as any);
      }
    }

    // 5) 교전 충격파 링: 저빈도(5Hz) 단계별 맥동으로 setPaintProperty 비용 최소화
    if (map.getLayer('battle-clash-pulse') && frame.clashes.length) {
      if (force || !isPlaying) {
        if (lastPulseIdx !== -1 || force) {
          lastPulseIdx = -1;
          map.setPaintProperty('battle-clash-pulse', 'circle-radius', 25);
          map.setPaintProperty('battle-clash-pulse', 'circle-stroke-opacity', 0.52);
        }
      } else if (nowMs - lastPulseMs >= PULSE_MIN_MS) {
        lastPulseMs = nowMs;
        const idx = Math.floor((nowMs % 1600) / 200);
        if (idx !== lastPulseIdx) {
          lastPulseIdx = idx;
          const p = idx / 8;
          map.setPaintProperty('battle-clash-pulse', 'circle-radius', 18 + p * 24);
          map.setPaintProperty('battle-clash-pulse', 'circle-stroke-opacity', +(0.68 * (1 - p * 0.7)).toFixed(2));
        }
      }
    }

    frameFns.forEach(fn => fn(t, frame!));
  }

  function step(now: number) {
    if (!isPlaying || !board) return;
    if (now < holdUntil) {
      last = now;
      raf = requestAnimationFrame(step);
      return;
    }
    const end = board.phases.length - 1, before = Math.floor(t);
    t = Math.min(end, t + (now - last) / PHASE_MS); last = now;
    const after = Math.floor(t);
    let crossed = false;
    if (after > before) {
      crossed = true;
      t = after;
      const p = board.phases[after];
      phaseFns.forEach(fn => fn(after, p));
      if (p.quote) { holdUntil = now + QUOTE_MS; quoteFns.forEach(fn => fn(p.quote!)); setTimeout(() => quoteFns.forEach(fn => fn(null)), QUOTE_MS); }
    }
    render(crossed, now);
    if (t >= end) { isPlaying = false; render(true, now); frameFns.forEach(fn => fn(t, frame!)); return; }
    raf = requestAnimationFrame(step);
  }

  const ctl = {
    setBoard(b: BoardData | null, phase = 0) { ctl.pause(); board = b; t = b ? Math.min(Math.max(phase, 0), b.phases.length - 1) : 0; dotsCache.clear(); labelCache.clear(); lastArrowKey = lastMarkKey = lastFxKey = lastHiddenKey = lastModelsKey = ''; render(true); },
    seek(x: number) { if (!board) return; ctl.pause(); t = Math.min(Math.max(x, 0), board.phases.length - 1); render(true); },
    play() { if (!board || isPlaying) return; if (t >= board.phases.length - 1) t = 0; isPlaying = true; last = performance.now(); lastLabelMs = 0; holdUntil = t === 0 ? last + OPEN_MS : 0; raf = requestAnimationFrame(step); frameFns.forEach(fn => frame && fn(t, frame)); },
    pause() { const was = isPlaying; isPlaying = false; cancelAnimationFrame(raf); if (was && frame) { render(true); frameFns.forEach(fn => fn(t, frame!)); } },
    playing: () => isPlaying, t: () => t, frame: () => frame, board: () => board,
    /** 지금 덮여 있지 않은 화면에 말판 전체가 들어오는 카메라. */
    camera(bearing = board?.bearing ?? 0) {
      if (!board) return null;
      const c = map.getContainer().getBoundingClientRect();
      const boxes = [...document.querySelectorAll<HTMLElement>(COVERS)].filter(el => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden')
        .map(el => { const r = el.getBoundingClientRect(); return { left: r.left - c.left, top: r.top - c.top, right: r.right - c.left, bottom: r.bottom - c.top }; });
      return map.cameraForBounds(boardBounds(board), { padding: coverPadding(c.width, c.height, boxes, Math.min(72, c.width * 0.15)), bearing, maxZoom: 14.5 }) ?? null;
    },
    unitAt: (id: string): LonLat | null => frame?.units.find(u => u.id === id)?.at ?? null,
    onFrame(fn: (t: number, f: Frame) => void) { frameFns.add(fn); return () => frameFns.delete(fn); },
    onPhase(fn: (i: number, p: BoardPhase) => void) { phaseFns.add(fn); return () => phaseFns.delete(fn); },
    onQuote(fn: (q: BoardQuote | null) => void) { quoteFns.add(fn); return () => quoteFns.delete(fn); },
    /** setStyle이 소스를 지운 뒤: 같은 말판을 다시 얹는다. */
    refresh() { if (board) { const b = board, tt = t; board = null; render(true); board = b; t = tt; render(true); } },
    destroy() { ctl.pause(); board = null; render(true); },
  };
  return ctl;
}
export type BattleCtl = ReturnType<typeof createBattle>;
