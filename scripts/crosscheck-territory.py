#!/usr/bin/env python3
"""crosscheck-territory.py: 영토 교차검증 (계획 단계 1, River 2026-12-13).

  python3 scripts/crosscheck-territory.py --selftest
  python3 scripts/crosscheck-territory.py anchors            # 앵커 도시 점 검사 -> docs/qa, data/qa
  python3 scripts/crosscheck-territory.py anchors --years 527,565

앵커 검사: data/crosscheck-anchors.json 의 (연도, 도시, 기대 영토)를 layers/territory 버킷의 그 해 유효 면에 물어 본다.
  ok = 기대 영토 안, near = 기대 영토의 경계 tol_km 안(해안 일반화), FAIL = 그 밖. 자동 수정은 하지 않는다(처리는 사람이 qa 표에 적는다).
외부 대조(IoU)는 data/external/crosscheck/ 원본이 있어야 돈다(헌법 8: 번들 금지, 기하는 커밋하지 않는다).
"""
from __future__ import annotations
import json, math, sys, argparse
from pathlib import Path
from shapely.geometry import shape, Point
from shapely.ops import nearest_points, unary_union

ROOT = Path(__file__).resolve().parent.parent
TDIR = ROOT / 'public/datasets/rome/layers/territory'
ANCH = ROOT / 'data/crosscheck-anchors.json'
_cache: dict[int, list] = {}

