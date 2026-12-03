import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tetrarchyAt, layoutLane, sideHatchColors, type TetData, type ReignData } from '../src/p20panels';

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

describe('사선 편 색', () => {
  it('서방·동방 자리는 편 색, 콘스탄티누스는 새 색, 나머지는 먹 옅게', () => {
    const c = sideHatchColors(tet)!;
    expect(c['막시미아누스']).toBe('#2A6CB0'); expect(c['세베루스']).toBe('#2A6CB0'); expect(c['콘스탄티우스']).toBe('#2A6CB0');
    expect(c['디오클레티아누스']).toBe('#B5541C'); expect(c['막시미누스']).toBe('#B5541C'); expect(c['갈레리우스']).toBe('#B5541C');
    expect(c['콘스탄티누스']).toBe('#1F8A70'); expect(c['막센티우스']).toBe('#6B6353'); expect(c['리키니우스']).toBe('#6B6353');
  });
});
