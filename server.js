// 手机传文件：局域网极简上传服务器，固定落盘 D:\手机传文件
import { createServer } from 'node:http'
import heicConvert from 'heic-convert'
import { createWriteStream, existsSync, mkdirSync, readdirSync, statSync, createReadStream, unlinkSync } from 'node:fs'
import { join, basename, extname } from 'node:path'
import { networkInterfaces } from 'node:os'
import { homedir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'

const DIR = process.env.PHONE_DIR || 'D:\\手机传文件'
const PREFERRED_PORT = Number(process.env.PHONE_PORT || 8080)
const DESKTOP = join(homedir(), 'Desktop')
const QR_PATH = join(DESKTOP, '手机传文件-扫码上传.png')
const URL_PATH = join(DESKTOP, '手机传文件-打开网页.url')

mkdirSync(DIR, { recursive: true })
mkdirSync(DESKTOP, { recursive: true })

function pickLanIp() {
  const ifs = networkInterfaces()
  const candidates = []
  for (const [name, addrs] of Object.entries(ifs)) {
    for (const a of addrs || []) {
      if (a.family !== 'IPv4' || a.internal) continue
      candidates.push({ name, address: a.address })
    }
  }
  const score = ({ name, address }) => {
    if (/vEthernet|WSL|Default Switch/i.test(name)) return 99
    if (/ZeroTier|Tailscale|VPN/i.test(name)) return 90
    if (/WLAN|Wi-Fi|无线|以太网|Ethernet/i.test(name)) return 1
    return 50
  }
  candidates.sort((a, b) => score(a) - score(b))
  return candidates[0]?.address || '127.0.0.1'
}

function safeName(raw) {
  const name = basename(String(raw || 'file')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') || 'file'
  if (existsSync(join(DIR, name))) {
    const ext = extname(name), stem = name.slice(0, name.length - ext.length)
    for (let i = 1; ; i++) {
      const cand = `${stem} (${i})${ext}`
      if (!existsSync(join(DIR, cand))) return cand
    }
  }
  return name
}

function parseMultipart(body, boundary) {
  const files = []
  const sep = Buffer.from('--' + boundary)
  const parts = []
  let idx = body.indexOf(sep)
  while (idx >= 0) {
    const next = body.indexOf(sep, idx + sep.length)
    if (next < 0) break
    parts.push(body.subarray(idx + sep.length, next))
    idx = next
  }
  for (const part of parts) {
    if (part.length < 4) continue
    const headEnd = part.indexOf(Buffer.from('\r\n\r\n'))
    if (headEnd < 0) continue
    const head = part.subarray(0, headEnd).toString('utf8')
    let data = part.subarray(headEnd + 4)
    if (data.subarray(-2).equals(Buffer.from('\r\n'))) data = data.subarray(0, -2)
    const m = head.match(/name="([^"]+)"(?:; filename="([^"]*)")?/)
    if (!m || !m[2]) continue
    files.push({ field: m[1], filename: m[2], data })
  }
  return files
}

function listFiles() {
  return readdirSync(DIR, { withFileTypes: true })
    .filter(d => d.isFile() && !d.name.startsWith('.'))
    .map(d => {
      const p = join(DIR, d.name)
      const s = statSync(p)
      return { name: d.name, size: s.size, mtime: s.mtimeMs }
    })
    .sort((a, b) => b.mtime - a.mtime)
}

const PAGE = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>手机传文件</title>
<style>
body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#0b0e11;color:#e6edf3;margin:0;padding:20px;max-width:640px;margin:auto}
h1{font-size:24px} .sub{color:#8b949e;margin-top:-8px}
button{width:100%;padding:16px;font-size:18px;border:0;border-radius:12px;margin:10px 0;cursor:pointer}
#pick{background:#238636;color:#fff} #send{background:#1f6feb;color:#fff}
#send:disabled{background:#30363d;color:#8b949e}
#status{margin:12px 0;min-height:24px;white-space:pre-wrap}
li{margin:8px 0} a{color:#58a6ff} .size{color:#8b949e;font-size:14px}
.bar{height:10px;background:#30363d;border-radius:5px;overflow:hidden;margin:8px 0}
.bar>div{height:100%;background:#238636;width:0%}
.gallery{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:8px;list-style:none;padding:0;margin:10px 0}
.thumb{cursor:pointer;border:1px solid #30363d;border-radius:8px;overflow:hidden;background:#161b22}
.thumb img{width:100%;aspect-ratio:1;object-fit:cover;display:block}
.thumb .cap{padding:6px;font-size:12px;color:#c9d1d9;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.thumb .cap span{color:#8b949e}
.tabs{display:flex;gap:8px}.tabs button{flex:1;padding:10px;font-size:15px;background:#21262d;color:#e6edf3}
.tabs button.on{background:#1f6feb;color:#fff}
#lightbox{position:fixed;inset:0;background:rgba(0,0,0,.92);display:none;align-items:center;justify-content:center;z-index:99;padding:16px}
#lightbox img{max-width:95vw;max-height:88vh;object-fit:contain}
#lightbox .lbname{position:absolute;bottom:16px;left:0;right:0;text-align:center;color:#e6edf3;font-size:14px}
.row{display:flex;align-items:center;gap:8px;margin:8px 0}
.row a{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.row button{width:auto;padding:8px 12px;margin:0;background:#da3633;color:#fff;font-size:14px}
</style></head><body>
<h1>📁 手机传文件</h1><p class="sub">文件直接存到电脑 <b>D:\\手机传文件</b>，同 Wi-Fi 即可。</p>
<input type="file" id="files" multiple hidden>
<button id="pick">📂 选择文件 / 拍照</button>
<div id="sel" class="sub"></div>
<button id="send" disabled>⬆ 发送</button>
<div class="bar"><div id="barfill"></div></div>
<div id="status"></div>
<h2>电脑文件夹里的文件（放进来，刷新即可下载）</h2>
<button id="refresh">🔄 刷新列表</button>
<div class="tabs"><button data-filter="all" class="on">全部</button><button data-filter="image">🖼 图片预览</button><button data-filter="other">其他文件</button></div>
<ul id="gallery" class="gallery"></ul>
<ul id="list"></ul>
<div id="lightbox"><img id="lbimg" alt=""><p class="lbname" id="lbname"></p></div>
<script>
const $=id=>document.getElementById(id); let files=[];
let allFiles=[], filter='all';
const IMG=/\.(jpe?g|png|gif|webp|bmp|avif|svg|heic|heif)$/i;
const fmt=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(1)+' MB';
$('pick').onclick=()=>$('files').click();
$('files').onchange=e=>{files=[...e.target.files];$('sel').textContent=files.length?('已选 '+files.length+' 个：'+files.map(f=>f.name).join('、')):'';$('send').disabled=!files.length;$('status').textContent='';};
function render(){const imgs=allFiles.filter(f=>IMG.test(f.name)), others=allFiles.filter(f=>!IMG.test(f.name));
 const showImg=filter!=='other', showOther=filter!=='image';
 $('gallery').style.display=showImg?'grid':'none'; $('list').style.display=showOther?'block':'none';
 $('gallery').innerHTML=imgs.map(f=>'<li class="thumb" data-name="'+encodeURIComponent(f.name)+'"><img loading="lazy" src="/preview?name='+encodeURIComponent(f.name)+'" alt=""><div class="cap">'+f.name+' <span>'+fmt(f.size)+'</span></div></li>').join('');
 $('list').innerHTML=others.map(f=>'<li class="row"><a href="/download?name='+encodeURIComponent(f.name)+'">'+f.name+'</a> <span class="size">'+fmt(f.size)+'</span><button data-del="'+encodeURIComponent(f.name)+'">删除</button></li>').join('')||'<li class="sub">没有其他文件</li>';
 if(!imgs.length&&showImg) $('gallery').innerHTML='<li class="sub" style="grid-column:1/-1">还没有图片</li>';
 document.querySelectorAll('.thumb').forEach(t=>t.onclick=()=>{$('lbimg').src='/preview?name='+t.dataset.name;$('lbname').textContent=decodeURIComponent(t.dataset.name);$('lightbox').style.display='flex';});
 document.querySelectorAll('[data-del]').forEach(b=>b.onclick=async()=>{if(!confirm('删除 '+decodeURIComponent(b.dataset.del)+' ？'))return;await fetch('/delete?name='+b.dataset.del,{method:'DELETE'});refresh();});
}
$('lightbox').onclick=()=>$('lightbox').style.display='none';
document.querySelectorAll('.tabs button').forEach(b=>b.onclick=()=>{document.querySelectorAll('.tabs button').forEach(x=>x.classList.remove('on'));b.classList.add('on');filter=b.dataset.filter;render();});
async function refresh(){const r=await fetch('/list');allFiles=await r.json();render();}
$('refresh').onclick=refresh;
$('send').onclick=async()=>{if(!files.length){$('status').textContent='⚠️ 先点「选择文件」选好文件，再点发送';return;}
 $('send').disabled=true;$('status').textContent='正在发送…';
 const fd=new FormData();files.forEach(f=>fd.append('files',f,f.name));
 const xhr=new XMLHttpRequest();xhr.open('POST','/upload');
 xhr.upload.onprogress=e=>{if(e.lengthComputable)$('barfill').style.width=(e.loaded/e.total*100)+'%';};
 xhr.onload=()=>{try{const d=JSON.parse(xhr.responseText);$('status').textContent='✅ 已传 '+d.saved.length+' 个到 D:\\\\手机传文件：\\n'+d.saved.join('\\n');}catch{$('status').textContent='❌ 服务器返回异常';}$('barfill').style.width='0%';files=[];$('sel').textContent='';$('files').value='';$('send').disabled=true;refresh();};
 xhr.onerror=()=>{$('status').textContent='❌ 网络错误：手机和电脑是否在同一 Wi-Fi？服务器是否已启动？';$('send').disabled=false;};
 xhr.send(fd);};
refresh();
</script></body></html>`

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  if (req.method === 'GET' && url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
    return res.end(PAGE)
  }
  if (req.method === 'GET' && url.pathname === '/list') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
    return res.end(JSON.stringify(listFiles()))
  }
  if (req.method === 'GET' && url.pathname === '/download') {
    const name = safeNameForDownload(url.searchParams.get('name') || '')
    if (!name || !existsSync(join(DIR, name))) { res.writeHead(404); return res.end('not found') }
    const s = statSync(join(DIR, name))
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`, 'Content-Length': s.size })
    return createReadStream(join(DIR, name)).pipe(res)
  }
  if (req.method === 'GET' && url.pathname === '/preview') {
    const name = safeNameForDownload(url.searchParams.get('name') || '')
    const ext = name.split('.').pop().toLowerCase()
    if (!existsSync(join(DIR, name))) { res.writeHead(404); return res.end('not found') }
    // HEIC/HEIF: 浏览器原生看不了，服务端转 JPEG 并缓存到 DIR/.preview/
    if (ext === 'heic' || ext === 'heif') {
      try {
        const src = statSync(join(DIR, name))
        const cacheDir = join(DIR, '.preview')
        mkdirSync(cacheDir, { recursive: true })
        const cacheFile = join(cacheDir, `${name}.${src.mtimeMs}.${src.size}.jpg`)
        if (!existsSync(cacheFile)) {
          const { readFileSync, writeFileSync, unlinkSync } = await import('node:fs')
          const jpeg = await heicConvert({ buffer: readFileSync(join(DIR, name)), format: 'JPEG', quality: 0.85 })
          writeFileSync(cacheFile, jpeg)
          for (const old of readdirSync(cacheDir)) if (old.startsWith(name + '.') && old !== `${name}.${src.mtimeMs}.${src.size}.jpg`) unlinkSync(join(cacheDir, old))
        }
        const s = statSync(cacheFile)
        res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Disposition': 'inline', 'Content-Length': s.size, 'Cache-Control': 'no-cache' })
        return createReadStream(cacheFile).pipe(res)
      } catch { res.writeHead(404); return res.end('heic preview failed') }
    }
    const mime = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif', svg: 'image/svg+xml' }[ext]
    if (!mime) { res.writeHead(404); return res.end('not found') }
    const s = statSync(join(DIR, name))
    res.writeHead(200, { 'Content-Type': mime, 'Content-Disposition': 'inline', 'Content-Length': s.size, 'Cache-Control': 'no-cache' })
    return createReadStream(join(DIR, name)).pipe(res)
  }
  if (req.method === 'DELETE' && url.pathname === '/delete') {
    const name = safeNameForDownload(url.searchParams.get('name') || '')
    if (name && existsSync(join(DIR, name))) unlinkSync(join(DIR, name))
    res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{"ok":true}')
  }
  if (req.method === 'POST' && url.pathname === '/upload') {
    const m = (req.headers['content-type'] || '').match(/boundary=([^;]+)/)
    if (!m) { res.writeHead(400); return res.end('no boundary') }
    const chunks = []
    req.on('data', c => chunks.push(c))
    req.on('end', () => {
      const saved = []
      for (const f of parseMultipart(Buffer.concat(chunks), m[1].trim())) {
        const name = safeName(f.filename)
        createWriteStream(join(DIR, name)).end(f.data)
        saved.push(name)
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ saved }))
    })
    return
  }
  res.writeHead(404); res.end('not found')
})

function safeNameForDownload(name) {
  const n = basename(String(name)).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
  return n && n !== '.' && n !== '..' ? n : ''
}

async function freePort(port) {
  return new Promise(resolve => {
    const probe = createServer()
    probe.once('error', () => resolve(port + 1))
    probe.listen(port, '0.0.0.0', () => probe.close(() => resolve(port)))
  })
}

const port = await freePort(PREFERRED_PORT)
await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '0.0.0.0', resolve) })
const ip = pickLanIp()
const uploadUrl = `http://${ip}:${port}/`
console.log(`手机传文件已启动: ${uploadUrl}  ->  ${DIR}`)
try {
  const QRCode = (await import('qrcode')).default
  await QRCode.toFile(QR_PATH, uploadUrl, { width: 640, margin: 2 })
  requireFsWrite(URL_PATH, `[InternetShortcut]\nURL=${uploadUrl}\nIconFile=${QR_PATH}\n`)
  console.log(`二维码: ${QR_PATH}`)
} catch (e) { console.log('二维码生成失败:', e.message) }

// 桌面壁纸二合一：后台重贴右上角二维码（失败不影响上传）
import('node:child_process').then(({ spawn }) => {
  const script = join(import.meta.dirname, 'make_wallpaper.py')
  if (!existsSync(script)) return
  const child = spawn('python', [script], { detached: true, stdio: 'ignore', windowsHide: true })
  child.unref()
  console.log('壁纸二维码已刷新（后台）')
})

function requireFsWrite(path, text) {
  // 延迟 require 风格写文件，避免顶部 import 循环
  import('node:fs').then(fs => fs.writeFileSync(path, text, 'utf8'))
}
