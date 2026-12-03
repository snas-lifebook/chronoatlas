// 사두정치 도식 패널(포인트 20). 서방(왼쪽)·동방(오른쪽) 큰 원, 정제 = 꽉 찬 큰 원, 부제 = 테두리 + 옅은 채움 작은 원.
// 색은 사람이 아니라 자리에 준다(THEME §2). 같은 배치에서 이름만 바뀐다. 모델은 `p20panels.ts`.
import { tetrarchyAt, type TetData, type TetView } from '../p20panels';

const C = { west: '#2A6CB0', east: '#B5541C', new: '#1F8A70', ink: '#2B2721', ink2: '#6B6353', paper: '#EDEADF' };
const CX = { west: 470, east: 930 } as const;

type Props = { data: TetData | undefined; year: number; sel: string | null; onSelect: (id: string) => void; compact?: boolean };

export function Tetrarchy({ data, year, sel, onSelect, compact }: Props) {
  const v = tetrarchyAt(data, year);
  if (!v || !data) return null;
  const col = { ...C, ...data.colors };
  return compact ? <Strip v={v} col={col} sel={sel} onSelect={onSelect} /> : <Diagram v={v} col={col} sel={sel} onSelect={onSelect} />;
}

type Col = typeof C;
type Inner = { v: TetView; col: Col; sel: string | null; onSelect: (id: string) => void };

