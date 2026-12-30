import { describe, it, expect } from 'vitest';
import { captionAt } from '../src/app/caption';

const events = [{ year: -60, label: '삼두' }, { year: -53, label: '크라수스 전사' }, { year: -44, label: '암살' }];

describe('captionAt', () => {
  it('먼 사건도, 아직 안 일어난 사건도 붙이지 않는다', () => {
    for (const y of [-216, -212, -61, -48]) expect(captionAt(events, y), String(y)).toBeUndefined();
  });
  it('그 해와 직후 3년만', () => {
    expect(captionAt(events, -60)).toBe('삼두');
    expect(captionAt(events, -50)).toBe('크라수스 전사');
    expect(captionAt(events, -49)).toBeUndefined();
    expect(captionAt(events, -44)).toBe('암살');
  });
});
