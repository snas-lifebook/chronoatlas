// scripts/check-license-leak.mjs: 「번들은 PD·CC BY만」 헌법 8 게이트 (2026-12-13 River 결정).
// ODbL·GPL·CC BY-SA 출처(AWMC·DARE 지명·historical-basemaps)는 data/external/crosscheck/ 에서 대조 검수에만 쓴다.
// public/ 의 텍스트 데이터에 그 출처 표지가 하나라도 있으면 실패한다. validate에서 돈다.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TEXT = new Set(['.json', '.geojson', '.csv']);   // 데이터만. .md는 정책 문장이 출처 이름을 말하므로 뺀다
// 표지: 출처 이름 + 대조 전용 폴더 이름. 새 대조 소스를 받으면 여기에 한 줄 더한다.
const BANNED = /historical[-_ ]?basemaps|aourednik|\bawmc\b|\bcawm\b|\bDARE\b|data\/external\/crosscheck|crosscheck-only/i;

let scanned = 0; const hits = [];
(function walk(dir) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    const st = statSync(p);
    if (st.isDirectory()) { walk(p); continue; }
    if (!TEXT.has(extname(n).toLowerCase())) continue;
    scanned++;
    const m = readFileSync(p, 'utf8').match(BANNED);
    if (m) hits.push(`${p.slice(ROOT.length + 1)}  「${m[0]}」`);
  }
})(join(ROOT, 'public'));

if (hits.length) { console.error(`번들 금지 출처 표지 ${hits.length}건 (헌법 8: ODbL·GPL·CC BY-SA는 참조만):\n` + hits.slice(0, 20).join('\n')); process.exit(1); }
console.log(`license-leak ok (${scanned} files)`);
