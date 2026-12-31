// 인스펙터 (DESIGN v3 §3, TASKS 2.2): compact 스케일, 의미군별 접이식 관계, 빈 값은 행 자체가 사라진다. 자료실 객체 페이지와 같은 순서.
import { useEffect, useRef, useState } from 'react';
import { Card, Text, Heading, Badge, Button, IconButton, Collapsible } from '@astryxdesign/core';
import type { Dataset } from '../schema';
import type { Store, Scene } from '../state';
import { loadGraph, neighborsOf, shortestPath, groupOf, GROUP_LABEL, REL_LABEL, type Graph, type GNode, type Neighbor } from '../graph/data';
import { GROUP_COLOR } from '../map/engine';
import { stateAt } from '../time';
import { routeGeometry } from '../schema';
import { libraryObject, libraryPoint } from '../links';
import { peopleAtYear, companionsOf } from '../people';
import { ARM_KO, phaseOf, type BoardData } from '../board';
import { renderCard } from '../export/card';
import { Profile } from './Profile';
import { KIND_KO, PLACE_KO, NO_DESC, territoryAt, polityEntity } from '../object';
import { download } from '../export/png';

const SRC_LABEL: Record<string, string> = { point: '포인트', gibbon: '기번', wikidata: 'Wikidata', dprr: 'DPRR', manual: '수기' };
// 원시 키 노출 금지(P15): 알려진 속성만 한글 라벨로. 나머지는 안 보인다.
const ATTR_LABEL: Record<string, string> = { role: '역할', region: '지역', type: '유형', reign: '재위', period: '시대', origin: '출신', relation: '관계', title: '직함', location: '위치', status: '지위',
  modern: '오늘의', participants: '참가자', founder: '창설자', age: '나이', original: '원어', parent: '상위', place_kind: '종류', duration: '기간', empire: '제국', language: '언어', leader: '지도자', country: '나라',
  achievement: '업적', population: '인구', importance: '중요도', author: '저자', creator: '창시자', office: '관직', faction: '파벌', dynasty: '왕조' };
const ROLE_KO: Record<string, string> = { general: '장군', emperor: '황제', king: '왕', empress: '황후', consul: '집정관', prince: '왕자', princess: '공주', noblewoman: '귀족 여성', nobleman: '귀족', historian: '역사가', governor: '총독', prefect: '장관', praetorian_prefect: '근위대장', 'prefect of the Praetorian Guard': '근위대장', wife: '아내', commander: '지휘관', concubine: '후궁', politician: '정치가', eunuch: '환관', eunuch_general: '환관 장군', bishop: '주교', senator: '원로원 의원', censor: '감찰관', 'Roman officer': '로마 장교', 'Roman senator': '로마 원로원 의원', 'Byzantine emperor': '비잔티움 황제', 'Egypt pharaoh': '이집트 파라오', 'young child': '어린아이', author: '저술가', socialite: '사교계 인물' };
const TYPE_KO: Record<string, string> = { 'ethnic group': '민족', religion: '종교', 'religious group': '종교 집단', sports_faction: '경기장 당파', empire: '제국', 'religious sect': '종파', 'priest class': '사제 계급', 'barbarian kingdom': '이민족 왕국', 'political faction': '정치 파벌', 'maritime republic': '해양 공화국', 'empire name': '제국 이름', 'military unit': '부대', 'Islamic empire': '이슬람 제국', 'military force': '군대', institution: '제도', 'religious and political movement': '종교·정치 운동', territory: '영토', 'historical period': '시대', region: '지역', city: '도시', civilization: '문명', river: '강', sea: '바다', strait: '해협', church: '교회', gate: '성문', building: '건물', place: '장소', body_of_water: '수역', 'religious site': '종교 유적', language: '언어' };
const attrVal = (k: string, v: unknown) => k === 'role' ? String(v).split(',').map(t => ROLE_KO[t.trim()] ?? t.trim()).join(', ') : k === 'type' ? TYPE_KO[String(v)] ?? String(v) : String(v);
const GROUP_ORDER = ['hostile', 'ally', 'rule', 'lineage', 'member', 'act', 'locate', 'make', 'other'];
export const fmtYear = (y: number) => (y < 0 ? `BC ${-y}` : `AD ${y}`);
const pad = (n: number) => String(n).padStart(2, '0');

