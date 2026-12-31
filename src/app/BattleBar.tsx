// src/app/BattleBar.tsx: 전투 재생 바(OVERHAUL §3.6, R54). 재생·이전·다음·페이즈 슬라이더·병종 범례·캡션 띠·인용 카드. 말판이 있을 때만 App이 띄운다.
// 그림은 map/battle.ts가 그리고 여기는 그 컨트롤러의 t를 비출 뿐이다. 정수 페이즈로 옮길 때만 상태(URL의 bt)에 적는다:
// 소수 t를 상태에 적으면 엔진이 setBoard로 정수에 되돌려 놓아 드래그와 싸운다.
import { useEffect, useMemo, useState } from 'react';
import { Button, Card } from '@astryxdesign/core';
import type { Engine } from '../map/engine';
import type { Store } from '../state';
import { ARM_KO, type Arm, type BoardData, type BoardQuote, type Frame } from '../board';

function ArmGlyph({ arm }: { arm: Arm }) {
  if (arm === 'infantry') return (
    <svg viewBox="0 0 18 18" width="14" height="14" aria-hidden="true">
      <line x1="3" y1="15" x2="15" y2="3" stroke="currentColor" strokeWidth="1.4" />
      <line x1="15" y1="15" x2="3" y2="3" stroke="currentColor" strokeWidth="1.4" />
      <rect x="5" y="3.5" width="8" height="11" rx="1.5" fill="var(--color-background-surface)" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="9" cy="9" r="1.4" fill="currentColor" />
    </svg>
  );
  if (arm === 'cavalry') return (
    <svg viewBox="0 0 18 18" width="14" height="14" aria-hidden="true">
      <circle cx="9" cy="9" r="6.5" fill="var(--color-background-surface)" stroke="currentColor" strokeWidth="1.5" />
      <line x1="4.5" y1="13.5" x2="13.5" y2="4.5" stroke="currentColor" strokeWidth="1.6" />
      <polygon points="13.8,4.2 9.4,5 13,8.6" fill="currentColor" />
    </svg>
  );
  if (arm === 'light') return (
    <svg viewBox="0 0 18 18" width="14" height="14" aria-hidden="true">
      <line x1="3.5" y1="14.5" x2="14" y2="4" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2 1.2" />
      <line x1="14.5" y1="14.5" x2="4" y2="4" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2 1.2" />
      <circle cx="9" cy="10" r="2.6" fill="var(--color-background-surface)" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
  if (arm === 'elephant') return (
    <svg viewBox="0 0 18 18" width="14" height="14" aria-hidden="true">
      <ellipse cx="9" cy="10" rx="4.2" ry="5.5" fill="currentColor" opacity="0.75" />
      <ellipse cx="4" cy="7.5" rx="2" ry="2.8" fill="currentColor" opacity="0.6" />
      <ellipse cx="14" cy="7.5" rx="2" ry="2.8" fill="currentColor" opacity="0.6" />
      <path d="M8,6 L8.5,1.8 L9.5,1.8 L10,6" fill="currentColor" />
      <rect x="6.6" y="8" width="4.8" height="4.2" rx="0.8" fill="var(--color-background-surface)" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
  if (arm === 'fleet') return (
    <svg viewBox="0 0 18 18" width="14" height="14" aria-hidden="true">
      <line x1="2" y1="7" x2="16" y2="7" stroke="currentColor" strokeWidth="1" opacity="0.7" />
      <line x1="2" y1="10" x2="16" y2="10" stroke="currentColor" strokeWidth="1" opacity="0.7" />
      <line x1="2.5" y1="13" x2="15.5" y2="13" stroke="currentColor" strokeWidth="1" opacity="0.7" />
      <path d="M9,1.8 L11.8,6.5 L11.2,14.5 L9,16 L6.8,14.5 L6.2,6.5 Z" fill="var(--color-background-surface)" stroke="currentColor" strokeWidth="1.5" />
      <polygon points="9,1 10.6,4.5 7.4,4.5" fill="currentColor" />
    </svg>
  );
  return (
    <svg viewBox="0 0 18 18" width="14" height="14" aria-hidden="true">
      <circle cx="9" cy="9" r="6.5" fill="currentColor" />
      <circle cx="9" cy="9" r="4.8" fill="none" stroke="var(--color-background-surface)" strokeWidth="1.2" />
      <polygon points="9,4.8 10.3,8 13.6,8.3 11,10.3 11.8,13.5 9,11.8 6.2,13.5 7,10.3 4.4,8.3 7.7,8" fill="var(--color-background-surface)" />
    </svg>
  );
}

export function BattleBar({ engine, store, board }: { engine: Engine; store: Store; board: BoardData }) {
  const [t, setT] = useState(0); const [frame, setFrame] = useState<Frame | null>(null);
  const [playing, setPlaying] = useState(false); const [quote, setQuote] = useState<BoardQuote | null>(null);
  const armsPresent = useMemo(() => {
    const order: Arm[] = ['command', 'infantry', 'cavalry', 'light', 'elephant', 'fleet'];
    const found = new Set<Arm>();
    for (const p of board.phases) for (const u of p.units) found.add(u.arm);
    return order.filter(a => found.has(a));
  }, [board]);
  const hasFleet = armsPresent.includes('fleet');
  const hasStatus = useMemo(() => {
    const st = new Set<string>();
    for (const p of board.phases) for (const u of p.units) if (u.status && u.status !== 'active') st.add(u.status);
    return st;
  }, [board]);
  useEffect(() => {
    let offs: (() => unknown)[] = [];                 // onBattle은 콜백의 반환값을 버린다. 프레임 구독 해제는 여기서 쥔다
    const off = engine.onBattle(b => {
      offs.forEach(f => f());
      offs = [b.onFrame((tt, f) => { setT(tt); setFrame(f); setPlaying(b.playing()); }), b.onQuote(setQuote)];
      setFrame(b.frame()); setT(b.t()); setPlaying(b.playing());
    });
    return () => { off(); offs.forEach(f => f()); };
  }, [engine, board.id]);
  const b = engine.battle(); if (!b) return null;
  const n = board.phases.length, i = Math.min(n - 1, frame?.at ?? Math.floor(t)), end = t >= n - 1;
  const go = (v: number) => { b.seek(v); if (Number.isInteger(v) && store.get().phase !== v) store.set({ phase: v }); };
  return (
    <>
      {quote && <div className="bt-quote" role="status"><p>{quote.text}</p><footer>{quote.who} · {quote.cite}</footer></div>}
      <div className="bt-caption" data-map-cover aria-live="polite">
        <div className="bt-caption-head"><b>{i + 1} / {n} · {board.phases[i].title}</b><span>{frame?.cite}</span></div>
        <p>{frame?.caption ?? board.phases[i].note ?? board.title}</p>
      </div>
      <Card padding={3} elevation="low" className="shell-board">
        <div className="bd-title">{board.title}</div>
        <div className="bt-controls">
          <Button label={playing ? '정지' : end ? '처음부터' : '재생'} size="sm" onClick={() => (playing ? b.pause() : b.play())} />
          <Button label="이전" size="sm" variant="ghost" isDisabled={t <= 0} onClick={() => go(Math.max(0, Math.ceil(t) - 1))} />
          <Button label="다음" size="sm" variant="ghost" isDisabled={end} onClick={() => go(Math.min(n - 1, Math.floor(t) + 1))} />
          <span className="bt-count">{i + 1} / {n}</span>
        </div>
        <input type="range" className="bd-slider" min={0} max={n - 1} step={0.01} value={t} aria-label="페이즈"
          onChange={e => go(Number(e.currentTarget.value))} />
        <div className="bt-legend" aria-label="병종 범례">
          {armsPresent.map(a => (
            <span key={a} className="bt-leg-item"><ArmGlyph arm={a} />{ARM_KO[a]}</span>
          ))}
          {hasStatus.has('routed') && <span className="bt-leg-item is-dim">{hasFleet ? '돛·도주' : '점선·패주'}</span>}
          {hasStatus.has('destroyed') && <span className="bt-leg-item is-dim">{hasFleet ? 'X·격침' : 'X·궤멸'}</span>}
        </div>
        <div className="bd-source">{board.source}</div>
      </Card>
    </>
  );
}
