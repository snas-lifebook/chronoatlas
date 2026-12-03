// postbuild: dist/scenes.json 을 굽는다. 실행: node --experimental-strip-types scripts/gen-catalog.ts
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildCatalog } from './catalog.ts';

const root = join(import.meta.dirname, '..');
const scenes = buildCatalog(root);
writeFileSync(join(root, 'dist/scenes.json'), JSON.stringify({ generated: new Date().toISOString().slice(0, 10), count: scenes.length, scenes }, null, 1));
console.log(`scenes.json: ${scenes.length}장면, 이미지 ${scenes.filter(s => s.shot).length}장`);
