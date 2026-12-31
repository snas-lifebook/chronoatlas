#!/usr/bin/env python3
"""트라시메노(-217)·카르하이(-53)·필리피(-42) 말판을 만든다. 좌표는 사료의 방향 서술에 맞춘 도식이지 측량값이 아니다.
    python3 scripts/build-boards-2.py   →  data/boards/{trasimene-217,carrhae-53,philippi-42}.json
"""
import json, math
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent


def off(p, bearing, m):
    """p에서 bearing(북=0, 시계방향)으로 m미터."""
    r = math.radians(bearing)
    return [round(p[0] + m * math.sin(r) / (111320 * math.cos(math.radians(p[1]))), 5), round(p[1] + m * math.cos(r) / 110574, 5)]


def U(id, at, actor, arm, label, facing, w, d, strength=None, status=None):
    f, b = off(at, facing, d / 2), off(at, facing + 180, d / 2)
    u = dict(id=id, at=[round(at[0], 5), round(at[1], 5)], actor=actor, arm=arm, label=label, facing=facing % 360,
             shape={'front': [off(f, facing + 90, w / 2), off(f, facing - 90, w / 2)], 'back': [off(b, facing + 90, w / 2), off(b, facing - 90, w / 2)]})
    if arm == 'command':
        del u['shape']
    if strength:
        u['strength'] = strength
    if status:
        u['status'] = status
    return u


def P(title, cite, caption, units, arrows=(), clashes=()):
    return dict(title=title, caption=caption, cite=cite, units=units,
                arrows=[dict(zip(('from', 'to', 'actor', 'kind'), a)) for a in arrows],
                clashes=[dict(at=c[0], label=c[1]) for c in clashes])


def save(id, title, year, center, zoom, source, unsized, phases, event=None, men=100):
    b = dict(id=id, title=title, year=year, center=center, zoom=zoom, teaching=True, source=source,
             dots={'men': men, 'unsized': unsized}, phases=[dict(t=i, **p) for i, p in enumerate(phases)])
    if event:
        b['event'] = event
    (ROOT / f'data/boards/{id}.json').write_text(json.dumps(b, ensure_ascii=False, indent=1) + '\n')


# ── 트라시메노 BC 217 ────────────────────────────────────────────────────────
R, C = '로마', '카르타고'
POL = '폴리비오스 『역사』 '


