// 完整流程验证：file:// 下点进游戏，检查建筑背景图与弟子头像是否真实加载
const { spawn } = require('child_process');
const http = require('http');

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const URL = 'file:///C:/Users/dz/WorkBuddy/2026-12-08-11-16-21/xianxia-sect-game/dist/index.html#/';
const PORT = 9445;

const proc = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  '--allow-file-access-from-files',
  `--remote-debugging-port=${PORT}`,
  '--window-size=1280,800',
  URL,
], { stdio: 'ignore' });

const getJson = (path) => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port: PORT, path }, (res) => {
    let d = ''; res.on('data', (c) => d += c);
    res.on('end', () => { try { resolve(JSON.parse(d)); } catch (e) { reject(e); } });
  }).on('error', reject);
});

async function waitFor(fn, timeout = 25000) {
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
    const mid = ++id; pending.set(mid, resolve);
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    return r.result?.result?.value;
  };

  await new Promise((r) => ws.addEventListener('open', r));
  await send('Runtime.enable');
  await new Promise((r) => setTimeout(r, 3000));

  // 1) 点击「开辟新宗」
  await evalJs(`
    (() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const b = btns.find(x => x.innerText.includes('开辟新宗'));
      if (b) b.click();
      return !!b;
    })()
  `);
  await new Promise((r) => setTimeout(r, 800));

  // 2) 填名字并点「立即开辟」
  const created = await evalJs(`
    (() => {
      const input = document.querySelector('input[type=text]');
      if (input) {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(input, '验证宗');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const btns = Array.from(document.querySelectorAll('button'));
      const ok = btns.find(x => x.innerText.trim() === '立即开辟');
      if (ok) ok.click();
      return { hasInput: !!input, hasOk: !!ok };
    })()
  `);
  console.log('创建流程:', JSON.stringify(created));

  await new Promise((r) => setTimeout(r, 4000));

  // 3) 检查游戏内资源加载
  const report = await evalJs(`
    (() => {
      const root = document.getElementById('root');
      const imgs = Array.from(document.querySelectorAll('img'));
      const imgReport = imgs.map(i => i.currentSrc || i.src);
      const failed = imgs.filter(i => !(i.complete && i.naturalWidth > 0)).map(i => i.currentSrc || i.src);
      const bgs = [];
      document.querySelectorAll('*').forEach(el => {
        const bg = getComputedStyle(el).backgroundImage;
        if (bg && bg !== 'none' && bg.includes('url(')) bgs.push(bg);
      });
      // 检查所有背景图对应文件是否可达（用 fetch 探针）
      return JSON.stringify({
        inGame: !!document.querySelector('.mountain-scene-inner') || (root && root.innerText.includes('灵石')),
        textHead: root ? root.innerText.slice(0, 100).replace(/\\n+/g, ' | ') : '',
        imgCount: imgs.length,
        imgFailedCount: failed.length,
        imgFailedSample: failed.slice(0, 5),
        bgCount: bgs.length,
        bgSample: bgs.slice(0, 5),
      });
    })()
  `);
  console.log('游戏内资源:', report);

  ws.close(); proc.kill(); process.exit(0);
})().catch((e) => { console.error('ERR', e.message); proc.kill(); process.exit(1); });
