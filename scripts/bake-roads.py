#!/usr/bin/env python3
"""bake-roads.py: Itiner-e(CC BY 4.0, de Soto et al., Zenodo 17122148) -> public/datasets/rome/layers/roads.geojson

  python3 scripts/bake-roads.py --selftest
  python3 scripts/bake-roads.py

원본은 EPSG:3395(월드 메르카토르)라 경위도로 되돌린다(WGS84 타원체 역변환). bbox [-25,12,75,62]로 자르고 단순화한다.
Hypothetical 구간은 뺀다(777개, 근거가 가장 약하다). 시기 속성(Lower_Date 등)은 99.7%가 9999(미상)라 시기 필터를 쓰지 않는다.
속성: t=1 주요 도로 / 2 보조 도로, c=0 확실 / 1 추정. 이름·서지는 크기 때문에 버린다(원본에서 다시 찾는다).
"""
from __future__ import annotations
import json, math, sys
from pathlib import Path
import numpy as np
from shapely.geometry import shape, mapping, box, LineString, MultiLineString
from shapely.ops import transform

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'data/external/itinere/itinere_roads.geojson'
OUT = ROOT / 'public/datasets/rome/layers/roads.geojson'
BBOX = (-25, 12, 75, 62)
A, E = 6378137.0, 0.0818191908426   # WGS84

def inv_mercator(x, y, z=None):
    x = np.asarray(x, float); y = np.asarray(y, float)
    lon = np.degrees(x / A); t = np.exp(-y / A); phi = np.pi / 2 - 2 * np.arctan(t)
    for _ in range(6):
        s = E * np.sin(phi); phi = np.pi / 2 - 2 * np.arctan(t * ((1 - s) / (1 + s)) ** (E / 2))
    return lon, np.degrees(phi)

def main():
    d = json.load(open(SRC)); clip = box(*BBOX); out = []
    tol = {1: 0.015, 2: 0.03}     # 도(≈1.7km / 3.3km). 주요 도로는 덜 깎는다
    for f in d['features']:
        p = f['properties']
        if p.get('Segment_s') == 'Hypothetical' or not f['geometry']: continue
        t = 1 if p['Route_Type'] == 2 else 2; c = 0 if p['Segment_s'] == 'Certain' else 1
        g = transform(inv_mercator, shape(f['geometry'])).intersection(clip)
        if g.is_empty: continue
        g = g.simplify(tol[t], preserve_topology=False)
        if g.is_empty: continue
        geoms = [g] if g.geom_type == 'LineString' else [x for x in getattr(g, 'geoms', []) if x.geom_type == 'LineString']
        if not geoms: continue
        m = MultiLineString(geoms) if len(geoms) > 1 else geoms[0]
        co = json.loads(json.dumps(mapping(m)), parse_float=lambda s: round(float(s), 3))
        out.append({'type': 'Feature', 'properties': {'t': t, 'c': c}, 'geometry': co})
    OUT.write_text(json.dumps({'type': 'FeatureCollection', 'features': out}, separators=(',', ':')))
    print('features', len(out), 'KB', OUT.stat().st_size // 1024)

def selftest():
    lon, lat = inv_mercator(0.0, 0.0); assert abs(lon) < 1e-9 and abs(lat) < 1e-9
    # 로마 12.4964E 41.9028N 의 EPSG:3395 좌표(타원체)로 왕복
    phi = math.radians(41.9028); s = E * math.sin(phi)
    y = A * math.log(math.tan(math.pi / 4 + phi / 2) * ((1 - s) / (1 + s)) ** (E / 2)); x = A * math.radians(12.4964)
    lo, la = inv_mercator(x, y); assert abs(lo - 12.4964) < 1e-6 and abs(la - 41.9028) < 1e-6, (lo, la)
    print('selftest ok')

if __name__ == '__main__':
    selftest() if '--selftest' in sys.argv else main()
