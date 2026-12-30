import { describe, it, expect } from 'vitest';
import { honorZoom } from '../src/map/style';
import { coverPadding, boardBounds } from '../src/map/battle';

describe('카메라', () => {
  const bbox = [-25, 12, 75, 62];
  it('넓은 창에서는 중심을 지킬 만큼만 올리고, 여유 있으면 그대로', () => {
    expect(honorZoom([12.5, 42.5], 3.3, bbox, 1440)).toBeCloseTo(3.75, 1);
    expect(honorZoom([12.5, 42.5], 6, bbox, 1440)).toBe(6);
    expect(honorZoom([-24.9, 42], 3, bbox, 1440)).toBe(4);
  });
  it('돌린 휴대폰 화면은 모서리가 범위 안에 남게 올린다', () => {
    expect(honorZoom([12.5, 42.5], 3.14, bbox, 390, 844, -12)).toBeGreaterThan(3.2);
  });
  it('덮개는 싼 변으로 비키고 남는 창은 30% 아래로 안 줄인다', () => {
    const p = coverPadding(1440, 900, [{ left: 24, top: 100, right: 324, bottom: 760 }, { left: 0, top: 790, right: 1440, bottom: 900 }], 40);
    expect(p).toEqual({ left: 364, right: 40, top: 40, bottom: 150 });
    const n = coverPadding(390, 844, [{ left: 0, top: 200, right: 390, bottom: 844 }], 60);
    expect(n.top + n.bottom).toBeLessThanOrEqual(844 * 0.7 + 1e-6);
  });
  it('범위는 모든 페이즈의 싸우는 부대를 감싼다', () => {
    const u = (x: number) => ({ id: 'a', at: [x, 0], actor: 'r', arm: 'infantry', label: 'a' });
    expect(boardBounds({ phases: [{ units: [u(1)] }, { units: [u(3), { ...u(9), status: 'routed' }] }] } as any)).toEqual([[1, 0], [3, 0]]);
  });
});
