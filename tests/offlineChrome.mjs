import { spawn } from 'node:child_process';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';

export async function openChrome(root = fileURLToPath(new URL('../game/', import.meta.url)), extraFlags = []) {
  const types = { '.js':'text/javascript', '.css':'text/css', '.html':'text/html', '.webp':'image/webp', '.svg':'image/svg+xml' };
  const server = createServer(async (req,res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    const dest = resolve(root, '.' + (path === '/' ? '/index.html' : path));
    if (!dest.startsWith(resolve(root) + '/')) return res.writeHead(403).end();
    try {
      const data = await readFile(dest);
      res.writeHead(200, { 'Content-Type': types[extname(dest)] || 'application/octet-stream' }).end(data);
    } catch { res.writeHead(404).end(); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const profile = await mkdtemp(join(tmpdir(), 'apex-chrome-'));
  const binary = process.env.CHROME_BIN || (process.platform === 'darwin'
    ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
  const child = spawn(binary, ['--headless=new','--enable-webgl','--disable-background-networking','--disable-component-update',
    '--no-first-run','--no-default-browser-check','--window-size=1280,720','--force-device-scale-factor=1',
    '--remote-debugging-port=0','--user-data-dir=' + profile, ...extraFlags, 'about:blank'], {stdio:'ignore'});
  let socket;
  async function close() {
    socket?.close();
    if (child.exitCode === null && !child.signalCode && child.pid) {
      const ended = once(child,'exit'); child.kill(); await ended;
    }
    server.closeAllConnections(); server.close();
    await rm(profile, {recursive:true, force:true, maxRetries:5, retryDelay:150});
  }
  try {
    let port;
    for (let i = 0; i < 150 && !port; i++) {
      await delay(80);
      port = (await readFile(join(profile,'DevToolsActivePort'),'utf8').catch(()=> '')).split('\n')[0];
    }
    const targets = await fetch('http://127.0.0.1:' + port + '/json/list').then(r=>r.json());
    socket = new WebSocket(targets.find(t=>t.type === 'page').webSocketDebuggerUrl);
    await once(socket,'open');
    const pending = new Map(), errors = [], external = [];
    let serial = 0;
    function send(method, params = {}) {
      const id = ++serial;
      return new Promise((resolve,reject) => {
        pending.set(id,{resolve,reject}); socket.send(JSON.stringify({id,method,params}));
      });
    }
    socket.addEventListener('message', ({data}) => {
      const {id,result,error,method,params:p} = JSON.parse(data);
      if (id && pending.has(id)) {
        const job = pending.get(id); pending.delete(id);
        if (error) job.reject(new Error(error.message)); else job.resolve(result);
      }
      if (method === 'Runtime.exceptionThrown') errors.push(p.exceptionDetails.exception?.description || p.exceptionDetails.text);
      if (method === 'Runtime.consoleAPICalled' && p.type === 'error') errors.push(p.args.map(a=>a.value || a.description).join(' '));
      if (method === 'Log.entryAdded' && p.entry.level === 'error') errors.push(p.entry.text);
      if (method === 'Fetch.requestPaused') {
        const url = new URL(p.request.url);
        if (url.origin === origin || ['data:','blob:','about:'].includes(url.protocol)) send('Fetch.continueRequest',{requestId:p.requestId});
        else { external.push(url.href); send('Fetch.failRequest',{requestId:p.requestId,errorReason:'BlockedByClient'}); }
      }
    });
    async function evaluate(expression) {
      const r = await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true});
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    }
    await Promise.all(['Page','Runtime','Log','Fetch'].map(d=>send(d+'.enable')));
    await send('Emulation.setDeviceMetricsOverride',{width:1280,height:720,screenWidth:1280,screenHeight:720,deviceScaleFactor:1,mobile:false});
    async function waitFor(expression,timeout=15000) {
      const start=Date.now();
      while (Date.now()-start<timeout) { if(await evaluate(expression)) return; if(errors.length) throw new Error(errors.join('\n')); await delay(50); }
      throw new Error('Timed out waiting for ' + expression);
    }
    async function key(code,down) {
      const key = code.startsWith('Key') ? code.slice(3).toLowerCase() : code === 'Space' ? ' ' : code.replace(/Left$/,'');
      await send('Input.dispatchKeyEvent',{type:down?'keyDown':'keyUp',code,key,windowsVirtualKeyCode:code.startsWith('Key')?code.charCodeAt(3):0});
    }
    return {origin,send,evaluate,waitFor,key,errors,external,close,
      navigate: (path='/')=>send('Page.navigate',{url:origin+path}),
      async capture(quality=92) {
        const {data}=await send('Page.captureScreenshot',{format:'jpeg',quality,fromSurface:true});
        return Buffer.from(data,'base64');
      }
    };
  } catch(error) { await close(); throw error; }
}
