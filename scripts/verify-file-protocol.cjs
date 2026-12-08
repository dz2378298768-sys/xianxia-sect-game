// 用 CDP 打开 file:// 产物，检查背景图与 <img> 是否真实加载成功
const { spawn } = require('child_process');
const http = require('http');

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const URL = 'file:///C:/Users/dz/WorkBuddy/2026-12-08-11-16-21/xianxia-sect-game/dist/index.html#/';
const PORT = 9444;

const proc = spawn(CHROME, [
  '--headless=new',
  '--disable-gpu',
  '--no-sandbox',
  '--allow-file-access-from-files',
  `--remote-debugging-port=${PORT}`,
  '--window-size=1280,800',
  URL,
], { stdio: 'ignore' });

function getJson(path) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: PORT, path }, (res) => {
      let d = '';
      res.on('data', (c) => d += c);
      res.on('end', () => { try { resolve(JSON.parse(d)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}

async function waitFor(fn, timeout = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try { const r = await fn(); if (r) return r; } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error('timeout');
}

(async () => {
  const target = await waitFor(async () => {
    const list = await getJson('/json/list');
    return list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
  });

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  });
  const send = (method, params) => new Promise((resolve) => {
    const mid = ++id;
    pending.set(mid, resolve);
    ws.send(JSON.stringify({ id: mid, method, params }));
  });

  await new Promise((r) => ws.addEventListener('open', r));
  await send('Runtime.enable');
  await new Promise((r) => setTimeout(r, 3500));

  const expr = `
    (() => {
      const root = document.getElementById('root');
      const imgs = Array.from(document.querySelectorAll('img'));
      const imgReport = imgs.map(i => ({ src: i.currentSrc || i.src, ok: i.complete && i.naturalWidth > 0, w: i.naturalWidth }));
      const bgs = [];
      document.querySelectorAll('*').forEach(el => {
        const bg = getComputedStyle(el).backgroundImage;
        if (bg && bg !== 'none' && bg.includes('url(')) bgs.push(bg);
      });
      return JSON.stringify({
        rootChildren: root ? root.children.length : 0,
        imgCount: imgs.length,
        imgLoaded: imgReport.filter(i => i.ok).length,
        imgFailed: imgReport.filter(i => !i.ok).map(i => i.src),
        bgCount: bgs.length,
        bgs: bgs.slice(0, 8),
        text: root ? root.innerText.slice(0, 120) : ''
      });
    })()
  `;
  const res = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
  console.log(res.result?.result?.value || JSON.stringify(res));

  ws.close();
  proc.kill();
  process.exit(0);
})().catch((e) => { console.error('ERR', e.message); proc.kill(); process.exit(1); });
