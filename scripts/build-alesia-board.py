#!/usr/bin/env python3
"""build-alesia-board.py: 알레시아 말판(alesia-52)을 미시지도 피처에서 파생한다. 손으로 찍는 좌표 0. OVERHAUL §3.6 (R54).

일곱 국면은 『갈리아 전기』 7.79~88: 도착, 기병전, 야습, 야간 행군, 총공격, 증원, 배후 타격.
유닛 위치 = 피처 대푯점(진영 점 · 오피둠 중심 · 구원군 진영 중심 · 포위선의 가까운 정점 · 몽 레아). 병력은 data/boards/_alesia-strength.json
(docs/LEGIONS.md·ALESIA.md에서 옮겨 적은 사료 수치만. 없는 값은 null이라 유닛에서 빠진다).
    python3 scripts/build-alesia-board.py   →  data/boards/alesia-52.json
"""
import json, math
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
mm = json.loads((ROOT / 'data/micromaps/alesia.json').read_text())
F = {f['properties']['id']: f for f in mm['features']}
STR = json.loads((ROOT / 'data/boards/_alesia-strength.json').read_text())


def rep(f):
    g = f['geometry']; c = g['coordinates']
    if g['type'] == 'Point':
        return [round(c[0], 5), round(c[1], 5)]
    pts = c if g['type'] == 'LineString' else c[0]
    return [round(sum(p[0] for p in pts) / len(pts), 5), round(sum(p[1] for p in pts) / len(pts), 5)]


def nearest_vertex(f, to):
    g = f['geometry']; pts = g['coordinates'] if g['type'] == 'LineString' else g['coordinates'][0]
    p = min(pts, key=lambda p: math.hypot(p[0] - to[0], p[1] - to[1]))
    return [round(p[0], 5), round(p[1], 5)]


def bearing(a, b):
    return round((math.degrees(math.atan2((b[0] - a[0]) * math.cos(math.radians(a[1])), b[1] - a[1])) + 360) % 360)


def unit(**u):
    return {k: v for k, v in u.items() if v is not None}


opp = rep(F['alesia:oppidum']); relief = rep(F['alesia:reliefcamp']); rea = rep(F['alesia:hill:rea']); plain = rep(F['alesia:plain'])
inner, outer = F['alesia:inner'], F['alesia:outer']
camps = sorted([f for f in mm['features'] if f['properties']['kind'] == 'camp'], key=lambda f: f['properties']['camp_letter'])
campD = rep(F['alesia:campD'])
hit_plain = nearest_vertex(outer, relief)          # 구원군 본대가 치는 바깥선(평원 쪽)
hit_north = nearest_vertex(outer, rea)             # 베르카시벨라우누스가 치는 북쪽 진영 앞 바깥선
hit_inner = nearest_vertex(inner, plain)           # 베르킹게토릭스가 내려와 치는 안쪽 선(평원 쪽)
behind = [round(hit_north[0] + (hit_north[0] - campD[0]), 5), round(hit_north[1] + (hit_north[1] - campD[1]), 5)]   # 북쪽 공격군의 등: 진영 D에서 접점 너머 같은 거리


def romans():
    return [unit(id=f"rom-camp-{f['properties']['camp_letter']}", at=rep(f), actor='로마', arm='infantry', label=f['properties']['name_ko'], strength=STR['legion'], facing=bearing(rep(f), opp)) for f in camps]


CAMP = {f['properties']['camp_letter']: rep(f) for f in camps}


def mid(a, b, k=0.5):
    return [round(a[0] + (b[0] - a[0]) * k, 5), round(a[1] + (b[1] - a[1]) * k, 5)]


