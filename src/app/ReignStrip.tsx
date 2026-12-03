// 황제 재위 띠(포인트 20). 로마·서방·동방 세 줄, 253~324. 정제는 굵은 막대, 부제는 가는 막대, 새 질서는 청록, 빠진 사람은 회색 점선.
// 막대를 누르면 그 사람이 선택되고(노드가 있을 때), 빈 곳을 누르면 연도가 바뀐다. 모델은 `p20panels.ts`.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { layoutLane, markAt, REIGN_AXIS, type ReignData } from '../p20panels';

const C = { west: '#2A6CB0', east: '#B5541C', new: '#1F8A70', ink: '#2B2721', ink2: '#6B6353', paper: '#EDEADF' };
const [A0, A1] = REIGN_AXIS;

type Props = { data: ReignData | undefined; year: number; sel: string | null; slide: boolean; onYear: (y: number) => void; onSelect: (id: string) => void };

export function ReignStrip({ data, year, sel, slide, onYear, onSelect }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(() => innerWidth);
  useEffect(() => { const f = () => setW(innerWidth); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  const font = slide ? 22 : 14, rowH = slide ? 32 : 21, labelW = slide ? 118 : 70, pad = slide ? 24 : 16;
  const ppy = (w - pad * 2 - labelW) / (A1 - A0);
  const lanes = useMemo(() => (data?.lanes ?? []).map(l => ({ lane: l, ...layoutLane((data?.rows ?? []).filter(r => r.lane === l.id), ppy, font * 0.95) })), [data, ppy, font]);
  const marks = data?.marks ?? [];
  const axisH = slide ? 2 * 26 + 4 : 2 * 19 + 4;
  const total = lanes.reduce((n, l) => n + l.tracks, 0) * rowH + lanes.length * 8 + axisH + 14;
  // 아래 장면 넘김 단추가 띠 위로 올라서도록 높이를 알린다(CSS 변수)
  useLayoutEffect(() => { if (slide) return; document.documentElement.style.setProperty('--strip-h', `${Math.round(total)}px`); return () => { document.documentElement.style.removeProperty('--strip-h'); }; }, [total, slide]);
  if (!data) return null;
  if (slide) return <Compact data={data} year={year} sel={sel} onYear={onYear} onSelect={onSelect} w={w} />;
  const x = (y: number) => `${((y - A0) / (A1 - A0)) * 100}%`;
  const pick = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    onYear(Math.max(A0, Math.min(A1, Math.round(A0 + ((e.clientX - r.left) / r.width) * (A1 - A0)))));
  };
  const now = markAt(marks, year);
  let top = axisH;
  return (
    <div ref={ref} className={`p20-reign${slide ? ' is-slide' : ''}`} style={{ height: total, ['--row' as string]: `${rowH}px`, ['--fs' as string]: `${font}px`, ['--lw' as string]: `${labelW}px`, ['--pad' as string]: `${pad}px` }} aria-label="황제 재위 띠">
      <div className="pr-plot" onClick={pick}>
        {/* 마크: 두 줄로 엇갈려 겹치지 않게 */}
        {marks.map((m, i) => (
          <div key={m.year} className={`pr-mark${now?.year === m.year ? ' is-now' : ''}`} style={{ left: x(m.year), top: 0, bottom: 0 }}>
            <span style={{ top: (i % 2) * (slide ? 26 : 19), ...(m.year > 310 ? { left: 'auto', right: 4 } : {}) }}>{m.year} {m.label}</span>
          </div>
        ))}
        {lanes.map(({ lane, bars, tracks }) => {
          const y0 = top; top += tracks * rowH + 8;
          return (
            <div key={lane.id} className="pr-lane" style={{ top: y0, height: tracks * rowH }}>
              <b className="pr-lane-k">{lane.label}</b>
              {bars.map(b => {
                const color = lane.id === 'rome' ? C.ink2 : C[lane.id as 'west' | 'east'];
                return (
                  <div key={b.name + b.from} className="pr-bar" style={{ left: x(b.from), width: `calc(${x(b.to)} - ${x(b.from)})`, top: b.track * rowH }}>
                    <button type="button" className={`pr-name${sel && sel === b.node ? ' is-sel' : ''}`} disabled={!b.node} onClick={e => { e.stopPropagation(); if (b.node) onSelect(b.node); }}>{b.name}</button>
                    {b.segs.map((s, i) => {
                      const c = s.rank === 'new' ? C.new : s.rank === 'excluded' ? C.ink2 : color;
                      const thick = s.rank === 'augustus' || s.rank === 'new';
                      const st: React.CSSProperties = { left: `${((s.from - b.from) / (b.to - b.from)) * 100}%`, width: `${((s.to - s.from) / (b.to - b.from)) * 100}%`, height: thick ? (slide ? 9 : 6) : (slide ? 4 : 3) };
                      if (s.rank === 'excluded') Object.assign(st, { background: 'none', border: `2px dotted ${C.ink2}`, boxSizing: 'border-box', height: slide ? 9 : 6 });
                      else st.background = c;
                      return <i key={i} className={`pr-seg is-${s.rank}`} style={st} />;
                    })}
                  </div>
                );
              })}
            </div>
          );
        })}
        <div className="pr-now" style={{ left: x(Math.max(A0, Math.min(A1, year))) }}><span>{year}</span></div>
      </div>
    </div>
  );
}

/** 슬라이드용 압축 띠(≤160px): 줄마다 한 행, 겹치는 막대는 행 안에서 층으로 나눈다. 이름은 막대가 넓을 때만 안에, 나머지는 마우스를 올리면(title)·누르면 */
function Compact({ data, year, sel, onYear, onSelect, w }: Omit<Props, 'slide' | 'data'> & { data: ReignData; w: number }) {
  const slice = 17, lw = 118, pad = 24, font = 15;
  const ppy = (w - pad * 2 - lw) / (A1 - A0);
  const lanes = data.lanes.map(l => ({ lane: l, ...layoutLane(data.rows.filter(r => r.lane === l.id), ppy, 0) }));
  const marksH = 20, gap = 3;
  const total = lanes.reduce((n, l) => n + l.tracks * slice + gap, 0) + marksH + 4;
  useLayoutEffect(() => { document.documentElement.style.setProperty('--strip-h', `${total}px`); return () => { document.documentElement.style.removeProperty('--strip-h'); }; }, [total]);
  const x = (y: number) => `${((y - A0) / (A1 - A0)) * 100}%`;
  let top = marksH;
  return (
    <div className="p20-reign is-slide is-compact" style={{ height: total, ['--lw' as string]: `${lw}px`, ['--pad' as string]: `${pad}px`, ['--fs' as string]: `${font}px` }} aria-label="황제 재위 띠">
      <div className="pr-plot" onClick={e => { const r = e.currentTarget.getBoundingClientRect(); onYear(Math.max(A0, Math.min(A1, Math.round(A0 + ((e.clientX - r.left) / r.width) * (A1 - A0))))); }}>
        {data.marks.map((m, i) => {
          const flip = i < data.marks.length - 1 && data.marks[i + 1].year - m.year <= 3;   // 바로 뒤에 마크가 붙으면 이 마크는 눈금 왼쪽에 단다
          return <div key={m.year} className="pr-mark" style={{ left: x(m.year), top: 0, bottom: 0 }} title={`${m.year} ${m.label}`}>
            <span style={flip ? { left: 'auto', right: 4 } : m.year > 310 ? { left: 'auto', right: 4 } : undefined}>{m.year}</span></div>;
        })}
        {lanes.map(({ lane, bars, tracks }) => {
          const y0 = top; top += tracks * slice + gap;
          return <div key={lane.id} className="pr-lane" style={{ top: y0, height: tracks * slice }}>
            <b className="pr-lane-k" style={{ lineHeight: `${slice}px` }}>{lane.label}</b>
            {bars.map(b => {
              const color = lane.id === 'rome' ? C.ink2 : C[lane.id as 'west' | 'east'];
              const main = [...b.segs].sort((p, q) => (q.to - q.from) - (p.to - p.from))[0];   // 이름은 가장 긴 구간에
              return b.segs.map((sg, i) => {
                const aug = sg.rank === 'augustus' || sg.rank === 'new', ex = sg.rank === 'excluded';
                const c = sg.rank === 'new' ? C.new : color;
                const fits = sg === main && (sg.to - sg.from) * ppy >= b.name.length * font * 0.95 + 8;
                const st: React.CSSProperties = { left: x(sg.from), width: `calc(${x(sg.to)} - ${x(sg.from)} - 1px)`, top: b.track * slice + 1, height: slice - 2,
                  background: ex ? 'none' : aug ? c : `${c}33`, border: ex ? `2px dotted ${C.ink2}` : `2px solid ${c}`, color: aug ? '#fff' : C.ink };
                return <button type="button" key={b.name + i} className={`pr-cb${sel && sel === b.node ? ' is-sel' : ''}`} style={st} disabled={!b.node}
                  title={`${b.name} ${sg.from}~${sg.to}${aug ? '' : ' (부제·빠진 사람)'}`} onClick={e => { e.stopPropagation(); if (b.node) onSelect(b.node); }}>{fits ? b.name : ''}</button>;
              });
            })}
          </div>;
        })}
        <div className="pr-now" style={{ left: x(Math.max(A0, Math.min(A1, year))) }}><span>{year}</span></div>
      </div>
    </div>
  );
}
