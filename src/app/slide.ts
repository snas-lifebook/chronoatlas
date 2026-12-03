// 슬라이드 모드(?slide=1): 지도 글자를 키운다. scripts/shoot-pack.py PREP와 같은 방식(지도 스타일 속성만 곱한다, 앱 소스는 그대로).
// 곱을 정점의 출력 쪽에 넣어야 한다: zoom 표현식은 최상위 interpolate/step의 입력으로만 허용돼 통째로 감싸면 거부된다.
import type { Map as MLMap } from 'maplibre-gl';

type Expr = unknown;
export const mul = (e: Expr, k: number): Expr => {
  if (typeof e === 'number') return e * k;
  if (!Array.isArray(e)) return e;
  if (e[0] === 'interpolate') { const o = e.slice(); for (let i = 4; i < o.length; i += 2) o[i] = mul(o[i], k); return o; }
  if (e[0] === 'step') { const o = e.slice(); for (let i = 2; i < o.length; i += 2) o[i] = mul(o[i], k); return o; }
  return ['*', k, e];
};

/** 심볼 레이어의 text-size·halo를 k배 하고, 스킨 전환 등으로 스타일이 다시 서면 새 층에도 건다. 반환값은 원래대로 돌리는 함수. */
export function keepSlideScale(map: MLMap, k: number, halo = 1.3): () => void {
  const orig = new Map<string, { ts: Expr; hw: Expr }>(); const scaled = new Map<string, string>();
  let busy = false;   // setLayoutProperty가 styledata를 다시 부른다
  const apply = () => {
    if (busy) return; busy = true;
    try { run(); } finally { busy = false; }
  };
  const run = () => {
    const style = map.getStyle(); if (!style) return;
    for (const l of style.layers) {
      if (l.type !== 'symbol') continue;
      try {
        const ts = map.getLayoutProperty(l.id, 'text-size'); if (ts == null) continue;
        if (scaled.get(l.id) === JSON.stringify(ts)) continue;   // 이미 키운 값
        const hw = map.getPaintProperty(l.id, 'text-halo-width');
        orig.set(l.id, { ts, hw });
        const nts = mul(ts, k);
        map.setLayoutProperty(l.id, 'text-size', nts as never);
        if (hw != null) map.setPaintProperty(l.id, 'text-halo-width', mul(hw, halo) as never);
        scaled.set(l.id, JSON.stringify(map.getLayoutProperty(l.id, 'text-size')));
      } catch { /* 층이 사라지는 순간 */ }
    }
  };
  map.on('idle', apply); map.on('styledata', apply); apply();
  return () => {
    map.off('idle', apply); map.off('styledata', apply);
    for (const [id, o] of orig) { try { map.setLayoutProperty(id, 'text-size', o.ts as never); if (o.hw != null) map.setPaintProperty(id, 'text-halo-width', o.hw as never); } catch { /* 없는 층 */ } }
  };
}