steep = nearest_vertex(inner, CAMP['A'])          # 7.86 농성군이 평지를 포기하고 가파른 곳을 친다(플라비니 쪽, 도식)
cav_home = mid(CAMP['K'], opp, 0.2)
# id -> 상태. 국면마다 바뀐 것만 적고 이어받는다. 병력이 7.76의 합계를 넘지 않게 정예 6만은 구원군 보병에서 뺐다.
S = {
  'gaul-oppidum': dict(at=opp, actor='갈리아', arm='infantry', label='베르킹게토릭스 · 농성군', strength=STR['oppidum'], facing=bearing(opp, hit_inner), entity='person:베르킹게토릭스'),
  'gaul-relief-inf': dict(at=relief, actor='갈리아', arm='infantry', label='구원군 본대 보병', strength=STR['relief_inf'] - STR['vercassivellaunus'], facing=bearing(relief, opp)),
  'gaul-vercassivellaunus': dict(at=mid(relief, opp, 0.06), actor='갈리아', arm='infantry', label='베르카시벨라우누스', strength=STR['vercassivellaunus'], facing=bearing(relief, opp)),
  'gaul-relief-cav': dict(at=mid(relief, opp, 0.14), actor='갈리아', arm='cavalry', label='구원군 기병', strength=STR['relief_cav'], facing=bearing(relief, opp)),
  'rom-cav': dict(at=cav_home, actor='로마', arm='cavalry', label='로마군 기병 (게르만 기병 포함)', facing=bearing(cav_home, relief)),
  'rom-labienus': dict(at=CAMP['B'], actor='로마', arm='infantry', label='라비에누스의 대대', facing=0),
  'rom-cmd': dict(at=mid(CAMP['A'], opp, 0.15), actor='로마', arm='command', label='카이사르', facing=0, entity='person:카이사르'),
}
PHASES = []


def phase(title, caption, cite, moves=None, arrows=(), clashes=(), quote=None):
    for k, v in (moves or {}).items():
        S[k] = {**S[k], **v}
    p = {'t': len(PHASES), 'title': title, 'caption': caption, 'cite': cite,
         'units': romans() + [unit(id=k, **v) for k, v in S.items()], 'arrows': list(arrows), 'clashes': list(clashes)}
    if quote:
        p['quote'] = quote
    PHASES.append(p)


def go(at, **kw):
    return dict(at=at, **kw)


def arrow(a, b, actor, kind='advance', via=None):
    return {'from': a, 'to': b, 'actor': actor, 'kind': kind, **({'via': via} if via else {})}


plain_cav = mid(cav_home, relief, 0.55)
phase('구원군 도착', '구원군이 1마일 남짓 밖 언덕에 진을 치고, 이튿날 평원을 기병으로 채운다. 로마군은 안팎 두 겹의 방어선 사이에 선다', '『갈리아 전기』 7.79')
phase('평원의 기병전', '정오부터 해 질 녘까지 기병이 맞붙는다. 마침내 한쪽에서 게르만 기병이 밀집해 돌격하자 갈리아 기병이 달아나고 궁수들이 베인다', '『갈리아 전기』 7.80',
      {'rom-cav': go(plain_cav), 'gaul-relief-cav': go(mid(plain_cav, relief, 0.25))}, [arrow(cav_home, plain_cav, '로마')], [{'at': mid(plain_cav, relief, 0.12), 'label': '기병전'}])
phase('한밤의 공격', '하루 뒤 한밤중에 구원군이 울타리 묶음과 사다리를 들고 평원의 방어선을 친다. 농성군도 나서지만, 날이 밝자 양쪽 다 물러난다', '『갈리아 전기』 7.81~82',
      {'rom-cav': go(cav_home), 'gaul-relief-cav': go(mid(relief, opp, 0.2)), 'gaul-relief-inf': go(hit_plain, facing=bearing(hit_plain, opp)), 'gaul-oppidum': go(mid(opp, hit_inner, 0.7))},
      [arrow(relief, hit_plain, '갈리아'), arrow(opp, mid(opp, hit_inner, 0.7), '갈리아')], [{'at': hit_plain, 'label': '평원'}])
phase('산 뒤에 숨는다', '베르카시벨라우누스가 가려 뽑은 6만을 이끌고 초저녁에 나가, 새벽녘 북쪽 산 뒤에 숨어 병사들을 쉬게 한다', '『갈리아 전기』 7.83',
      {'gaul-relief-inf': go(mid(relief, opp, 0.04), facing=bearing(relief, opp)), 'gaul-oppidum': go(opp), 'gaul-vercassivellaunus': go(behind, facing=bearing(behind, campD))},
      [arrow(relief, behind, '갈리아', 'flank', [relief[0], behind[1]])])