// 정본 객체가 아닌 것(나라·속주·원정로·지형지물)의 공통 카드. 정본 객체 카드와 같은 순서: 종류 · 이름 · 기간 · 설명 · 항목.
function Shell({ kind, glyph, color, name, when, desc, onClose, actions, children }:
  { kind: string; glyph: string; color?: string; name: string; when?: string | null; desc?: string | null; onClose: () => void; actions?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <Card padding={4} elevation="low" className="shell-inspector ins">
      <div className="ins-head"><Text size="sm" color="secondary">{kind}</Text><IconButton label="닫기" size="sm" variant="ghost" icon={<span>✕</span>} onClick={onClose} /></div>
      <div className="ins-identity">
        <div className="ins-portrait" style={{ '--ring': color ?? 'var(--color-border-emphasized)' } as React.CSSProperties} aria-hidden><span className="glyph">{glyph}</span></div>
        <div><Heading level={2}>{name}</Heading>{when && <div className="ins-year">{when}</div>}</div>
      </div>
      <div className="ins-body">
        <Text size="sm" className="ins-desc" color={desc ? undefined : 'secondary'}>{desc || NO_DESC}</Text>
        {children}
      </div>
      {actions && <div className="shell-actions">{actions}</div>}
    </Card>
  );
}
const span = (a?: number | null, b?: number | null) => a == null ? null : b == null || b >= 100000 ? `${fmtYear(a)}부터` : `${fmtYear(a)} – ${fmtYear(b)}`;

// 초상 블록(DESIGN §3): 룬델 1:1 초상 + 세력 링. 없으면 절차적(세력 링 + 타입 글리프/이니셜) — 관계분석 노드 조립 규칙과 같다.
const TYPE_GLYPH: Record<string, string> = { person: '', place: '◉', event: '✕', group: '⚑', institution: '▣', faction: '⚑', office: '▤', work: '▥', period: '▬' };
function Portrait({ node, root, color }: { node: GNode | undefined; root: string; color: string }) {
  if (!node) return null;
  const initial = node.name.replace(/\s+/g, '').slice(0, 1);
  return (
    <div className="ins-portrait" style={{ '--ring': color } as React.CSSProperties} aria-hidden>
      {node.asset ? <img src={`${root}${node.asset}`} alt="" loading="lazy" /> : <span className="glyph">{TYPE_GLYPH[node.type] || initial}</span>}
    </div>
  );
}

