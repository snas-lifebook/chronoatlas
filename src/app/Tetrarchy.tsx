// 사두정치 도식 패널(포인트 20). 서방(왼쪽)·동방(오른쪽) 큰 타원(먹빛 테두리뿐, 색은 사람이 낸다), 정제 = 큰 초상 + 굵은 테, 부제 = 작은 초상 + 가는 테 + 옅은 색 번짐.
// 색은 사람마다 하나(p1820-tetrarchy.json personColors, 2026-12-04 River). 정체는 이름 글자와 초상이 한 번 더 말한다. 모델은 `p20panels.ts`.
import { useEffect, useState } from 'react';
import { colorOfPerson, personColorMap, tetrarchyAt, type TetData, type TetView } from '../p20panels';

const C = { ink: '#2B2721', ink2: '#6B6353', paper: '#EDEADF', base: '#D9D4C3', sil: '#A59F8C' };
const CX = { west: 540, east: 1020 } as const;
const portraitUrl = (stem?: string) => (stem ? `${import.meta.env.BASE_URL}assets/portraits/${stem}.webp` : null);

type Props = { data: TetData | undefined; year: number; sel: string | null; onSelect: (id: string) => void; compact?: boolean };
type Mode = 'on' | 'retired' | 'excluded' | 'dead';
type Ctx = { colors: Record<string, string> | null; stems: Record<string, string>; sel: string | null; onSelect: (id: string) => void };

export function Tetrarchy({ data, year, sel, onSelect, compact }: Props) {
  const v = tetrarchyAt(data, year);
  if (!v || !data) return null;
  const ctx: Ctx = { colors: personColorMap(data), stems: data.portraits ?? {}, sel, onSelect };
  return compact ? <Strip v={v} ctx={ctx} /> : <Diagram v={v} ctx={ctx} />;
}

/** 파일이 올 때까지(또는 끝내 없을 때) 중립 실루엣이 자리를 지킨다. 깨진 그림 아이콘을 만들지 않으려고 미리 불러 본다. */
function useImage(src: string | null) {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    setOk(false); if (!src) return;
    let live = true; const im = new Image();
    im.onload = () => { if (live) setOk(true); }; im.src = src;
    return () => { live = false; };
  }, [src]);
  return ok;
}

/** 둥근 초상. 테는 사람 색. retired = 흑백 40%, excluded = 흑백 + 점선 테, dead = 흑백 60% */
function Face({ uid, cx, cy, r, src, color, ring, mode = 'on', tint }: { uid: string; cx: number; cy: number; r: number; src: string | null; color: string; ring: number; mode?: Mode; tint?: boolean }) {
  const ok = useImage(src);
  const grey = mode !== 'on', ringColor = grey ? C.ink2 : color;
  const op = mode === 'retired' ? 0.4 : mode === 'dead' ? 0.6 : 1;
  const clip = `p20c-${uid}`;
  return (
    <g>
      <defs><clipPath id={clip}><circle cx={cx} cy={cy} r={r} /></clipPath></defs>
      {tint && <circle cx={cx} cy={cy} r={r + 12} fill={color} fillOpacity={0.2} />}
      <circle cx={cx} cy={cy} r={r} fill={C.base} />
      <g clipPath={`url(#${clip})`}>
        <circle cx={cx} cy={cy - r * 0.16} r={r * 0.34} fill={C.sil} />
        <ellipse cx={cx} cy={cy + r * 0.78} rx={r * 0.66} ry={r * 0.52} fill={C.sil} />
        {ok && src && <image href={src} x={cx - r} y={cy - r} width={r * 2} height={r * 2} preserveAspectRatio="xMidYMid slice" opacity={op} style={grey ? { filter: 'grayscale(1)' } : undefined} />}
      </g>
      <circle className="ring" cx={cx} cy={cy} r={r} fill="none" stroke={ringColor} strokeWidth={ring} strokeDasharray={mode === 'excluded' ? '12 9' : undefined} />
    </g>
  );
}

