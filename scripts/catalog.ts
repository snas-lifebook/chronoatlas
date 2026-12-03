// 장면 카탈로그: data/scenes/rome.json(+ pack-scene-text.json 문장)에서 계산한다. 손으로 쓴 사본이 아니다(CONSTITUTION 10-1).
// 빌드 후처리(gen-catalog.ts → dist/scenes.json)와 MCP(list_scenes·scene_url)가 같이 쓴다.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export const SITE = 'https://snas-lifebook.github.io/chronoatlas/';
const read = (p: string) => JSON.parse(readFileSync(p, 'utf8'));

export function buildCatalog(root: string, site = SITE) {
  const scenes: any[] = read(join(root, 'data/scenes/rome.json'));
  const text: Record<string, any> = read(join(root, 'data/overlays/pack-scene-text.json')).scenes ?? {};
  return scenes.map(s => {
    const t = text[s.id] ?? {};
    const q = `scene=${encodeURIComponent(s.id)}&present=1&promo=0`;
    return {
      id: s.id, group: s.group ?? null, title: s.title, year: s.year, to: s.to ?? null,
      center: s.center ?? null, zoom: s.zoom ?? null, note: s.note ?? t.note ?? null,
      event_ko: t.event_ko ?? null, look_for: t.look_for ?? null,
      url: `${site}?${q}`, slideUrl: `${site}?${q}&slide=1`,
      shot: existsSync(join(root, 'public/shots', `${s.id}.png`)) ? `${site}shots/${s.id}.png` : null,
    };
  });
}

/** 장면 주소에 덮어쓸 값을 얹는다. 지정한 것만 붙고, 나머지는 장면값이 이긴다. */
export function sceneUrl(root: string, id: string, o: { y?: number; c?: [number, number]; z?: number; hud?: string; slide?: boolean } = {}, site = SITE) {
  const s = buildCatalog(root, site).find(x => x.id === id);
  if (!s) return { error: `없는 장면 id: ${id}. list_scenes로 찾으세요.` };
  const q = new URLSearchParams({ scene: id, present: '1', promo: '0' });
  if (o.y != null) q.set('y', String(o.y));
  if (o.c) q.set('c', o.c.join(','));
  if (o.z != null) q.set('z', String(o.z));
  if (o.hud) q.set('hud', o.hud);
  if (o.slide) q.set('slide', '1');
  return { id, url: `${site}?${q}`, shot: s.shot };
}
