#!/usr/bin/env python3
"""crosscheck-places.py: 지명·정착지 대조 (Pleiades CC BY 3.0, data/external/pleiades/pleiades-places-latest.csv).

  python3 scripts/crosscheck-places.py --selftest | (인자 없음)

layers/settlements.geojson 의 점(name_ancient)을 Pleiades 장소(title 앞부분 일치)와 맞춰 본다.
  - 좌표 차이(km): 8km 넘으면 확인, 25km 넘으면 FAIL 후보. 정본 좌표는 건드리지 않는다(정본 병합은 apply-proposals.py).
  - Pleiades minDate/maxDate(증빙 연도 범위)를 표에 같이 적는다. 시기 숨김은 자동으로 하지 않는다(증빙 범위는 존속 기간이 아니다).
산출: docs/qa/places-pleiades.md, data/qa/places-pleiades.json
"""
import csv, json, math, sys, re
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
CSV = ROOT / 'data/external/pleiades/pleiades-places-latest.csv'
SET = ROOT / 'public/datasets/rome/layers/settlements.geojson'

def km(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (a[1], a[0], b[1], b[0]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(h))

def norm(s): return re.sub(r'[^a-z]', '', (s or '').lower().split('/')[0].split(',')[0])

def main():
    rows = []; ple = {}
    csv.field_size_limit(10**7)
    for r in csv.DictReader(open(CSV, encoding='utf-8')):
        if not r['reprLat'] or not r['reprLong']: continue
        ple.setdefault(norm(r['title']), []).append((r['title'], float(r['reprLong']), float(r['reprLat']), r['minDate'], r['maxDate'], r['id']))
    for f in json.load(open(SET))['features']:
        p = f['properties']; g = f['geometry']
        if g['type'] != 'Point' or p.get('kind') in ('region', 'sea'): continue
        key = norm(p.get('name_ancient')); c = g['coordinates']
        if not key: continue
        best = min(((km(c, (x, y)), t, mn, mx, i) for t, x, y, mn, mx, i in ple.get(key, [])), default=None)
        if best is None: rows.append({'id': p['id'], 'name': p['name_ko'], 'ancient': p['name_ancient'], 'status': 'nomatch'}); continue
        d, t, mn, mx, i = best
        rows.append({'id': p['id'], 'name': p['name_ko'], 'ancient': p['name_ancient'], 'pleiades': i, 'dist_km': round(d, 1), 'minDate': mn, 'maxDate': mx,
                     'status': 'FAIL' if d > 25 else 'check' if d > 8 else 'ok'})
    n = {s: sum(r['status'] == s for r in rows) for s in ('ok', 'check', 'FAIL', 'nomatch')}
    (ROOT / 'data/qa').mkdir(exist_ok=True); (ROOT / 'docs/qa').mkdir(exist_ok=True)
    json.dump(rows, open(ROOT / 'data/qa/places-pleiades.json', 'w'), ensure_ascii=False, indent=1)
    L = ['# 지명 좌표 대조 (settlements 대 Pleiades)', '', f'ok {n["ok"]} · check(8~25km) {n["check"]} · FAIL(25km 초과) {n["FAIL"]} · 이름 불일치 {n["nomatch"]}', '',
         'Pleiades는 CC BY 3.0(번들 가능 출처). FAIL은 정본 좌표를 고치라는 뜻이 아니라 확인 대상이다. 이름 일치만으로 맞추므로 동명이지(Nicopolis·Hadrianopolis 등)와 제목 형식 차이(Mediolanum 대 Mediolanum (Milan))에서 오탐이 많다. 사람이 열어 본다. 정본은 apply-proposals 경로로만 바뀐다.', '',
         '| 장소 | 고대명 | 거리(km) | 상태 | Pleiades 증빙 연도 | id |', '|---|---|---|---|---|---|']
    for r in sorted((x for x in rows if x['status'] in ('FAIL', 'check')), key=lambda x: -x['dist_km']):
        L.append(f"| {r['name']} | {r['ancient']} | {r['dist_km']} | {r['status']} | {r['minDate']}~{r['maxDate']} | {r['pleiades']} |")
    (ROOT / 'docs/qa/places-pleiades.md').write_text('\n'.join(L) + '\n')
    print(n)

def selftest():
    assert norm('Roma/Rome, Italy') == 'roma' and abs(km((0, 0), (0, 1)) - 111.2) < 0.5
    print('selftest ok')

if __name__ == '__main__':
    selftest() if '--selftest' in sys.argv else main()