export function Inspector({ d, store, sel, year, base, root, onHoverNeighbor, onLocate, getMapCanvas, dark, pathTo, onAskPath, onClearPath, boards = [], scenesOf, onScene }:
  { d: Dataset; store: Store; sel: string; year: number; base: string; root: string; onHoverNeighbor: (id: string | null) => void; onLocate: (id: string) => void; getMapCanvas?: () => HTMLCanvasElement | null; dark?: boolean; pathTo?: string | null; onAskPath?: () => void; onClearPath?: () => void; boards?: BoardData[];
    // 장면 의미체계(R53, OVERHAUL-IV): 이 객체를 다루는 장면(사건 → 장면, 인물 → 그 인물이 주인공인 장면). App이 allScenes로 댄다
    scenesOf?: (id: string) => Scene[]; onScene?: (sc: Scene) => void }) {
  const [graph, setGraph] = useState<Graph | null>(null);
  useEffect(() => { loadGraph(base).then(setGraph).catch(() => setGraph(null)); }, [base]);
  const close = () => store.set({ sel: null });
  const lastPolity = useRef<Record<string, any>>({}); // 영토는 100년 묶음으로 갈려서, 묶음에 없는 해에도 이름·기간·색이 남게 기억한다
  if (sel.startsWith('unit:')) {                     // 말판 부대 카드(R54). 블록을 누르면 battle.ts가 unit:<말판>:<부대>를 고른다
    const [, boardId, unitId] = sel.split(':');
    const b = boards.find(x => x.id === boardId); const phase = b ? phaseOf(b, store.get().phase) : null;
    const u = phase?.units.find(x => x.id === unitId) ?? b?.phases.flatMap(p => p.units).find(x => x.id === unitId);
    if (!b || !u) return null;
    const status = u.status === 'routed' ? ' · 패주' : u.status === 'destroyed' ? ' · 궤멸' : '';
    return (
      <Card padding={4} className="shell-right">
        <Heading level={2}>{u.label}</Heading>
        <Text size="sm" color="secondary">{ARM_KO[u.arm]} · {u.actor}{u.strength ? ` · ${u.strength.toLocaleString()}명` : ''}{status}</Text>
        {u.entity && <Button label="지휘관 보기" size="sm" variant="secondary" onClick={() => store.set({ sel: u.entity! })} />}
        <Text size="sm">{b.source}</Text>
        <Text size="sm" color="secondary">이 배치는 도식이지 측량이 아니다. 좌표는 사료의 서술을 통설대로 옮긴 것이다.</Text>
        <Button label="닫기" size="sm" variant="ghost" onClick={close} />
      </Card>
    );
  }

  // 나라(Cliopatria). 정본 객체와 이어진 나라는 그 설명을 보여 주고 건너갈 수 있다(data/overlays/polity-entity.json)
  if (sel.startsWith('territory:')) {
    const hit = territoryAt(d.territory.features as any, sel, year);
    if (hit) lastPolity.current[sel] = hit.p;
    const t = hit?.p ?? lastPolity.current[sel]; const name = t?.name ?? sel.split(':')[1];
    const actor = d.actors.find(a => a.id === t?.actor);
    const eid = polityEntity(name); const entity = eid ? graph?.nodes.get(eid) : undefined;
    return (
      <Shell kind="나라" glyph={name.slice(0, 1)} color={t?.color ?? actor?.color} name={name} onClose={close} desc={entity?.desc}
        when={t ? span(t.span_from ?? t.valid_from, t.span_to ?? t.valid_to - 1) : null}
        actions={<>{entity && <Button label="인물·관계 보기" size="sm" variant="secondary" onClick={() => store.set({ sel: entity.id })} />}{t?.wikidata && <Button label="Wikidata ↗" size="sm" variant="ghost" onClick={() => open(`https://www.wikidata.org/wiki/${t.wikidata}`, '_blank')} />}</>}>
        <dl className="ins-kv">
          {hit?.live ? <div><dt>{fmtYear(year)} 면적</dt><dd>{Math.round(t!.area / 1000).toLocaleString()}천 km²</dd></div> : <div><dt>{fmtYear(year)}</dt><dd>이 해의 영토 자료가 없다</dd></div>}
          {actor && actor.id !== '기타중립' && <div><dt>세력</dt><dd>{actor.label}</dd></div>}
          {t && <div><dt>출처</dt><dd>Cliopatria(Seshat){t.confidence ? ` · 신뢰도 ${t.confidence}` : ''}{t.fixes?.length ? ` · 손보정(${t.fixes.join(', ')})` : ''}</dd></div>}
        </dl>
        <Text size="sm" color="secondary">경계는 한 견해다.</Text>
      </Shell>
    );
  }
  // 속주·지역 면(정본 _routes의 Polygon)
  if (sel.startsWith('admin:')) {
    const a = d.admin_regions.features.find(f => f.properties.id === sel)?.properties;
    const name = a?.name_ko ?? sel.split(':').pop()!;
    // shortcut: 기간은 숨긴다. adapt.ts bc()가 「기원전 1세기」를 BC 1년으로 읽는다. 고치면 when을 되살린다.
    return (
      <Shell kind="속주·지역" glyph="▦" name={name} onClose={close}>
        <dl className="ins-kv"><div><dt>출처</dt><dd>정본 영역 도형 · 신뢰도 {a?.confidence ?? '미상'}</dd></div></dl>
      </Shell>
    );
  }
  // 주변 민족 면(교보재). 정본에 같은 이름의 장소·집단이 있을 때만 그 설명을 잇는다.
  if (sel.startsWith('people-area:')) {
    const name = sel.slice('people-area:'.length);
    const entity = graph?.nodes.get(`place:${name.replace(/\s+/g, '')}`) ?? graph?.nodes.get(`group:${name.replace(/\s+/g, '')}`);
    return (
      <Shell kind="민족·지역" glyph={name.slice(0, 1)} name={name} onClose={close} desc={entity?.desc}
        actions={entity ? <Button label="인물·관계 보기" size="sm" variant="secondary" onClick={() => store.set({ sel: entity.id })} /> : undefined}>
        <dl className="ins-kv"><div><dt>출처</dt><dd>교보재 · 대략의 범위</dd></div></dl>
      </Shell>
    );
  }
  // 원정로(movements). 경로 전체를 이어 고도 단면을 그린다.
  const mv = d.movements.features.find(f => f.properties.id === sel)?.properties;
  if (mv) {
    const geom = routeGeometry(d.movements.features, mv.route);
    const actor = d.actors.find(a => a.id === mv.actor);
    return (
      <Shell kind="원정로" glyph="➔" color={actor?.color} name={mv.name_ko ?? mv.route} onClose={close} when={span(mv.from_year ?? mv.valid_from, mv.to_year ?? mv.valid_from)}
        actions={mv.owner ? <Button label="주체 보기" size="sm" variant="secondary" onClick={() => store.set({ sel: mv.owner })} /> : undefined}>
        <dl className="ins-kv">
          {mv.label && <div><dt>구간</dt><dd>{mv.label}</dd></div>}
          {mv.owner && <div><dt>주체</dt><dd>{mv.owner.split(':')[1]}</dd></div>}
          <div><dt>출처</dt><dd>정본 경로 · 신뢰도 {mv.confidence ?? '미상'}</dd></div>
        </dl>
        <Profile base={base} routeId={mv.route} path={geom.path} />
      </Shell>
    );
  }
  // 지형지물(NE 폴리곤 = 이름, Pleiades 점 = pid)
  if (sel.startsWith('landmark:')) {
    const key = sel.slice('landmark:'.length);
    const lm = d.landmarks?.features.find(f => String(f.properties.pid) === key)?.properties;
    return (
      <Shell kind={`지형지물${lm?.kind_ko ? ` · ${lm.kind_ko}` : ''}`} glyph="▲" name={lm?.name ?? key} onClose={close} desc={lm?.desc}
        actions={lm?.uri ? <Button label={lm.src === 'ne' ? 'Wikidata ↗' : 'Pleiades ↗'} size="sm" variant="secondary" onClick={() => open(lm.uri, '_blank')} /> : undefined}>
        <dl className="ins-kv">
          {lm?.elev != null && <div><dt>고도</dt><dd>{lm.elev.toLocaleString()} m</dd></div>}
          {lm && <div><dt>좌표</dt><dd>{lm.precision === 'rough' ? '대략(범위의 중심점)' : '정밀'}</dd></div>}
          <div><dt>출처</dt><dd>{lm && lm.src !== 'ne' ? 'Pleiades' : 'Natural Earth'}</dd></div>
        </dl>
      </Shell>
    );
  }

  const node: GNode | undefined = graph?.nodes.get(sel);
  const feat = [...d.settlements.features, ...d.battles.features].find(f => f.properties.id === sel);
  const name = node?.name ?? feat?.properties.name_ko ?? sel.slice(sel.indexOf(':') + 1);
  const type = sel.split(':')[0];
  const ancient = feat?.properties.name_ancient ?? null;
  const yearLine = node?.type === 'person' && (node.born != null || node.died != null) ? `${node.born != null ? fmtYear(node.born) : '?'} – ${node.died != null ? fmtYear(node.died) : '?'}`
    : node?.year != null ? fmtYear(node.year) : feat?.properties.year != null ? fmtYear(feat.properties.year) : null;
  const state = node ? stateAt(node, year) : {};
  const stateRows = Object.entries(state).filter(([k, v]) => v != null && v !== '' && ATTR_LABEL[k]).slice(0, 6);
  const neighbors = graph ? neighborsOf(graph, sel, year) : [];
  const groups = GROUP_ORDER.map(g => [g, neighbors.filter(n => n.group === g)] as const).filter(([, l]) => l.length);
  const hidden = graph ? neighborsOf(graph, sel).length - neighbors.length : 0;
  const firstYear = graph ? Math.min(...neighborsOf(graph, sel).map(n => n.link.from_year ?? Infinity)) : null; // 빈 상태(DESIGN §4): 연도 밖 객체 → 첫 관계 연도로
  const path = graph && pathTo && pathTo !== sel ? shortestPath(graph, sel, pathTo, 6) : null; // F14
  const libHref = libraryObject(sel, name);
  const ringColor = d.actors.find(a => a.id === node?.faction)?.color ?? 'var(--color-border-emphasized)';
  const atYear = node?.type === 'person' ? peopleAtYear(year, { graph: graph ?? null, movements: d.movements.features, territory: d.territory.features }) : [];
  const here = atYear.find(p => p.id === sel);
  const withThem = here ? companionsOf(atYear, sel) : [];

  return (
    <Card padding={4} elevation="low" className="shell-inspector ins">
      <div className="ins-head">
        <Text size="sm" color="secondary">{PLACE_KO[feat?.properties.kind as string] ?? KIND_KO[type] ?? type}{ancient ? ` · ${ancient}` : ''}</Text>
        <IconButton label="닫기" size="sm" variant="ghost" icon={<span>✕</span>} onClick={close} />
      </div>
      <div className="ins-identity">
        <Portrait node={node} root={root} color={ringColor} />
        <div>
          <Heading level={2}>{name}</Heading>
          {yearLine && <div className="ins-year">{yearLine}</div>}
        </div>
      </div>
      <div className="ins-body">
      {graph && pathTo && pathTo !== sel && (
        <section className="ins-sec">
          <div className="ins-label">경로 → {graph.nodes.get(pathTo)?.name ?? pathTo}{path ? <span className="ins-muted"> · {path.length}단계</span> : null}</div>
          {path ? (
            <ol className="ins-path">
              {path.map((st, i) => (
                <li key={i} style={{ '--c': GROUP_COLOR[groupOf(st.rel)] } as React.CSSProperties} onMouseEnter={() => onHoverNeighbor(st.to)} onMouseLeave={() => onHoverNeighbor(null)} onClick={() => onLocate(st.to)}>
                  <span className="ins-rel-meta">{REL_LABEL[st.rel] ?? st.rel}{st.dir === 'in' ? ' ←' : ' →'}</span><span className="ins-rel-name">{graph.nodes.get(st.to)?.name ?? st.to}</span>
                </li>
              ))}
            </ol>
          ) : <div className="ins-empty"><Text size="sm" color="secondary">여섯 단계 안에 이어지지 않는다.</Text></div>}
          <div className="shell-actions"><Button label="다른 대상까지" size="sm" variant="ghost" onClick={onAskPath} /><Button label="지우기" size="sm" variant="ghost" onClick={onClearPath} /></div>
        </section>
      )}

      {here && (
        <section className="ins-sec">
          <div className="ins-label">그 해의 위치</div>
          <dl className="ins-kv">
            {here.placeName && <div><dt>장소</dt><dd>{here.placeName}</dd></div>}
            {here.polityName && <div><dt>소속</dt><dd>{here.polityName}</dd></div>}
            <div><dt>확인 방법</dt><dd>{here.via === 'located_in' ? '위치 관계' : here.via === 'movement' ? '이동 경로' : here.via === 'teaching' ? '교보재' : '관계'}</dd></div>
          </dl>
          {withThem.length > 0 && <Text size="sm" color="secondary">같이: {withThem.map(p => p.name).join(' · ')}</Text>}
        </section>
      )}
      {(() => { const scs = scenesOf?.(sel) ?? []; return scs.length > 0 && (
        <section className="ins-sec">
          <div className="ins-label">장면 {scs.length}</div>
          <div className="chip-row">{scs.map(sc => <button key={sc.id} type="button" className="chip" onClick={() => onScene?.(sc)} title={sc.group ?? ''}>{sc.title}<small>{fmtYear(sc.year)}</small></button>)}</div>
        </section>); })()}
      <div className="ins-badges">
        {node?.faction && <Badge label={node.faction} variant={'blue' as any} />}
        {node?.src && <Badge label={SRC_LABEL[node.src] ?? node.src} />}
        {node?.confidence && node.confidence !== 'high' && <Badge label={`신뢰도 ${node.confidence}`} />}
      </div>
      {stateRows.length > 0 && (
        <section className="ins-sec">
          <div className="ins-label">{fmtYear(year)}의 상태</div>
          <dl className="ins-kv">{stateRows.map(([k, v]) => <div key={k}><dt>{ATTR_LABEL[k]}</dt><dd>{attrVal(k, v)}</dd></div>)}</dl>
        </section>
      )}
      {node && <Text size="sm" className="ins-desc" color={node.desc ? undefined : 'secondary'}>{node.desc || NO_DESC}</Text>}
      {feat?.properties.name_modern && <Text size="sm" color="secondary">오늘의 {feat.properties.name_modern}</Text>}

      {graph && (groups.length > 0 ? (
        <section className="ins-sec">
          <div className="ins-label">관계 {neighbors.length}{hidden > 0 ? <span className="ins-muted"> · {fmtYear(year)} 이후 {hidden}</span> : null}</div>
          {groups.map(([g, list]) => (
            <Collapsible key={g} trigger={<span className="ins-group"><b>{GROUP_LABEL[g]}</b><span className="ins-count">{list.length}</span></span>} defaultIsOpen={g === 'hostile' || g === 'ally' || groups.length <= 2}>
              <ul className="ins-rel">
                {list.map((n: Neighbor, i) => (
                  <li key={i} onMouseEnter={() => onHoverNeighbor(n.node.id)} onMouseLeave={() => onHoverNeighbor(null)} onClick={() => onLocate(n.node.id)}>
                    <span className="ins-rel-name">{n.node.name}</span>
                    <span className="ins-rel-meta">{REL_LABEL[n.rel] ?? n.rel}{n.dir === 'in' ? ' ←' : ''}{n.link.from_year != null ? ` · ${fmtYear(n.link.from_year)}` : ''}{n.link.point != null ? ` · 포인트 ${pad(n.link.point)}` : ''}</span>
                  </li>
                ))}
              </ul>
            </Collapsible>
          ))}
        </section>
      ) : hidden > 0 ? (
        <div className="ins-empty"><Text size="sm" color="secondary">{fmtYear(year)}엔 아직 관계가 없다 — {fmtYear(firstYear!)}부터 {hidden}건.</Text><Button label={`${fmtYear(firstYear!)}로 이동`} size="sm" variant="secondary" onClick={() => store.set({ year: firstYear! })} /></div>
      ) : node ? <Text size="sm" color="secondary">연결된 관계가 없다 · 등장 포인트 {node.points.length}</Text> : null)}

      {node && node.points.length > 0 && (
        <section className="ins-sec">
          <div className="ins-label">등장 포인트</div>
          <div className="ins-chips">{node.points.map(p => <a key={p} href={libraryPoint(p, name)} target="_blank" rel="noreferrer">포인트 {pad(p)}</a>)}</div>
        </section>
      )}
      </div>
      <div className="shell-actions">
        <Button label="자료실에서 읽기" size="sm" variant="secondary" onClick={() => open(libHref)} />
        {node && <Button label="카드" size="sm" variant="ghost" onClick={async () => download(await renderCard(node, { year, state, stateLabels: ATTR_LABEL, neighbors, ringColor: d.actors.find(a => a.id === node.faction)?.color ?? '#8A8F98', root, dark, mapCanvas: getMapCanvas?.() }), `card_${name}_${fmtYear(year).replace(' ', '')}.png`)} />}
        {!pathTo && onAskPath && <Button label="경로" size="sm" variant="ghost" onClick={onAskPath} />}
        <Button label="링크 복사" size="sm" variant="ghost" onClick={() => navigator.clipboard?.writeText(location.href)} />
      </div>
    </Card>
  );
}