def bucket(y: int) -> int: return (y // 100) * 100          # 음수도 내림(-50 -> -100)

def feats_at(y: int) -> list:
    b = bucket(y)
    if b not in _cache:
        d = json.load(open(TDIR / f'{b}.geojson'))['features']
        _cache[b] = [(f['properties'], shape(f['geometry'])) for f in d]
    return [(p, g) for p, g in _cache[b] if p['valid_from'] <= y < p['valid_to']]

def km(a, b) -> float:   # 위경도 두 점 사이 하버사인
    la1, lo1, la2, lo2 = map(math.radians, (a[1], a[0], b[1], b[0]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(h))

def check_point(y: int, lonlat, expect: list[str], tol_km: float):
    pt = Point(lonlat); inside, near = [], []
    for p, g in feats_at(y):
        if g.contains(pt): inside.append(p['name'])
        elif any(e in p['name'] for e in expect):
            q = nearest_points(g, pt)[0]; d = km((q.x, q.y), lonlat)
            if d <= tol_km: near.append((p['name'], round(d, 1)))
    if any(e in n for n in inside for e in expect): return 'ok', inside, None
    if near: return 'near', inside, near[0]
    return 'FAIL', inside, None

def run_anchors(years: list[int] | None):
    a = json.load(open(ANCH)); tol = a['tol_km']; rows = []
    for ys, exp in a['years'].items():
        y = int(ys)
        if years and y not in years: continue
        for city, ex in exp.items():
            st, ins, nr = check_point(y, a['cities'][city], ex, tol)
            rows.append({'year': y, 'city': city, 'expect': ex, 'status': st, 'inside': sorted(set(ins)), 'near': nr})
    return rows

def write_reports(rows):
    out_j = ROOT / 'data/qa/territory-anchors.json'; out_m = ROOT / 'docs/qa/territory-anchors.md'
    out_j.parent.mkdir(parents=True, exist_ok=True); out_m.parent.mkdir(parents=True, exist_ok=True)
    json.dump(rows, open(out_j, 'w'), ensure_ascii=False, indent=1)
    n = {s: sum(r['status'] == s for r in rows) for s in ('ok', 'near', 'FAIL')}
    L = ['# 영토 앵커 도시 점 검사', '', f"ok {n['ok']} · near {n['near']} · FAIL {n['FAIL']} (총 {len(rows)})", '',
         '근거는 통설 역사 지식(basis=common)이다. FAIL은 데이터가 틀렸다는 뜻이 아니라 「확인할 곳」이다. 처리는 아래 표 「처리」 칸에 적는다.', '',
         '| 연도 | 도시 | 기대 | 결과 | 실제로 덮은 영토 | 처리 |', '|---|---|---|---|---|---|']
    for r in rows:
        if r['status'] == 'ok': continue
        note = f"기대 영토 경계 {r['near'][1]}km 안" if r['near'] else ''
        L.append(f"| {r['year']} | {r['city']} | {'/'.join(r['expect'])} | {r['status']} | {', '.join(r['inside']) or '없음'} | {note} |")
    open(out_m, 'w').write('\n'.join(L) + '\n')
    return n

HB = ROOT / 'data/external/crosscheck/historical-basemaps'
NAMES = ROOT / 'data/crosscheck-names.json'

def _flat(g):   # 위도 보정 평면화(면적 비교용). 정밀 투영이 아니라 상대 비교용
    from shapely.affinity import scale
    return scale(g, xfact=math.cos(math.radians(42)), yfact=1, origin=(0, 0))

def run_iou(snaps: list[int]):
    nm = json.load(open(NAMES))['historical-basemaps']; rows = []
    for sy in snaps:
        f = HB / f'world_{sy}.geojson'
        if not f.exists(): print('없음(받기 전):', f.name); continue
        ref = json.load(open(f))['features']
        for ours, refnames in nm.items():
            a = [g for p, g in feats_at(sy) if ours in p['name'] and g.geom_type != 'Point']
            b = [shape(x['geometry']).buffer(0) for x in ref if x['geometry'] and any(n.lower() in (x['properties'].get('NAME') or '').lower() for n in refnames)]
            if not a and not b: continue
            ua = _flat(unary_union(a)).buffer(0) if a else None; ub = _flat(unary_union(b)).buffer(0) if b else None
            ar = ua.area if ua else 0; br = ub.area if ub else 0
            inter = ua.intersection(ub).area if ua and ub else 0; uni = ar + br - inter
            rows.append({'snap': sy, 'polity': ours, 'ours_area': round(ar, 1), 'ref_area': round(br, 1), 'iou': round(inter / uni, 2) if uni else 0,
                         'only_ours': ar > 0 and br == 0, 'only_ref': br > 0 and ar == 0})
    return rows

def write_iou(rows):
    (ROOT / 'data/qa').mkdir(parents=True, exist_ok=True); (ROOT / 'docs/qa').mkdir(parents=True, exist_ok=True)
    json.dump(rows, open(ROOT / 'data/qa/territory-iou.json', 'w'), ensure_ascii=False, indent=1)
    L = ['# 영토 면 겹침 대조 (Cliopatria 대 historical-basemaps)', '', '대조 소스는 GPL-3.0이라 참조 전용이다(기하 미배포). 면적 단위는 위도 보정한 도(degree)² 상대값. IoU 0.6 미만은 확인 대상.', '',
         '| 스냅샷 | 세력 | IoU | 우리 면적 | 대조 면적 | 비고 |', '|---|---|---|---|---|---|']
    for r in rows:
        note = '대조에만 있음' if r['only_ref'] else '우리에만 있음' if r['only_ours'] else ('확인' if r['iou'] < 0.6 else '')
        L.append(f"| {r['snap']} | {r['polity']} | {r['iou']} | {r['ours_area']} | {r['ref_area']} | {note} |")
    open(ROOT / 'docs/qa/territory-iou.md', 'w').write('\n'.join(L) + '\n')

def run_dips(min_area=0.15):
    """전 버킷 「A -> B -> A」 구멍 탐지: 같은 정치체의 앞뒤 구간이 모두 덮는데 가운데 구간만 비는 곳(410년 로마 구멍 유형)."""
    from collections import defaultdict
    seen = {}
    for f in sorted(TDIR.glob('*.geojson'), key=lambda x: int(x.stem)):
        for ft in json.load(open(f))['features']:
            p = ft['properties']
            if ft['geometry']['type'] in ('Polygon', 'MultiPolygon'): seen.setdefault(p['id'], (p, ft['geometry']))
    byname = defaultdict(lambda: defaultdict(list))
    for p, g in seen.values(): byname[p['name_en']][(p['valid_from'], p['valid_to'])].append(shape(g).buffer(0))
    rows = []
    for name, ivs in byname.items():
        ks = sorted(ivs)
        for i in range(1, len(ks) - 1):
            a, b, c = ks[i - 1], ks[i], ks[i + 1]
            if not (a[1] == b[0] and b[1] == c[0]): continue
            ga, gb, gc = (_flat(unary_union(ivs[k])).buffer(0) for k in (a, b, c))
            common = ga.intersection(gc); hole = common.difference(gb)
            if hole.area >= min_area and common.area > 0 and hole.area / common.area > 0.03:
                cx = hole.representative_point()
                rows.append({'polity': name, 'gap_years': [b[0], b[1]], 'hole_deg2': round(hole.area, 2), 'share_of_common': round(hole.area / common.area, 3),
                             'at_lonlat': [round(cx.x / math.cos(math.radians(42)), 2), round(cx.y, 2)]})
    return sorted(rows, key=lambda r: -r['hole_deg2'])

def selftest():
    assert bucket(527) == 500 and bucket(-50) == -100 and bucket(0) == 0
    assert abs(km((0, 0), (0, 1)) - 111.2) < 0.5
    st, ins, _ = check_point(527, (12.50, 41.89), ['동고트'], 12)   # 로마는 527년에 동고트 안
    assert st == 'ok', (st, ins)
    st, _, _ = check_point(527, (12.50, 41.89), ['동로마'], 12)     # 같은 점을 동로마라 하면 실패해야 한다
    assert st == 'FAIL'
    print('selftest ok')

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('cmd', nargs='?', default='anchors'); ap.add_argument('--years'); ap.add_argument('--selftest', action='store_true')
    ar = ap.parse_args()
    if ar.selftest: selftest(); sys.exit(0)
    ys = [int(x) for x in ar.years.split(',')] if ar.years else None
    if ar.cmd == 'dips':
        rows = run_dips(); json.dump(rows, open(ROOT / 'data/qa/territory-dips.json', 'w'), ensure_ascii=False, indent=1)
        print(len(rows)); [print(r) for r in rows[:25]]; sys.exit(0)
    if ar.cmd == 'iou':
        rows = run_iou(ys or [300, 400, 500, 600]); write_iou(rows)
        [print(r['snap'], r['polity'], r['iou'], 'ours', r['ours_area'], 'ref', r['ref_area']) for r in rows]; sys.exit(0)
    rows = run_anchors(ys); n = write_reports(rows)
    print(n); [print(r['year'], r['city'], r['status'], r['inside']) for r in rows if r['status'] != 'ok']
    sys.exit(1 if n['FAIL'] else 0)