def tras():
    road = [[12.040, 43.1915], [12.062, 43.1925], [12.084, 43.1925]]   # 뒤 · 가운데 · 선두
    celts, cav, light, afr, han = [12.040, 43.2045], [12.024, 43.1975], [12.072, 43.2075], [12.112, 43.1945], [12.119, 43.1985]

    def romans(pts, status=('active',) * 3, van=True, facing=90):
        a, m, v = pts
        out = [U('rom-rear', a, R, 'infantry', '로마군 후미', facing, 260, 900, status=status[0]),
               U('rom-main', m, R, 'infantry', '로마군 본대', facing, 260, 900, status=status[1]),
               U('rom-van', v, R, 'infantry', '로마군 선두', facing, 260, 900, strength=6000 if van else None, status=status[2])]
        return out

    def flam(p, status='active'):
        return U('flaminius', p, R, 'command', '플라미니우스', 90, 100, 100, status=status)

    def carth(cv=cav, ce=celts, li=light, af=afr, cf=(180, 120, 180, 270)):
        return [U('car-cav', cv, C, 'cavalry', '기병', cf[1], 900, 300), U('car-celts', ce, C, 'infantry', '켈트인', cf[0], 1500, 250),
                U('car-light', li, C, 'light', '투석병·창병', cf[2], 1900, 180), U('car-afr', af, C, 'infantry', '이베리아·아프리카 보병', cf[3], 800, 300),
                U('hannibal', han, C, 'command', '한니발', 270, 100, 100)]

    west = [[11.995, 43.1845], [12.016, 43.187], [12.038, 43.1905]]
    lake = [[12.040, 43.1868], [12.060, 43.1865], [12.100, 43.201]]
    ph = [
        P('밤사이 매복', POL + '3.83.1~5', '한니발은 호수와 산 사이 좁은 길 끝의 언덕을 차지하고, 산자락을 따라 투석병·창병과 기병·켈트인을 밤새 숨겼다',
          carth() + romans(west) + [flam([12.016, 43.1885])]),
        P('안개 속으로', POL + '3.83.7, 3.84.1', '유난히 안개가 짙은 아침, 플라미니우스는 동이 트자마자 선두를 이끌고 호숫가를 따라 좁은 길로 들어섰다',
          carth() + romans(road) + [flam([12.062, 43.1942])], arrows=[(west[2], road[2], R, 'advance')]),
        P('사방에서 한꺼번에', POL + '3.84.1~4', '신호가 오르자 앞과 뒤, 옆에서 동시에 덮쳤다. 로마군은 대부분 행군 대형 그대로 베였다',
          carth([12.033, 43.1935], [12.047, 43.1975], [12.070, 43.1990], [12.095, 43.1930]) + romans(road) + [flam([12.062, 43.1942])],
          arrows=[(celts, [12.049, 43.1955], C, 'flank'), (light, [12.070, 43.1960], C, 'flank'), (cav, [12.036, 43.1920], C, 'flank'), (afr, [12.091, 43.1928], C, 'advance')],
          clashes=[([12.051, 43.194], '기습'), ([12.073, 43.1945], '기습')]),
        P('플라미니우스 전사', POL + '3.84.6~7', '어쩔 줄 모르던 플라미니우스는 켈트인들에게 쓰러졌다. 골짜기에서 로마인 약 1만 5천이 대열을 지킨 채 죽었다',
          carth([12.034, 43.1925], [12.058, 43.1950], [12.074, 43.1975], [12.098, 43.1945]) + romans(road, ('active', 'routed', 'active')) + [flam([12.061, 43.1930], 'destroyed')],
          clashes=[([12.060, 43.1935], '집정관 전사')]),
        P('호수로 밀리다', POL + '3.84.8~10', '산과 호수 사이에 갇힌 이들은 물속으로 밀려났다. 갑옷 입은 채 빠져 죽거나, 목만 내놓고 서 있다 기병에게 당했다',
          carth([12.040, 43.1895], [12.050, 43.1915], [12.068, 43.1945], [12.096, 43.1945]) + romans([lake[0], lake[1], road[2]], ('routed', 'routed', 'active')),
          arrows=[(road[0], lake[0], R, 'retreat'), (road[1], lake[1], R, 'retreat')], clashes=[([12.043, 43.1875], '호숫가')]),
        P('선두 6천의 돌파', POL + '3.84.11~13', '선두의 약 6천은 앞의 적을 뚫고 올라갔다. 안개가 걷힌 고지에서야 참상을 보았지만 이미 늦었고, 에트루리아의 한 마을로 물러났다',
          carth([12.045, 43.1900], [12.056, 43.1920], [12.074, 43.1950], [12.096, 43.1945]) + romans([lake[0], lake[1], [12.138, 43.213]], ('destroyed', 'destroyed', 'active')),
          arrows=[(road[2], [12.138, 43.213], R, 'retreat')]),
        P('마하르발의 포위', POL + '3.84.14, 3.85.5', '마하르발이 마을을 둘러싸자 6천은 목숨을 살려 준다는 조건으로 항복했다. 한니발의 손실은 약 1,500으로 대부분 켈트인이었다',
          carth([12.040, 43.1900], [12.056, 43.1920], [12.140, 43.2045], [12.130, 43.2165], (180, 120, 180, 90))
          + romans([lake[0], lake[1], [12.140, 43.213]], ('destroyed', 'destroyed', 'routed'))
          + [U('maharbal', [12.133, 43.209], C, 'command', '마하르발', 45, 100, 100)],
          clashes=[([12.139, 43.210], '항복')]),
    ]
    for p in ph:
        p['cite'] += ' · 호수는 추정'        # 발표·휴대폰에서는 source 상자가 안 보인다
    save('trasimene-217', '트라시메노: 안개 속의 매복', -217, [12.075, 43.197], 12.8,
         '폴리비오스 『역사』 3.83~84(W. R. Paton 영역)를 도식화했다. 폴리비오스는 길 양옆의 산을 적었지만(3.83.1) 이 말판은 호수 북안설에 따라 산을 북쪽에 둔다. 호수 북안의 통설 자리에 놓은 상대 배치이고 측량값이 아니다. 고대의 호숫가 선과 전장의 정확한 위치는 논쟁 중이다. 부대의 폭·간격, 로마 행군 대열을 셋으로 나눈 것은 그림을 위한 도식이다. 사료의 수치는 로마 전사 약 1만 5천(3.84.7), 선두 약 6천(3.84.11), 카르타고 손실 약 1,500(3.85.5)이다. 수치가 없는 부대의 병사 점은 규모를 뜻하지 않는다. 교보재이지 사실 주장이 아니다.',
         {'infantry': 6000, 'cavalry': 3000, 'light': 3000}, ph)


# ── 카르하이 BC 53 ──────────────────────────────────────────────────────────
PA = '파르티아'
PLU = '플루타르코스 『크라수스』 '


