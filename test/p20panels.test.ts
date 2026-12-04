import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tetrarchyAt, layoutLane, personColorMap, personKey, colorOfPerson, type TetData, type ReignData } from '../src/p20panels';

const dir = join(dirname(fileURLToPath(import.meta.url)), '../data/overlays');
const tet = JSON.parse(readFileSync(join(dir, 'p1820-tetrarchy.json'), 'utf8')) as TetData;
const reign = JSON.parse(readFileSync(join(dir, 'p1820-reigns.json'), 'utf8')) as ReignData;
const names = (y: number) => tetrarchyAt(tet, y)!.seats.map(s => `${s.side}-${s.rank}:${s.name}`);

describe('사두정치 도식 모델', () => {
  it('범위 밖은 null, 안은 세대가 바뀐다', () => {
    expect(tetrarchyAt(tet, 292)).toBeNull(); expect(tetrarchyAt(tet, 307)).toBeNull();
    expect(tetrarchyAt(tet, 300)!.kind).toBe('g1'); expect(tetrarchyAt(tet, 304)!.kind).toBe('g1');
    expect(tetrarchyAt(tet, 305)!.kind).toBe('g2'); expect(tetrarchyAt(tet, 306)!.kind).toBe('york');
  });
  it('1대와 2대는 같은 네 자리에 사람만 바뀐다', () => {
    const slots = (y: number) => tetrarchyAt(tet, y)!.seats.map(s => `${s.side}-${s.rank}`).sort();
    expect(slots(300)).toEqual(slots(305));
    expect(names(300)).toContain('west-augustus:막시미아누스');
    expect(names(305)).toContain('west-augustus:콘스탄티우스');
  });
  it('2대: 퇴위 둘과 빠진 아들 둘, 요크: 콘스탄티누스가 새 색으로', () => {
    const g2 = tetrarchyAt(tet, 305)!;
    expect(g2.ghosts.filter(g => g.kind === 'retired').map(g => g.name).sort()).toEqual(['디오클레티아누스', '막시미아누스']);
    expect(g2.ghosts.filter(g => g.kind === 'excluded').map(g => g.name).sort()).toEqual(['막센티우스', '콘스탄티누스']);
    expect(g2.newcomer).toBeNull();
    const y = tetrarchyAt(tet, 306)!;
    expect(y.newcomer?.name).toBe('콘스탄티누스');
    expect(y.ghosts.some(g => g.name === '콘스탄티누스')).toBe(false);
    expect(y.ghosts.some(g => g.name === '막센티우스')).toBe(true);
  });
});

describe('재위 띠 배치', () => {
  it('같은 사람의 부제 → 정제는 한 막대로 이어지고 같은 트랙에서 겹치지 않는다', () => {
    for (const l of reign.lanes) {
      const { bars } = layoutLane(reign.rows.filter(r => r.lane === l.id), 25, 24);
      expect(new Set(bars.map(b => b.name + b.from)).size).toBe(bars.length);
      for (const a of bars) for (const b of bars) if (a !== b && a.track === b.track) expect(a.to <= b.from || b.to <= a.from, `${a.name}/${b.name}`).toBe(true);
    }
    const west = layoutLane(reign.rows.filter(r => r.lane === 'west' && r.name === '콘스탄티우스'), 25, 24).bars;
    expect(west).toHaveLength(1); expect(west[0].segs.map(s => s.rank)).toEqual(['caesar', 'augustus']);
  });
  it('연도는 253~324 안', () => {
    for (const r of reign.rows) expect(r.from >= 253 && r.to <= 324 && r.from < r.to, r.name).toBe(true);
  });
});

describe('사람 색', () => {
  it('열 사람 모두 제 색, 서로 다르다', () => {
    const c = personColorMap(tet)!;
    expect(c['디오클레티아누스']).toBe('#7B3F8C'); expect(c['세베루스']).toBe('#3786C3'); expect(c['막시미누스']).toBe('#C75374'); expect(c['콘스탄티누스']).toBe('#0B7643');
    const ten = Object.entries(c).filter(([k]) => k !== '_other').map(([, v]) => v);
    expect(ten).toHaveLength(10); expect(new Set(ten).size).toBe(10);
  });
  it('노드 id·교보재 id가 같은 사람 이름으로 모인다', () => {
    expect(personKey('person:콘스탄티우스1세')).toBe('콘스탄티우스'); expect(personKey('teaching:세베루스2세')).toBe('세베루스');
    expect(personKey('teaching:막시미누스다이아')).toBe('막시미누스'); expect(personKey('person:콘스탄티누스')).toBe('콘스탄티누스');
    expect(colorOfPerson(personColorMap(tet), '카루스')).toBe('#6B6353');
  });
  it('도식의 모든 사람에게 초상 파일 이름이 있다', () => {
    const names = new Set(tet.generations.flatMap(g => [...(g.seats ?? []).map(s => s.name), ...(g.retired ?? []).map(r => r.name), ...(g.excluded ?? []).map(x => x.name)]).concat('콘스탄티누스'));
    for (const n of names) expect(tet.portraits?.[n], n).toBeTruthy();
  });
});