phase('정오의 총공격', '정오가 가까워지자 베르카시벨라우누스가 북쪽 진영을 치고, 기병은 평원으로 다가가며, 베르킹게토릭스도 성에서 나와 사방에서 맞붙는다', '『갈리아 전기』 7.83~85',
      {'gaul-vercassivellaunus': go(hit_north), 'gaul-relief-cav': go(mid(plain_cav, relief, 0.25)), 'gaul-relief-inf': go(mid(relief, opp, 0.15)), 'gaul-oppidum': go(hit_inner)},
      [arrow(behind, hit_north, '갈리아'), arrow(opp, hit_inner, '갈리아')], [{'at': hit_north, 'label': '북쪽 진영'}, {'at': hit_inner, 'label': '안쪽 선'}])
phase('증원', '카이사르는 라비에누스에게 여섯 대대를 주어 북쪽으로 보낸다. 농성군은 평지를 포기하고 가파른 곳을 친다. 브루투스와 파비우스의 대대가 막는다', '『갈리아 전기』 7.86~87',
      {'rom-labienus': go(mid(CAMP['D'], hit_north, 0.25), facing=bearing(campD, hit_north)), 'gaul-oppidum': go(steep, facing=bearing(opp, steep)), 'rom-cmd': go(mid(steep, CAMP['A'], 0.4))},
      [arrow(CAMP['B'], mid(CAMP['D'], hit_north, 0.25), '로마'), arrow(hit_inner, steep, '갈리아')], [{'at': hit_north, 'label': '북쪽 진영'}, {'at': steep, 'label': '가파른 곳'}])
phase('뒤를 친다', '카이사르가 직접 북쪽으로 온다. 일부 기병이 바깥 방어선을 돌아 적의 뒤에 나타나자 갈리아군은 등을 돌리고, 베르카시벨라우누스는 사로잡힌다', '『갈리아 전기』 7.87~88',
      {'rom-cmd': go(mid(CAMP['D'], hit_north, 0.1)), 'rom-cav': go(mid(behind, rep(F['alesia:hill:rea']), 0.3), label='바깥으로 돈 기병'), 'gaul-vercassivellaunus': {'status': 'routed'},
       'gaul-relief-cav': {'status': 'routed', 'at': relief}, 'gaul-relief-inf': {'status': 'routed', 'at': relief}, 'gaul-oppidum': go(opp, status='routed', label='베르킹게토릭스 · 성으로 물러난다')},
      [arrow(cav_home, behind, '로마', 'flank', [cav_home[0] - 0.035, behind[1]])], [{'at': hit_north, 'label': '북쪽 공격군의 등'}],
      {'text': '카이사르는 눈에 띄는 외투 색으로 자신이 오는 것을 알렸다', 'who': '『갈리아 전기』의 서술(의역)', 'cite': '『갈리아 전기』 7.88'})

board = {
  'id': 'alesia-52', 'title': '알레시아 · 구원군의 사흘', 'year': -52, 'center': mm['view']['center'], 'zoom': mm['view']['zoom'], 'bearing': 0, 'teaching': True,
  'event': 'event:알레시아포위전',   # 정본 사건과 잇는 끈(schema/board.ts event, R53). 파르살루스는 정본에 사건 노드가 없어 못 잇는다
  'dots': {'men': 500, 'unsized': {'infantry': 8000, 'cavalry': 4000}},
  'source': '『갈리아 전기』 7.79~88을 통설대로 도식화. 유닛 위치는 미시지도 피처(진영 점 · 오피둠 · 구원군 진영 · 몽 레아 · 포위선 정점)에서 파생한 상대 배치이고 측량이 아니다(scripts/build-alesia-board.py). 병력은 카이사르 본인의 수치이고 구원군은 현대 추정 8만~10만으로 갈린다(docs/LEGIONS.md §3). 구원군 본대 보병은 25만에서 정예 6만을 뺀 값이다. 병사 점 하나는 500명이며, 로마 진영과 기병처럼 수치가 없는 부대의 점은 규모를 뜻하지 않는다. 몽 레아 사면의 진영 D는 발굴에서 끝내 못 찾았다(docs/ALESIA.md). 교보재이지 사실 주장이 아니다.',
  'phases': PHASES,
}
(ROOT / 'data/boards/alesia-52.json').write_text(json.dumps(board, ensure_ascii=False, indent=1) + '\n')
print('alesia-52: 유닛', [len(p['units']) for p in board['phases']], '진영', [f['properties']['camp_letter'] for f in camps])
