// 포인트 20 도식(사두정치 패널·재위 띠)의 순수 모델. 데이터는 `data/overlays/p1820-tetrarchy.json`·`p1820-reigns.json`(교보재, CONSTITUTION 3: 이 파일에 없는 관계는 만들지 않는다).
// 뷰(`app/Tetrarchy.tsx`·`app/ReignStrip.tsx`)는 이 모델만 그린다. 로직은 여기에 둔다(AGENTS: 뷰 코드에는 로직을 두지 않는다).

export type Side = 'west' | 'east';
export type Rank = 'augustus' | 'caesar';
export interface TetSeat { side: Side; rank: Rank; name: string; latin?: string; capital?: string; node?: string | null }
export interface TetGen { id: string; label: string; from: number; to: number; seats?: TetSeat[]; retired?: { name: string; note?: string }[]; excluded?: { name: string; father: string; why?: string }[]; event?: string }
export interface TetData { colors: Record<string, string>; personColors?: Record<string, string>; portraits?: Record<string, string>; generations: TetGen[] }

/** 패널이 보이는 연도 범위(양끝 포함). 293 사분통치 ~ 306 요크 */
export const TET_FROM = 293, TET_TO = 306;

export interface TetView {
  gen: TetGen; kind: 'g1' | 'g2' | 'york';
  seats: (TetSeat & { state: 'active' | 'dead' })[];   // 같은 네 자리, 사람만 바뀐다
  ghosts: { name: string; kind: 'retired' | 'excluded'; side: Side; slot: 'left' | 'right'; row: 'aug' | 'cae'; note?: string; father?: string }[];
  newcomer: { name: string; latin?: string; node: string } | null;
}

export function tetrarchyAt(data: TetData | undefined, year: number): TetView | null {
  if (!data || year < TET_FROM || year > TET_TO) return null;
  const pick = (id: string) => data.generations.find(g => g.id === id);
  const g1 = pick('g1'), g2 = pick('g2'), york = pick('york');
  if (!g1 || !g2) return null;
  if (year < g2.from) return { gen: g1, kind: 'g1', seats: (g1.seats ?? []).map(s => ({ ...s, state: 'active' as const })), ghosts: [], newcomer: null };
  const isYork = year >= (york?.from ?? 306);
  const seats = (g2.seats ?? []).map(s => ({
    ...s, state: isYork && s.side === 'west' && s.rank === 'augustus' ? ('dead' as const) : ('active' as const),
  }));
  const ghosts: TetView['ghosts'] = [];
  // 물러난 정제는 제 편의 부제 줄 오른쪽에 회색으로 선다(자리표에 없던 이름을 만들지 않는다: 편은 1대 자리에서 찾는다)
  for (const r of g2.retired ?? []) {
    const seat = (g1.seats ?? []).find(s => s.name === r.name);
    ghosts.push({ name: r.name, kind: 'retired', side: seat?.side ?? 'west', slot: 'right', row: 'cae', note: r.note });
  }
  // 빠진 아들은 아버지의 자리 옆에 점선 ✕. 아버지가 정제 자리에 있었던 편(1·2대)에 둔다
  for (const x of g2.excluded ?? []) {
    if (isYork && x.name === '콘스탄티누스') continue;   // 306 요크에서 새 색으로 올라선다
    const father = [...(g1.seats ?? []), ...(g2.seats ?? [])].find(s => s.name === x.father);
    ghosts.push({ name: x.name, kind: 'excluded', side: father?.side ?? 'west', slot: x.father === '콘스탄티우스' ? 'left' : 'right', row: 'aug', note: x.why, father: x.father });
  }
  const newcomer = isYork ? { name: '콘스탄티누스', latin: 'CONSTANTINVS', node: 'person:콘스탄티누스' } : null;
  return { gen: isYork && york ? { ...g2, ...york, seats: g2.seats } : g2, kind: isYork ? 'york' : 'g2', seats, ghosts, newcomer };
}

export const OTHER_COLOR = '#6B6353';
/** 사람 색(2026-12-04 River 「각자 색」). 이름 → 색. 사선·말·도식·재위 띠가 모두 이 한 표를 읽는다. 표에 없는 사람은 `_other`. */
export function personColorMap(data: TetData | undefined): Record<string, string> | null {
  return data?.personColors ? { _other: OTHER_COLOR, ...data.personColors } : null;
}
export const colorOfPerson = (m: Record<string, string> | undefined | null, name: string) => m?.[name] ?? m?._other ?? OTHER_COLOR;
/** 노드 id·이름 → 표의 이름. `person:콘스탄티우스1세` → 콘스탄티우스, `teaching:세베루스2세` → 세베루스 */
export const personKey = (idOrName: string) => idOrName.replace(/^[a-z]+:/, '').replace(/\s*\d*세$/, '').replace(/\s*다이아$/, '');

// ── 재위 띠 ────────────────────────────────────────────────────────────────
export interface ReignRow { name: string; latin?: string; lane: string; rank: 'augustus' | 'caesar' | 'new' | 'excluded'; from: number; to: number; node?: string | null; end?: string; note?: string }
export interface ReignData { lanes: { id: string; label: string; from: number; to: number }[]; rows: ReignRow[]; marks: { year: number; label: string }[] }
export const REIGN_AXIS: [number, number] = [253, 324];

export interface Bar { name: string; segs: { rank: ReignRow['rank']; from: number; to: number }[]; from: number; to: number; node: string | null; track: number }

/** 한 줄(lane)의 막대를 트랙(가로줄)에 배치한다. 같은 사람의 연속 행(부제 → 정제)은 한 막대로 잇고,
 *  막대와 이름표가 겹치지 않게 앞에서부터 채운다. 이름표 폭은 `pxPerYear`·`charPx`로 어림한다. */
export function layoutLane(rows: ReignRow[], pxPerYear: number, charPx: number): { bars: Bar[]; tracks: number } {
  const byName = new Map<string, ReignRow[]>();
  for (const r of [...rows].sort((a, b) => a.from - b.from || a.to - b.to)) {
    const k = `${r.name}|${r.rank === 'excluded' ? 'x' : ''}`;
    byName.set(k, [...(byName.get(k) ?? []), r]);
  }
  const bars: Bar[] = [...byName.values()].map(rs => ({
    name: rs[0].name, node: rs.find(r => r.node)?.node ?? null, from: rs[0].from, to: Math.max(...rs.map(r => r.to)),
    segs: rs.map(r => ({ rank: r.rank, from: r.from, to: r.to })), track: 0,
  })).sort((a, b) => a.from - b.from);
  const ends: number[] = [];   // 트랙별로 막대 또는 이름표가 닿은 가장 먼 연도
  for (const b of bars) {
    const reach = Math.max(b.to, b.from + (b.name.length * charPx) / pxPerYear);
    let t = ends.findIndex(e => e <= b.from);
    if (t < 0) { t = ends.length; ends.push(0); }
    b.track = t; ends[t] = reach;
  }
  return { bars, tracks: Math.max(1, ends.length) };
}

/** 지금 연도에 걸린 마크(가장 가까운 지난 마크). 없으면 null */
export const markAt = (marks: ReignData['marks'], year: number) =>
  [...marks].filter(m => m.year <= year).sort((a, b) => b.year - a.year)[0] ?? null;

/** 재위 띠를 보일 장면: p1820 묶음 */
export const isReignScene = (scene: string | null) => !!scene && scene.startsWith('p1820-');