def carr():
    c = [39.040, 36.720]                                  # 방진 중심
    at = lambda b, m, o=None: off(o or c, b, m)

    def square(o=c, r=900, status='active', sides=(0, 90, 180, 270)):
        names = {0: '후면', 90: '왼쪽 날개', 180: '전면', 270: '오른쪽 날개'}
        return [U(f'rom-{b}', off(o, b, r), R, 'infantry', f'방진 {names[b]}', b, r * 1.8, 260, status=status) for b in sides]

    def cmd(o=c, cas=True):
        out = [U('crassus', o, R, 'command', '크라수스', 180, 100, 100)]
        if cas:
            out.append(U('cassius', off(o, 60, 520), R, 'command', '카시우스', 180, 100, 100))
        return out

    def horse(spots):                                     # [(자리, 향)] 여섯. id가 같아야 말이 이어서 움직인다
        assert len(spots) == 6
        return [U(f'par-bow-{i}', p, PA, 'cavalry', '파르티아 궁기병', f, 700, 250) for i, (p, f) in enumerate(spots)]

    def ring(o=c, r=1900, angles=(30, 90, 150, 210, 270, 330)):
        return [(off(o, a, r), a + 180) for a in angles]

    massed = [(off(at(180, 3300), b, m), 0) for b, m in ((90, 2000), (90, 1200), (90, 500), (270, 500), (270, 1200), (270, 2000))]

    def cata(at_, f=0):
        return U('par-cata', at_, PA, 'cavalry', '철갑기병', f, 1200, 300, strength=1000)

    def camel():
        return U('par-camel', at(180, 3900), PA, 'light', '화살 실은 낙타', 0, 900, 220)

    pub = lambda o, status='active', f=180: U('publius', o, R, 'cavalry', '푸블리우스의 별동대', f, 800, 320, status=status)
    far, dune = at(135, 5200), at(135, 5600)
    ph = [
        P('속이 빈 방진', PLU + '23.3~4', '크라수스는 처음엔 얇고 긴 횡대를 폈다가, 한 변에 보병대 열둘씩 선 속 빈 방진으로 바꾸었다. 양 날개는 카시우스와 아들 푸블리우스가 맡았다',
          square() + cmd() + [pub(at(315, 560))]),
        P('북소리와 쇳빛', PLU + '23.6~24.2', '수레나는 주력을 선두 뒤에 감췄다. 가까워지자 북이 사방에서 울리고, 덮개를 벗은 파르티아 갑주가 번쩍였다',
          square() + cmd() + [pub(at(315, 560)), cata(at(180, 2600)), camel()] + horse(massed)),
        P('사방에서 쏟아지는 화살', PLU + '24.3~6', '파르티아군은 정면 돌파를 접고 방진을 에워쌌다. 빽빽이 선 로마군은 맞히지 않기가 더 어려운 표적이었다',
          square() + cmd() + [pub(at(315, 560)), cata(at(180, 1800)), camel()] + horse(ring()),
          arrows=[(at(180, 3200), at(90, 1900), PA, 'flank'), (at(180, 3200), at(270, 1900), PA, 'flank')],
          clashes=[(at(90, 1100), '화살'), (at(270, 1100), '화살')]),
        P('푸블리우스의 돌격', PLU + '25.1~3', '아들 푸블리우스가 기병 1,300, 궁수 500, 보병대 여덟을 이끌고 나섰다. 달아나는 척하는 적을 멀리까지 뒤쫓았다',
          square() + cmd() + [pub(at(135, 3600), f=135), cata(at(135, 5200), 315), camel()] + horse(ring(angles=(30, 90, 120, 210, 270, 330))),
          arrows=[(at(315, 560), at(135, 3600), R, 'advance'), (at(150, 1900), far, PA, 'retreat')]),
        P('함정', PLU + '25.4~12', '달아나던 기병이 돌아서고 더 많은 적이 합류했다. 모래 언덕에 몰린 푸블리우스는 방패잡이에게 자신을 치게 했고, 산 채로 잡힌 이는 500을 넘지 않았다',
          square() + cmd() + [pub(dune, 'destroyed', 135), cata(at(315, 700, dune), 135), camel()] + horse([(off(c, 30, 1900), 210), *ring(dune, 900, (45, 135, 225, 315)), (off(c, 270, 1900), 90)]),
          clashes=[(dune, '푸블리우스 전사')]),
        P('창끝의 머리', PLU + '26.4, 27.1~2', '파르티아군은 아들의 머리를 창에 꽂아 보여 주었다. 기병이 옆에서 쏘고 철갑기병이 앞에서 몰아붙이는 싸움은 밤이 되어서야 멈췄다',
          square(r=700) + cmd() + [cata(at(180, 1300)), camel()] + horse(ring(r=1600)),
          arrows=[(dune, at(180, 1500), PA, 'advance')], clashes=[(at(180, 850), '철갑기병')]),
        P('밤의 퇴각', PLU + '27.5~8, 31.7', '장교들은 부상병을 남기고 카르하이 성으로 물러났다. 크라수스는 뒤이은 협상 자리에서 죽었고, 원정 전체에서 2만이 죽고 1만이 잡혔다고 한다',
          square(at(0, 3600), 450, 'routed') + cmd(at(0, 3600)) + [cata(at(180, 1300)), camel()] + horse(ring(r=1600)),
          arrows=[(c, at(0, 3000), R, 'retreat')]),
    ]
    ph[-1]['note'] = '퇴각 거리는 화면에 담으려고 줄여 그렸다. 실제 성까지는 더 멀다.'
    for p in ph:
        p['cite'] += ' · 위치는 추정'
    save('carrhae-53', '카르하이: 화살에 갇힌 방진', -53, [39.050, 36.745], 11.8,
         '플루타르코스 『크라수스』 23~31(B. Perrin 영역)을 도식화했다. 전장의 정확한 위치는 모른다. 카르하이(하란) 남쪽, 발리소스 강을 건넌 평원이라는 서술에 맞춘 상대 배치이고 방위와 거리는 임의이다. 방진의 크기, 궁기병의 수와 자리, 낙타의 자리는 그림을 위한 도식이다. 사료의 수치는 로마 7개 군단·기병 약 4천·경보병 약 4천(20.1), 철갑기병 1천을 포함한 수레나의 병력 약 1만(21.6), 푸블리우스의 기병 1,300·궁수 500·보병대 8(25.2), 원정 전체의 전사 2만·포로 1만(31.7)이다. 병사 점은 규모를 뜻하지 않는다. 교보재이지 사실 주장이 아니다.',
         {'infantry': 5000, 'cavalry': 2000, 'light': 2000}, ph)


