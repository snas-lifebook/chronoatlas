#!/usr/bin/env python3
"""apply-territory-fixes.py: data/territory-fixes.json 을 layers/territory 버킷에 멱등 적용한다.

  python3 scripts/apply-territory-fixes.py --selftest
  python3 scripts/apply-territory-fixes.py [--dry-run]

op fill_land: 대상 정치체(이름 일치, 유효기간이 years 안) 면에 (육지 ∩ bbox) 를 합친다. 이미 덮인 곳은 그대로다.
속성 fixes[] 에 id를 남기므로 두 번 돌려도 변하지 않는다. 바뀐 피처의 area도 다시 쓴다(구면 근사).
"""
from __future__ import annotations
import json, math, sys, argparse
from pathlib import Path
from shapely.geometry import shape, mapping, box
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
TDIR = ROOT / 'public/datasets/rome/layers/territory'
FIX = ROOT / 'data/territory-fixes.json'

def round_coords(c, n=4):
    return round(c, n) if isinstance(c, float) else [round_coords(x, n) for x in c]

def sph_area_km2(g) -> int:   # 위도 코사인 보정 근사(정본 area 속성과 같은 자리수 비교용)
    lat = (g.bounds[1] + g.bounds[3]) / 2
    return int(g.area * 111.32 * 111.32 * math.cos(math.radians(lat)))

def apply(dry: bool = False) -> int:
    spec = json.load(open(FIX))['fixes']
    land = unary_union([shape(f['geometry']).buffer(0) for f in json.load(open(ROOT / 'public/datasets/rome/layers/land.geojson'))['features']])
    changed = 0
    for fx in spec:
        y0, y1 = fx['years']; patch = land.intersection(box(*fx['bbox']))
        assert not patch.is_empty, fx['id']
        for b in sorted({(y // 100) * 100 for y in range(y0, y1 + 1)}):
            path = TDIR / f'{b}.geojson'; d = json.load(open(path)); touched = 0
            for f in d['features']:
                p = f['properties']
                if p['name'] != fx['polity'] or f['geometry']['type'] not in ('Polygon', 'MultiPolygon'): continue
                if not (p['valid_from'] >= y0 and p['valid_to'] <= y1 + 1): continue
                if fx['id'] in p.get('fixes', []): continue
                g = shape(f['geometry']).buffer(0).union(patch)
                f['geometry'] = {'type': g.geom_type, 'coordinates': round_coords(mapping(g)['coordinates'])}
                p['fixes'] = p.get('fixes', []) + [fx['id']]; p['area'] = sph_area_km2(g); touched += 1
            print(f"{fx['id']} {b}.geojson: {touched} feature(s)")
            if touched and not dry:
                json.dump(d, open(path, 'w'), ensure_ascii=False, separators=(',', ':')); changed += touched
    return changed

def selftest():
    assert round_coords([[1.234567, 2.0]]) == [[1.2346, 2.0]]
    assert sph_area_km2(box(0, 0, 1, 1)) > 12000
    print('selftest ok')

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--dry-run', action='store_true'); ap.add_argument('--selftest', action='store_true'); a = ap.parse_args()
    if a.selftest: selftest(); sys.exit(0)
    print('changed', apply(a.dry_run))
