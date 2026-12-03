#!/usr/bin/env node
// 장면 id → public/shots/<id>.png (1920x1080, 지도만). 배포 후 https://…/chronoatlas/shots/<id>.png 로 열린다.
//   node scripts/shoot-scenes.mjs p1820-dyarchy-286 p1214-tetrarchy-303
//   node scripts/shoot-scenes.mjs --group 18·19·20        (group 이름에 들어 있는 글자로 고른다)
//   옵션: --hud(발표 HUD가 든 <id>-hud.png도) --out DIR --base URL(기본 로컬 4180) --opt(PNG 256색 압축, python3+Pillow)
// 지도만: 지도 캔버스를 직접 읽는다(preserveDrawingBuffer). HUD·인스펙터는 DOM이라 구조적으로 안 들어온다.
// 서버: dist를 /chronoatlas/ 로 서빙해야 한다. `bash scripts/serve.sh --no-ui` (dist/가 먼저 있어야 한다).
// 헤드리스 Chrome(swiftshader)을 직접 띄운다. 볼트에는 아무것도 안 쓴다.
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';

const ROOT = join(dirname(new URL(import.meta.url).pathname), '..');
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i < 0 ? d : argv[i + 1]; };
const flag = k => argv.includes(k);
const valued = new Set(['--group', '--out', '--base']);
const ids = argv.filter((a, i) => !a.startsWith('--') && !valued.has(argv[i - 1]));
const OUT = opt('--out', join(ROOT, 'public/shots'));
const BASE = opt('--base', 'http://127.0.0.1:4180/chronoatlas/');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9333, PROFILE = '/tmp/ca-shoot-profile';

const all = JSON.parse(readFileSync(join(ROOT, 'data/scenes/rome.json'), 'utf8'));
const group = opt('--group', null);
const want = [...ids, ...(group ? all.filter(s => s.group?.includes(group)).map(s => s.id) : [])];
const known = new Set(all.map(s => s.id));
const bad = want.filter(i => !known.has(i));
if (!want.length || bad.length) { console.error(bad.length ? `없는 장면 id: ${bad.join(', ')}` : '장면 id나 --group이 필요하다'); process.exit(1); }

mkdirSync(OUT, { recursive: true });
rmSync(PROFILE, { recursive: true, force: true });
const ch = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars', '--window-size=1920,1080', `--user-data-dir=${PROFILE}`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws;
try {
  let tabs;
  for (let i = 0; i < 30 && !tabs; i++) { await sleep(500); tabs = await fetch(`http://127.0.0.1:${PORT}/json`).then(r => r.json()).catch(() => null); }
  ws = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise(r => (ws.onopen = r));
  let n = 0; const pend = new Map();
  ws.onmessage = m => { const d = JSON.parse(m.data); pend.get(d.id)?.(d); pend.delete(d.id); };
  const send = (method, params = {}) => new Promise(r => { const i = ++n; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); }).then(d => d.result);
  const ev = async expr => (await send('Runtime.evaluate', { expression: expr, returnByValue: true })).result?.value;
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });

  const save = (name, b64) => { const f = join(OUT, name); writeFileSync(f, Buffer.from(b64, 'base64')); if (flag('--opt')) execFileSync('python3', ['-c', 'import sys;from PIL import Image;im=Image.open(sys.argv[1]).convert("RGB").quantize(256);im.save(sys.argv[1],optimize=True)', f]); return f; };
  for (const id of want) {
    await send('Page.navigate', { url: `${BASE}?scene=${encodeURIComponent(id)}&present=1&promo=0` });
    // 지도가 떠서 두 번 연달아 한가할 때까지(타일·영토 폴리곤). 최대 90초.
    let calm = 0;
    for (let t = 0; t < 180 && calm < 3; t++) {
      await sleep(500);
      const ok = await ev(`(()=>{const m=window.__ca?.map;return !!m&&m.loaded()&&!m.isMoving()&&m.areTilesLoaded()})()`);
      calm = ok ? calm + 1 : 0;
    }
    await sleep(1500);
    const url = await ev(`window.__ca?.map.getCanvas().toDataURL('image/png')`);
    if (!url) throw new Error(`${id}: 지도가 안 떴다(서버·BASE 확인: ${BASE})`);
    if (calm < 3) console.error(`경고: ${id} 지도가 끝까지 안 한가했다(그대로 찍었다)`);
    const f = save(`${id}.png`, url.split(',')[1]);
    if (flag('--hud')) save(`${id}-hud.png`, (await send('Page.captureScreenshot', { format: 'png' })).data);
    console.log('ok', f);
  }
} finally { ws?.close(); ch.kill(); }
