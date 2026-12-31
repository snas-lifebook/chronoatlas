// docs/OBJECTS.md의 약속을 지킨다: 모든 나라에 한글 이름, 이어 둔 정본 객체는 실제로 있고, 나라는 해를 옮겨도 같은 선택이다.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import ko from '../data/overlays/polity-ko.json';
import map from '../data/overlays/polity-entity.json';
import { territoryAt, territorySel, PLACE_KO } from '../src/object';

const D = 'public/datasets/rome/';
const read = (p: string) => JSON.parse(readFileSync(D + p, 'utf8'));
const polities = readdirSync(D + 'layers/territory').filter(f => f.endsWith('.geojson')).flatMap(f => read('layers/territory/' + f).features.map((x: any) => x.properties));
const shown = (n: string) => (ko as Record<string, string>)[n] ?? n;

describe('객체 일관성', () => {
  it('화면에 뜨는 나라 이름은 모두 한글이다', () => {
    expect([...new Set(polities.map(p => shown(p.name)))].filter(n => !/[가-힣]/.test(n))).toEqual([]);
  });
  it('다른 나라가 같은 한글 이름으로 합쳐지지 않는다', () => {
    const by = new Map<string, Set<string>>();
    for (const p of polities) (by.get(shown(p.name)) ?? by.set(shown(p.name), new Set()).get(shown(p.name))!).add(p.name_en || p.name);
    // 카스티야 왕국(Kingdom·Crown of Castile)은 같은 나라라 합친다
    expect([...by].filter(([n, s]) => s.size > 1 && n !== '카스티야 왕국').map(([n, s]) => `${n}: ${[...s]}`)).toEqual([]);
  });
  it('장소 종류마다 한글 분류가 있다', () => {
    const kinds = read('layers/settlements.geojson').features.map((f: any) => f.properties.kind).filter(Boolean);
    expect([...new Set(kinds)].filter(k => !PLACE_KO[k as string])).toEqual([]);
  });
  it('나라 → 정본 객체 연결은 양쪽 다 실재한다', () => {
    const ids = new Set(read('graph.json').nodes.map((n: any) => n.id)), names = new Set(polities.map(p => shown(p.name)));
    for (const [name, id] of Object.entries(map)) { expect(names, name).toContain(name); expect(ids, id).toContain(id); }
  });
  it('해를 옮겨도, 옛 주소로도 같은 나라가 열린다', () => {
    const f = [{ properties: { name: '한', name_en: 'Han', valid_from: 100, valid_to: 110 } }];
    expect(territorySel(f[0].properties)).toBe('territory:한');
    expect(territoryAt(f, 'territory:한', 105)?.live).toBe(true);
    expect(territoryAt(f, 'territory:Han:100:label', 300)?.live).toBe(false);
    expect(territoryAt(f, 'territory:없음', 105)).toBeNull();
  });
});