# ── 필리피 BC 42 ────────────────────────────────────────────────────────────
T, L = '삼두파', '공화파'
BRU = '플루타르코스 『브루투스』 '


def phil():
    bc, cc, tc = [24.297, 41.0332], [24.297, 41.017], [24.2792, 41.0251]     # 미시지도 진영 점
    oct0, ant0, bru0, cas0 = [24.2855, 41.0320], [24.2855, 41.0170], [24.2935, 41.0325], [24.2935, 41.0165]
    hill = [24.3085, 41.0105]

    def inf(id, at, a, label, f, status='active', w=1000):
        return U(id, at, a, 'infantry', label, f, w, 320, status=status)

    def cmd(id, at, a, label, status='active'):
        return U(id, at, a, 'command', label, 90, 100, 100, status=status)

    def units(o=oct0, a=ant0, b=bru0, c=cas0, so='active', sa='active', sb='active', sc='active', cav=None, scav='active', mess=None):
        out = [inf('oct', o, T, '옥타비아누스군', 90, so), inf('ant', a, T, '안토니우스군', 90, sa),
               inf('bru', b, L, '브루투스군', 270, sb), inf('cas', c, L, '카시우스군', 270, sc),
               cmd('antony', [a[0] - 0.004, a[1]], T, '안토니우스'), cmd('brutus', [b[0] + 0.004, b[1]], L, '브루투스')]
        out.append(U('cas-cav', cav or [24.2975, 41.0115], L, 'cavalry', '카시우스 기병', 270, 500, 250, status=scav))
        if mess:
            out.append(inf('messala', mess, L, '메살라의 군단', 270, w=600))
        return out

    ph = [
        P('두 진영', BRU + '38.4~5, 40.11', '옥타비아누스는 브루투스와, 안토니우스는 카시우스와 마주 섰다. 브루투스 쪽 우익에는 메살라의 정예 군단이 섰다',
          units(mess=[24.2935, 41.0375]) + [cmd('cassius', [24.2975, 41.0165], L, '카시우스')]),
        P('늪을 가로지르는 참호', BRU + '41.1~3', '안토니우스는 늪에서 평원으로 참호를 파 카시우스를 바다에서 끊으려 했다. 옥타비아누스는 병이 나 진영에 있었다',
          units(a=[24.2895, 41.0110], mess=[24.2935, 41.0375]) + [cmd('cassius', [24.2975, 41.0165], L, '카시우스')],
          arrows=[(ant0, [24.2945, 41.0075], T, 'flank')]),
        P('명령 없는 돌격', BRU + '41.4~8', '브루투스의 병사들은 암호가 다 돌기도 전에 함성을 지르며 달려 나갔다. 메살라의 군단은 좌익을 돌아 옥타비아누스의 진영을 덮쳤다',
          units(a=[24.2895, 41.0140], b=[24.2870, 41.0322], mess=tc, so='routed') + [cmd('cassius', [24.2975, 41.0165], L, '카시우스')],
          arrows=[([24.2935, 41.0375], tc, L, 'flank'), (bru0, [24.2870, 41.0322], L, 'advance')], clashes=[(tc, '진영 함락')]),
        P('카시우스의 패주', BRU + '42.2~3, 43.2~4', '그사이 안토니우스 쪽이 카시우스를 감싸고 진영을 약탈했다. 기병은 바다 쪽으로 달아났고 카시우스는 언덕으로 물러났다',
          units(a=[24.2945, 41.0160], b=[24.2815, 41.0305], c=[24.3015, 41.0135], mess=tc, so='routed', sc='routed', cav=[24.3050, 41.0030], scav='routed')
          + [cmd('cassius', hill, L, '카시우스')],
          arrows=[([24.2975, 41.0115], [24.3050, 41.0030], L, 'retreat'), (cc, hill, L, 'retreat')], clashes=[([24.2965, 41.0165], '진영 약탈')]),
        P('카시우스의 죽음', BRU + '43.5~8, 45.1', '다가오는 브루투스의 기병을 적으로 여긴 카시우스는 스스로 목숨을 끊었다. 이날 브루투스 쪽은 8천, 상대는 그 두 배 넘게 죽었다고 한다',
          units(a=[24.2895, 41.0165], b=[24.2945, 41.0300], c=[24.3015, 41.0135], so='routed', sc='routed', cav=[24.3050, 41.0030], scav='routed')
          + [cmd('cassius', hill, L, '카시우스', 'destroyed')], arrows=[([24.2815, 41.0305], [24.2945, 41.0300], L, 'retreat')]),
        P('스무날 남짓 뒤', BRU + '47.3~8, 49.1~5', '바다의 승리를 모른 채 브루투스는 오후 세 시쯤 먼저 공격했다. 그가 직접 이끈 쪽은 적의 좌익을 밀어냈다',
          units(o=[24.2840, 41.0325], a=[24.2860, 41.0170], b=[24.2880, 41.0325], c=[24.2925, 41.0170]),
          arrows=[([24.2945, 41.0325], [24.2860, 41.0325], L, 'advance')], clashes=[([24.2860, 41.0325], '브루투스의 공격')]),
        P('무너진 날개', BRU + '49.6~10', '포위를 막으려 길게 늘인 다른 날개는 가운데가 얇아져 먼저 무너졌다. 적이 그리로 뚫고 나와 브루투스를 에워쌌다',
          units(o=[24.2865, 41.0360], a=[24.2945, 41.0255], b=[24.2865, 41.0315], c=[24.3050, 41.0160], sc='routed'),
          arrows=[(ant0, [24.2945, 41.0255], T, 'advance'), (cas0, [24.3050, 41.0160], L, 'retreat'), ([24.2945, 41.0255], [24.2905, 41.0300], T, 'flank')],
          clashes=[([24.2905, 41.0295], '포위')]),
    ]
    # 2차 전투의 남쪽 날개는 카시우스 옛 병력을 포함한 브루투스의 지휘다
    for p in ph[5:]:
        for u in p['units']:
            if u['id'] == 'cas':
                u['label'] = '브루투스의 다른 날개'
            if u['id'] == 'cas-cav':
                p['units'].remove(u)
    ph[5]['note'] = '카시우스 기병은 첫 전투에서 달아나 2차 배치에 그리지 않는다.'
    save('philippi-42', '필리피: 두 번의 전투', -42, [24.2925, 41.0215], 13.3,
         '플루타르코스 『브루투스』 38~49(B. Perrin 영역)를 도식화했다. 진영 자리는 이 프로젝트의 필리피 세부 지도(통설에 따른 교보재용 근사)를 그대로 썼고 측량값이 아니다. 부대의 폭·간격과 움직임의 거리는 그림을 위한 도식이다. 사료의 수치는 첫 전투에서 브루투스 쪽 전사 8천, 상대는 그 두 배 넘게(메살라의 견해, 45.1)뿐이다. 병사 점은 규모를 뜻하지 않는다. 교보재이지 사실 주장이 아니다.',
         {'infantry': 6000, 'cavalry': 2000}, ph)


tras(); carr(); phil()