function Diagram({ v, ctx }: { v: TetView; ctx: Ctx }) {
  const { colors, stems, sel, onSelect } = ctx;
  const seat = (side: 'west' | 'east', rank: 'augustus' | 'caesar') => v.seats.find(s => s.side === side && s.rank === rank);
  const hit = (node?: string | null) => node ? { role: 'button' as const, tabIndex: 0, style: { cursor: 'pointer' }, onClick: () => onSelect(node), onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter') onSelect(node); } } : {};
  const col = (name: string) => colorOfPerson(colors, name);
  // 퇴위·빠진 사람은 두 타원 바깥 기둥에: 서방 몫은 왼쪽, 동방 몫은 오른쪽
  const colX = { west: 150, east: 1410 } as const;
  const extras = (side: 'west' | 'east') => {
    const gs = v.ghosts.filter(g => g.side === side).sort((a, b) => (a.kind === 'excluded' ? 0 : 1) - (b.kind === 'excluded' ? 0 : 1) || (a.name === '콘스탄티누스' ? -1 : 0) - (b.name === '콘스탄티누스' ? -1 : 0));
    const base = gs.map(g => ({ name: g.name, kind: g.kind as 'retired' | 'excluded' | 'new', note: g.kind === 'retired' ? '퇴위' : `${g.father ?? ''}의 아들`, node: undefined as string | undefined }));
    return side === 'west' && v.newcomer ? [{ name: v.newcomer.name, kind: 'new' as const, note: '306 요크, 군대가 추대', node: v.newcomer.node }, ...base] : base;
  };
  return (
    <svg className="p20-tet" viewBox="0 0 1560 850" role="img" aria-label={`사두정치 도식 · ${v.gen.label}`}>
      <text x="780" y="42" textAnchor="middle" className="t-gen" fill={C.ink2}>{v.gen.label}</text>
      {(['west', 'east'] as const).map(side => {
        const cx = CX[side];
        const aug = seat(side, 'augustus'), cae = seat(side, 'caesar');
        const dead = aug?.state === 'dead';
        return (
          <g key={side}>
            <ellipse cx={cx} cy={440} rx={235} ry={385} fill="none" stroke={C.ink2} strokeWidth={2} />
            <text x={cx} y={118} textAnchor="middle" className="t-side" fill={C.ink}>{side === 'west' ? '서방' : '동방'}</text>
            {aug && <g {...hit(aug.node)} className={sel && sel === aug.node ? 'is-sel' : undefined}>
              <Face uid={`${side}-a`} cx={cx} cy={240} r={86} src={portraitUrl(stems[aug.name])} color={col(aug.name)} ring={6} mode={dead ? 'dead' : 'on'} />
              <text x={cx} y={385} textAnchor="middle" className="t-name" fill={C.ink}>{aug.name}</text>
              <text x={cx} y={414} textAnchor="middle" className="t-latin" fill={C.ink2}>{aug.latin ?? ''}</text>
              <text x={cx} y={450} textAnchor="middle" className="t-cap" fill={C.ink2}>{dead ? '정제 · 306 요크에서 사망' : ['정제', aug.capital].filter(Boolean).join(' · ')}</text>
            </g>}
            <path d={`M${cx} 528 L${cx} 478`} stroke={C.ink} strokeWidth={4} fill="none" markerEnd="url(#p20-arrow)" />
            {cae && <g {...hit(cae.node)} className={sel && sel === cae.node ? 'is-sel' : undefined}>
              <Face uid={`${side}-c`} cx={cx} cy={602} r={64} src={portraitUrl(stems[cae.name])} color={col(cae.name)} ring={3} tint />
              <text x={cx} y={716} textAnchor="middle" className="t-name is-cae" fill={C.ink}>{cae.name}</text>
              <text x={cx} y={744} textAnchor="middle" className="t-latin" fill={C.ink2}>{cae.latin ?? ''}</text>
              <text x={cx} y={778} textAnchor="middle" className="t-cap" fill={C.ink2}>{['부제', cae.capital].filter(Boolean).join(' · ')}</text>
            </g>}
            {(() => {
              let cur = 100;
              return extras(side).map(g => {
                const isNew = g.kind === 'new', ret = g.kind === 'retired', ex = g.kind === 'excluded';
                const r = isNew ? 70 : 50, cy = cur + r, x = colX[side], c = col(g.name);
                cur += isNew ? 282 : 215;
                const lines = isNew ? g.note.split(', ') : [g.note];
                return <g key={g.name} {...hit(g.node)} className={g.node && sel === g.node ? 'is-sel' : undefined}>
                  <Face uid={`${side}-${g.name}`} cx={x} cy={cy} r={r} src={portraitUrl(stems[g.name])} color={c} ring={isNew ? 6 : 3} mode={ret ? 'retired' : ex ? 'excluded' : 'on'} />
                  {ex && <g><circle cx={x + r * 0.72} cy={cy + r * 0.72} r={20} fill={C.paper} stroke={C.ink2} strokeWidth={3} /><text x={x + r * 0.72} y={cy + r * 0.72 + 9} textAnchor="middle" className="t-x" fill={C.ink2}>✕</text></g>}
                  {ret && <text x={x} y={cy + 10} textAnchor="middle" className="t-ret" fill={C.ink}>퇴위</text>}
                  <text x={x} y={cy + r + 44} textAnchor="middle" className="t-ghost" fill={isNew ? c : C.ink}>{g.name}</text>
                  {!ret && lines.map((ln, i) => <text key={i} x={x} y={cy + r + 76 + i * 28} textAnchor="middle" className="t-note" fill={isNew ? c : C.ink2}>{ln}</text>)}
                </g>;
              });
            })()}
            <text x={cx + 14} y={512} className="t-next" fill={C.ink2}>다음 순서</text>
          </g>
        );
      })}
      <defs><marker id="p20-arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill={C.ink} /></marker></defs>
    </svg>
  );
}

/** 위쪽 출연진 띠. 서방 정제·부제, 동방 정제·부제 네 칸. 칸마다 둥근 초상(테는 사람 색) + 이름 */
function Strip({ v, ctx }: { v: TetView; ctx: Ctx }) {
  const { colors, stems, sel, onSelect } = ctx;
  const order: ['west' | 'east', 'augustus' | 'caesar'][] = [['west', 'augustus'], ['west', 'caesar'], ['east', 'augustus'], ['east', 'caesar']];
  const chip = (key: string, name: string, big: boolean, node: string | null | undefined, tag: string, mode: Mode = 'on') => {
    const color = colorOfPerson(colors, name), size = big ? 64 : 50;
    const Tag = node ? 'button' : 'span';
    return <Tag key={key} className={`p20-chip${big ? ' is-aug' : ''}${node && sel === node ? ' is-sel' : ''}`} style={{ borderColor: color, background: big ? `${color}22` : 'transparent' }}
                {...(node ? { type: 'button' as const, onClick: () => onSelect(node) } : {})}>
      <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true"><Face uid={`s-${key}`} cx={50} cy={50} r={big ? 44 : 45} src={portraitUrl(stems[name])} color={color} ring={big ? 9 : 5} mode={mode} /></svg>
      <i>{tag}</i>{name}</Tag>;
  };
  return (
    <div className="p20-cast" aria-label={`출연진 · ${v.gen.label}`}>
      {order.map(([side, rank]) => { const s = v.seats.find(x => x.side === side && x.rank === rank); return s ? chip(`${side}${rank}`, s.name, rank === 'augustus', s.node, rank === 'augustus' ? '정제' : '부제', s.state === 'dead' ? 'dead' : 'on') : null; })}
      {v.newcomer && chip('new', v.newcomer.name, true, v.newcomer.node, '추대')}
    </div>
  );
}