function Diagram({ v, col, sel, onSelect }: Inner) {
  const seat = (side: 'west' | 'east', rank: 'augustus' | 'caesar') => v.seats.find(s => s.side === side && s.rank === rank);
  const hit = (node?: string | null) => node ? { role: 'button' as const, tabIndex: 0, style: { cursor: 'pointer' }, onClick: () => onSelect(node), onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter') onSelect(node); } } : {};
  // 퇴위·빠진 사람은 두 원 바깥 기둥에: 서방 몫은 왼쪽, 동방 몫은 오른쪽. 자리표 글자와 겹치지 않는다.
  const colX = { west: 125, east: 1275 } as const;
  const extras = (side: 'west' | 'east') => {
    const gs = v.ghosts.filter(g => g.side === side).sort((a, b) => (a.kind === 'excluded' ? 0 : 1) - (b.kind === 'excluded' ? 0 : 1) || (a.name === '콘스탄티누스' ? -1 : 0) - (b.name === '콘스탄티누스' ? -1 : 0));
    return side === 'west' && v.newcomer ? [{ name: v.newcomer.name, kind: 'new' as const, note: '306 요크, 군대가 추대', node: v.newcomer.node }, ...gs.map(g => ({ ...g, node: undefined as string | undefined }))] : gs.map(g => ({ ...g, node: undefined as string | undefined }));
  };
  return (
    <svg className="p20-tet" viewBox="0 0 1400 640" role="img" aria-label={`사두정치 도식 · ${v.gen.label}`}>
      <text x="700" y="30" textAnchor="middle" className="t-gen" fill={col.ink2}>{v.gen.label}</text>
      <text x="700" y="630" textAnchor="middle" className="t-arrow" fill={col.ink}>↑ 부제 → 정제 (다음 순서)</text>
      {(['west', 'east'] as const).map(side => {
        const cx = CX[side], color = col[side];
        const aug = seat(side, 'augustus'), cae = seat(side, 'caesar');
        const dead = aug?.state === 'dead';
        return (
          <g key={side}>
            <circle cx={cx} cy={332} r={218} fill={color} fillOpacity={0.08} stroke={color} strokeWidth={2} />
            <text x={cx} y={112} textAnchor="middle" className="t-side" fill={color}>{side === 'west' ? '서방' : '동방'}</text>
            {aug && <g {...hit(aug.node)} className={sel && sel === aug.node ? 'is-sel' : undefined}>
              <circle cx={cx} cy={196} r={56} fill={dead ? col.ink2 : color} fillOpacity={dead ? 0.45 : 1} />
              <text x={cx} y={209} textAnchor="middle" className="t-rank" fill="#fff">정제</text>
              <text x={cx} y={296} textAnchor="middle" className="t-name" fill={dead ? col.ink2 : col.ink}>{aug.name}</text>
              <text x={cx} y={332} textAnchor="middle" className="t-cap" fill={col.ink2}>{dead ? '306 요크에서 사망' : aug.capital ?? ''}</text>
            </g>}
            <path d={`M${cx} 400 L${cx} 372`} stroke={col.ink} strokeWidth={3} fill="none" markerEnd="url(#p20-arrow)" />
            {cae && <g {...hit(cae.node)} className={sel && sel === cae.node ? 'is-sel' : undefined}>
              <circle cx={cx} cy={440} r={38} fill={color} fillOpacity={0.2} stroke={color} strokeWidth={3} />
              <text x={cx} y={450} textAnchor="middle" className="t-rank is-cae" fill={col.ink}>부제</text>
              <text x={cx} y={512} textAnchor="middle" className="t-name" fill={col.ink}>{cae.name}</text>
              <text x={cx} y={546} textAnchor="middle" className="t-cap" fill={col.ink2}>{cae.capital ?? ''}</text>
            </g>}
            {extras(side).map((g, i) => {
              const x = colX[side], y = 120 + i * 170, isNew = g.kind === 'new', ret = g.kind === 'retired';
              return <g key={g.name} {...hit(g.node)} className={g.node && sel === g.node ? 'is-sel' : undefined}>
                <circle cx={x} cy={y} r={isNew ? 46 : 30} fill={isNew ? col.new : ret ? col.ink2 : 'none'} fillOpacity={ret ? 0.35 : 1}
                        stroke={isNew ? 'none' : col.ink2} strokeWidth={2.5} strokeDasharray={g.kind === 'excluded' ? '5 5' : undefined} />
                <text x={x} y={y + 9} textAnchor="middle" className={isNew ? 't-rank is-cae' : 't-x'} fill={isNew ? '#fff' : col.ink2}>{isNew ? '새 황제' : ret ? '퇴위' : '✕'}</text>
                <text x={x} y={y + (isNew ? 82 : 66)} textAnchor="middle" className="t-ghost" fill={isNew ? col.new : col.ink}>{g.name}</text>
                {g.kind !== 'retired' && <text x={x} y={y + (isNew ? 108 : 92)} textAnchor="middle" className="t-note" fill={isNew ? col.new : col.ink2}>{isNew ? g.note : `${(g as { father?: string }).father ?? ''}의 아들`}</text>}
              </g>;
            })}
          </g>
        );
      })}
      <defs><marker id="p20-arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill={col.ink} /></marker></defs>
    </svg>
  );
}

/** 위쪽 출연진 띠. 서방 정제·부제, 동방 정제·부제 네 칸(THEME §3) */
function Strip({ v, col, sel, onSelect }: Inner) {
  const order: ['west' | 'east', 'augustus' | 'caesar'][] = [['west', 'augustus'], ['west', 'caesar'], ['east', 'augustus'], ['east', 'caesar']];
  return (
    <div className="p20-cast" aria-label={`출연진 · ${v.gen.label}`}>
      {order.map(([side, rank]) => {
        const s = v.seats.find(x => x.side === side && x.rank === rank); if (!s) return null;
        const color = col[side], big = rank === 'augustus', dead = s.state === 'dead';
        const style = big ? { background: dead ? col.ink2 : color, color: '#fff', borderColor: dead ? col.ink2 : color }
                          : { background: `${color}33`, color: col.ink, borderColor: color };
        const Tag = s.node ? 'button' : 'span';
        return <Tag key={`${side}${rank}`} className={`p20-chip${big ? ' is-aug' : ''}${sel === s.node ? ' is-sel' : ''}`} style={style}
                    {...(s.node ? { type: 'button' as const, onClick: () => onSelect(s.node!) } : {})}>
          <i>{big ? '정제' : '부제'}</i>{s.name}</Tag>;
      })}
      {v.newcomer && <button type="button" className="p20-chip is-aug" style={{ background: col.new, color: '#fff', borderColor: col.new }} onClick={() => onSelect(v.newcomer!.node)}><i>추대</i>{v.newcomer.name}</button>}
    </div>
  );
}
