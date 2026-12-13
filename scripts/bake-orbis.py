#!/usr/bin/env python3
"""bake-orbis.py: ORBIS v2(Stanford, CC BY 3.0, Scheidel) 노드·엣지 -> public/datasets/rome/layers/routes.geojson

  python3 scripts/bake-orbis.py --selftest | (인자 없음: 굽기)

도로(road)·나루(ferry)는 뺀다. 도로는 Itiner-e(roads.geojson)가 더 정밀하니 뺀다. 바닷길(overseas·coastal)과 강길(river)만 직선 엣지로 굽는다.
주의: 노드 CSV의 x는 **위도**, y는 **경도**다(열 이름이 뒤바뀌어 있다. 「Ad fl. Tigrim」 x=37.3 y=42.2). ORBIS는 서기 200년경 한 장면이라 시기 속성은 없다.
속성: k=s(바다 외해)/c(연안)/r(강), km, d(일, 편도 기준 ORBIS 값).
"""
import csv, json, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
D = ROOT / 'data/external/orbis'; OUT = ROOT / 'public/datasets/rome/layers/routes.geojson'
KIND = {'overseas': 's', 'slowover': 's', 'coastal': 'c', 'slowcoast': 'c', 'downstream': 'r', 'upstream': 'r', 'fastdown': 'r', 'fastup': 'r'}; BBOX = (-25, 12, 75, 62)

def nodes(rows):
    return {r['id']: (float(r['y']), float(r['x'])) for r in rows if r['x'] and r['y']}   # (lon, lat), 좌표 빈 노드는 뺀다

def main():
    nd = nodes(csv.DictReader(open(D / 'orbis_nodes_0514.csv'))); feats = []; seen = set()
    for r in csv.DictReader(open(D / 'orbis_edges_0514.csv')):
        k = KIND.get(r['type'])
        if not k or r['source'] not in nd or r['target'] not in nd: continue
        pair = (k, *sorted((r['source'], r['target'])))
        if pair in seen: continue   # 상행·하행, 왕복 엣지는 한 줄로
        seen.add(pair)
        a, b = nd[r['source']], nd[r['target']]
        if not all(BBOX[0] <= p[0] <= BBOX[2] and BBOX[1] <= p[1] <= BBOX[3] for p in (a, b)): continue
        feats.append({'type': 'Feature', 'properties': {'k': k, 'km': round(float(r['km'])), 'd': round(float(r['days']), 1)},
                      'geometry': {'type': 'LineString', 'coordinates': [list(a), list(b)]}})
    OUT.write_text(json.dumps({'type': 'FeatureCollection', 'features': feats}, separators=(',', ':')))
    print('edges', len(feats), 'KB', OUT.stat().st_size // 1024)

def selftest():
    n = nodes([{'id': '1', 'x': '37.325', 'y': '42.196'}]); assert n['1'] == (42.196, 37.325)
    print('selftest ok')

if __name__ == '__main__':
    selftest() if '--selftest' in sys.argv else main()
