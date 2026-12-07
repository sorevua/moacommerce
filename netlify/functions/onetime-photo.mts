// 임시 (2026-12-07): 행운 상품 쿠팡 대표사진 교체 — 실제 사진 중 고른 컷을 정사각형으로 자르고 밝기·색감만 보정한다 (AI 생성 아님). 끝나면 지운다.
import { getStore } from "@netlify/blobs"
import { getProduct, updateProductContent } from "./_lib/coupang.mts"
import { luckyProducts } from "./_lib/luckyfresh.mts"
const J = (x: any) => new Response(JSON.stringify(x), { headers: { "content-type": "application/json; charset=utf-8" } })
const H = (x: string) => new Response(x, { headers: { "content-type": "text/html; charset=utf-8" } })
const pub = () => getStore({ name: "public-images", consistency: "strong" })
const SKIPN = /고구마|제주담은/
async function driveList(id: string) {
  const r = await fetch(`https://drive.google.com/embeddedfolderview?id=${id}#list`, { headers: { "accept-language": "ko" } })
  const html = await r.text()
  const files = [...html.matchAll(/\/file\/d\/([\w-]+)\/[^"]*"[\s\S]*?flip-entry-title">([^<]+)</g)].map((m) => ({ id: m[1], name: m[2].normalize("NFC") })).filter((f) => /\.(png|jpe?g|webp)$/i.test(f.name))
  const folders = [...html.matchAll(/\/drive\/folders\/([\w-]+)"[\s\S]*?flip-entry-title">([^<]+)</g)].map((m) => ({ id: m[1], name: m[2].normalize("NFC") }))
  return { files, folders }
}
async function allFiles(link: string) {
  const id = (String(link).match(/folders\/([\w-]+)/) || [])[1]
  if (!id) return []
  const top = await driveList(id)
  const out = top.files.map((f) => ({ ...f, dir: "" }))
  for (const fo of top.folders.slice(0, 6)) { const s = await driveList(fo.id); out.push(...s.files.map((f) => ({ ...f, dir: fo.name }))) }
  return out
}
const img = (fid: string, w: number) => `/.netlify/images?url=${encodeURIComponent(`https://lh3.googleusercontent.com/d/${fid}=s0`)}&w=${w}&fm=jpg&q=80`
function curMain(p: any) {
  const im = (p.items?.[0]?.images || []).find((x: any) => x.imageType === "REPRESENTATION") || {}
  if (/^https?:/.test(im.vendorPath || "")) return im.vendorPath
  return im.cdnPath ? `https://thumbnail.coupangcdn.com/thumbnails/remote/300x300ex/image/${im.cdnPath}` : ""
}
async function units() {
  const st = getStore({ name: "admin-settings", consistency: "strong" })
  const reg: any = (await st.get("lucky-reg", { type: "json" })) || { done: {} }
  const pl: any[] = (await luckyProducts(false)).data?.products || []
  const out: any[] = []
  for (const [id, d] of Object.entries<any>(reg.done || {})) {
    if (!d?.ok) continue
    const p = pl.find((x) => x.id === id)
    if (!p || SKIPN.test(String(p.name))) continue
    const parts = d.parts && Object.keys(d.parts).length ? Object.entries<any>(d.parts) : [["", d.sellerProductId]]
    for (const [sfx, spid] of parts) out.push({ id, name: p.name, sfx, spid: String(spid), folder: p.photoDriveLink })
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}
async function handle(req: Request): Promise<Response> {
  const u = new URL(req.url)
  const tok = Netlify.env.get("PHOTO_TOKEN") || ""
  if (!tok || u.searchParams.get("t") !== tok) return new Response("no", { status: 404 })
  const a = u.searchParams.get("a")
  try {
    if (a === "list") return J((await units()).map((x, i) => `${i}|${x.spid}|${x.name}${x.sfx ? " [" + x.sfx + "]" : ""}`))
    if (a === "pick") {
      // 후보 사진 보기: from, n
      const all = await units(), from = Number(u.searchParams.get("from") || 0), n = Number(u.searchParams.get("n") || 4)
      let h = `<meta charset=utf-8><style>body{font:13px sans-serif;margin:6px}h3{margin:8px 0 2px}.r{display:flex;flex-wrap:wrap;gap:4px}.c{width:150px;text-align:center}.c img{width:150px;height:150px;object-fit:cover;display:block}.cur{outline:3px solid red}</style>`
      for (let i = from; i < Math.min(all.length, from + n); i++) {
        const x = all[i]
        let cm = ""; try { cm = curMain(await getProduct(x.spid)) } catch {}
        const fs = (await allFiles(x.folder)).slice(0, 14)
        h += `<h3>#${i} ${x.name} ${x.sfx} (${x.spid})</h3><div class=r><div class="c cur"><img src="${cm}">현재</div>`
        fs.forEach((f, k) => { h += `<div class=c><img loading=eager src="${img(f.id, 300)}">${k}: ${f.name.slice(0, 18)}</div>` })
        h += `</div>`
      }
      return H(h)
    }
    if (a === "fid") {
      // 고른 번호 → 파일 id
      const all = await units(), i = Number(u.searchParams.get("i")), k = Number(u.searchParams.get("k"))
      const fs = (await allFiles(all[i].folder)).slice(0, 14)
      return J({ spid: all[i].spid, fid: fs[k]?.id, name: fs[k]?.name })
    }
    if (a === "edit") {
      // specs = spid~fid~fx~fy~zoom;...  (fx,fy: 0~1 중심, zoom 1=꽉 채움 최소) save=1 이면 저장까지
      const specs = String(u.searchParams.get("specs") || "").split(";").filter(Boolean).map((s) => { const [spid, fid, fx, fy, z] = s.split("~"); return { spid, fid, fx: Number(fx || 0.5), fy: Number(fy || 0.5), z: Number(z || 1) } })
      const save = u.searchParams.get("save") === "1"
      const h = `<meta charset=utf-8><style>body{font:12px sans-serif;margin:4px}.w{display:inline-block;margin:3px;text-align:center}canvas{width:240px;height:240px;display:block}</style><div id=o></div><pre id=s></pre>
<script>
const specs=${JSON.stringify(specs)},save=${save},T=${JSON.stringify(tok)};
const src=f=>${JSON.stringify("/.netlify/images?url=")}+encodeURIComponent("https://lh3.googleusercontent.com/d/"+f+"=s0")+"&w=1600&fm=jpg&q=92";
function load(u){return new Promise((r,j)=>{const i=new Image();i.onload=()=>r(i);i.onerror=j;i.src=u})}
(async()=>{for(const s of specs){const d=document.createElement('div');d.className='w';o.appendChild(d);
try{const im=await load(src(s.fid));const c=document.createElement('canvas');c.width=1000;c.height=1000;const x=c.getContext('2d');
const side=Math.min(im.width,im.height)/Math.max(1,s.z);let sx=im.width*s.fx-side/2,sy=im.height*s.fy-side/2;sx=Math.max(0,Math.min(im.width-side,sx));sy=Math.max(0,Math.min(im.height-side,sy));
x.filter='brightness(1.07) contrast(1.1) saturate(1.28)';x.drawImage(im,sx,sy,side,side,0,0,1000,1000);x.filter='none';
x.globalCompositeOperation='soft-light';x.fillStyle='rgba(255,170,90,0.10)';x.fillRect(0,0,1000,1000);x.globalCompositeOperation='source-over';
d.appendChild(c);d.appendChild(document.createTextNode(s.spid));
if(save){const b=await new Promise(r=>c.toBlob(r,'image/jpeg',0.9));const r=await fetch('?t='+T+'&a=save&spid='+s.spid,{method:'POST',body:b});s_=await r.text();document.getElementById('s').textContent+=s.spid+' '+s_+'\\n'}}
catch(e){d.textContent=s.spid+' 실패 '+e}}document.getElementById('s').textContent+='DONE'})();
</script>`
      return H(h)
    }
    if (a === "auto") {
      // 실제 썸네일 사진의 흰 배경만 걷어내고(과일은 그대로) 직접 그린 배경 위에 올린다. A: 밝은 스튜디오, B: 나무 테이블
      const all = await units()
      const pickIdx: number[] = u.searchParams.get("idx") ? String(u.searchParams.get("idx")).split(",").map(Number) : Array.from({ length: Math.min(all.length, Number(u.searchParams.get("from") || 0) + Number(u.searchParams.get("n") || 8)) - Number(u.searchParams.get("from") || 0) }, (_, k) => k + Number(u.searchParams.get("from") || 0))
      const styleOf: Record<string, string> = Object.fromEntries(String(u.searchParams.get("st") || "").split(",").filter(Boolean).map((x) => x.split(":")))
      const save = u.searchParams.get("save") === "1"
      const rows: any[] = []
      for (const i of pickIdx) {
        const x = all[i]; if (!x) continue
        let cm = ""; if (!save) { try { cm = curMain(await getProduct(x.spid)) } catch {} }
        const fs = await allFiles(x.folder)
        const k = Number(u.searchParams.get("k" + i) ?? -1)
        const f = (k >= 0 ? fs[k] : null) || fs.find((f) => /썸네일|대표|메인/.test(f.name)) || fs.find((f) => !/상세|인증/.test(f.name))
        rows.push({ i, spid: x.spid, name: `${x.name} ${x.sfx}`, cm, fid: f?.id || "", st: styleOf[String(i)] || "" })
      }
      const h = `<meta charset=utf-8><style>body{font:12px sans-serif;margin:4px}.r{display:flex;gap:6px;align-items:flex-start;margin-bottom:6px}.r img,.r canvas{width:200px;height:200px;display:block;border:1px solid #ddd}b{display:block;width:110px}</style><div id=o></div><pre id=log></pre>
<script>
const rows=${JSON.stringify(rows)},save=${save},T=${JSON.stringify(tok)};
const src=f=>"/.netlify/images?url="+encodeURIComponent("https://lh3.googleusercontent.com/d/"+f+"=s0")+"&w=1200&fm=png";
function load(u){return new Promise((r,j)=>{const i=new Image();i.onload=()=>r(i);i.onerror=()=>j('load');i.src=u})}
function rnd(s){return()=>{s=(s*16807)%2147483647;return s/2147483647}}
function box(m,W,r){const o=new Float32Array(W*W),t=new Float32Array(W*W);for(let y=0;y<W;y++){let s=0;for(let x=-r;x<W;x++){if(x+r<W)s+=m[y*W+x+r];if(x-r-1>=0)s-=m[y*W+x-r-1];if(x>=0)t[y*W+x]=s}}for(let x=0;x<W;x++){let s=0;for(let y=-r;y<W;y++){if(y+r<W)s+=t[(y+r)*W+x];if(y-r-1>=0)s-=t[(y-r-1)*W+x];if(y>=0)o[y*W+x]=s}}return o}
function cut(im){const W=1000,c=document.createElement('canvas');c.width=W;c.height=W;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,W,W);
const sc=Math.min(W/im.width,W/im.height)*0.94;const w=im.width*sc,h=im.height*sc;x.drawImage(im,(W-w)/2,(W-h)/2,w,h);
const d=x.getImageData(0,0,W,W),p=d.data,bg=new Uint8Array(W*W),lum=k=>(p[k*4]*0.3+p[k*4+1]*0.59+p[k*4+2]*0.11),sat=k=>Math.max(p[k*4],p[k*4+1],p[k*4+2])-Math.min(p[k*4],p[k*4+1],p[k*4+2]);
const isW=k=>lum(k)>138&&sat(k)<46;
let border=0,bw=0;const q=[];for(let t=0;t<W;t++){for(const k of [t,(W-1)*W+t,t*W,t*W+W-1]){border++;if(lum(k)>225&&sat(k)<20){bw++;if(!bg[k]){bg[k]=1;q.push(k)}}}}
if(bw/border<0.85)return null;
while(q.length){const k=q.pop(),X=k%W,Y=(k/W)|0;for(const n of [X>0?k-1:-1,X<W-1?k+1:-1,Y>0?k-W:-1,Y<W-1?k+W:-1]){if(n>=0&&!bg[n]&&isW(n)){bg[n]=1;q.push(n)}}}
const R=6,F=(2*R+1)*(2*R+1);let fg=new Float32Array(W*W);for(let k=0;k<W*W;k++)fg[k]=bg[k]?0:1;
let dl=box(fg,W,R);for(let k=0;k<W*W;k++)dl[k]=dl[k]>0?1:0;let er=box(dl,W,R);for(let k=0;k<W*W;k++)fg[k]=er[k]>=F-0.5?1:0;
const sm=box(fg,W,1);
let x0=W,y0=W,x1=0,y1=0,sr=0,sg=0,sb=0,n=0;
for(let k=0;k<W*W;k++){const al=sm[k]/9;if(al>0.02){p[k*4+3]=Math.round(al*255);if(al>0.5){const X=k%W,Y=(k/W)|0;if(X<x0)x0=X;if(X>x1)x1=X;if(Y<y0)y0=Y;if(Y>y1)y1=Y;sr+=p[k*4];sg+=p[k*4+1];sb+=p[k*4+2];n++}}
else{const L=lum(k),sa=Math.max(0,Math.min(0.55,(244-L)/110));p[k*4]=35;p[k*4+1]=22;p[k*4+2]=10;p[k*4+3]=Math.round(sa*255)}}
x.putImageData(d,0,0);let y2=y1;for(let k=0;k<W*W;k++){if(p[k*4+3]>20){const Y=(k/W)|0;if(Y>y2)y2=Y}}return{c,x0,y0,x1,y1:y2,avg:[sr/n,sg/n,sb/n]}}
function hue(r,g,b){r/=255;g/=255;b/=255;const M=Math.max(r,g,b),m=Math.min(r,g,b);if(M==m)return 30;let h=M==r?(g-b)/(M-m):M==g?2+(b-r)/(M-m):4+(r-g)/(M-m);h*=60;return h<0?h+360:h}
function bgStudio(x,av){const h=hue(...av);const g=x.createLinearGradient(0,0,0,1000);g.addColorStop(0,'hsl('+h+',55%,95%)');g.addColorStop(0.62,'hsl('+h+',48%,88%)');g.addColorStop(1,'hsl('+h+',42%,78%)');x.fillStyle=g;x.fillRect(0,0,1000,1000);
const r=x.createRadialGradient(380,250,20,380,250,700);r.addColorStop(0,'rgba(255,255,255,0.75)');r.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=r;x.fillRect(0,0,1000,1000)}
function bgWood(x){const R=rnd(11);const P=[['#9a6334','#7d4b24'],['#a86d3b','#86542b'],['#93602f','#734420'],['#a26a37','#80512a']];
for(let i=0;i<4;i++){const g=x.createLinearGradient(0,0,0,1000);g.addColorStop(0,P[i][0]);g.addColorStop(1,P[i][1]);x.fillStyle=g;x.fillRect(i*250,0,250,1000);
for(let j=0;j<70;j++){let X=i*250+R()*250;x.beginPath();x.moveTo(X,0);for(let y=0;y<=1000;y+=20){X+=(R()-0.5)*2.5;x.lineTo(X+Math.sin(y/80+j)*3,y)}x.strokeStyle='rgba(50,25,8,'+(0.08+R()*0.18)+')';x.lineWidth=0.7+R()*2.2;x.stroke()}
for(let j=0;j<18;j++){let X=i*250+R()*250;x.beginPath();x.moveTo(X,0);for(let y=0;y<=1000;y+=20){X+=(R()-0.5)*2;x.lineTo(X,y)}x.strokeStyle='rgba(255,220,170,'+(0.05+R()*0.08)+')';x.lineWidth=1+R()*2;x.stroke()}
x.fillStyle='rgba(35,15,3,0.55)';x.fillRect(i*250-2,0,4,1000)}
const r=x.createRadialGradient(420,380,60,500,500,780);r.addColorStop(0,'rgba(255,225,170,0.38)');r.addColorStop(0.6,'rgba(255,200,140,0.05)');r.addColorStop(1,'rgba(20,8,0,0.45)');x.fillStyle=r;x.fillRect(0,0,1000,1000)}
async function make(row,style){const im=await load(src(row.fid));const out=document.createElement('canvas');out.width=out.height=1000;const x=out.getContext('2d');const ct=cut(im);
if(!ct){const s=Math.min(im.width,im.height);x.filter='brightness(1.06) contrast(1.08) saturate(1.22)';x.drawImage(im,(im.width-s)/2,(im.height-s)/2,s,s,0,0,1000,1000);x.filter='none';return out}
if(style==='B')bgWood(x);else bgStudio(x,ct.avg);
const bw=ct.x1-ct.x0,bh=ct.y1-ct.y0,k=Math.min(880/bw,860/bh),dw=bw*k,dh=bh*k,dx=(1000-dw)/2,dy=(1000-dh)/2+20;x.save();x.filter='brightness(1.05) contrast(1.07) saturate(1.22)';x.drawImage(ct.c,ct.x0,ct.y0,bw,bh,dx,dy,dw,dh);x.restore();return out}
(async()=>{for(const row of rows){const d=document.createElement('div');d.className='r';o.appendChild(d);d.innerHTML='<b>#'+row.i+' '+row.name+'</b>'+(save?'':'<img src="'+row.cm+'">');
if(!row.fid){d.innerHTML+=' 사진없음';continue}
try{for(const s of (save?[row.st||'A']:['A','B'])){const c=await make(row,s);d.appendChild(c);
if(save){const b=await new Promise(r=>c.toBlob(r,'image/jpeg',0.9));const r=await fetch('?t='+T+'&a=save&spid='+row.spid,{method:'POST',body:b});log.textContent+=row.spid+' '+(await r.text())+'\\n'}}}catch(e){d.innerHTML+=' 실패 '+e}}log.textContent+='DONE'})();
</script>`
      return H(h)
    }
    if (a === "save" && req.method === "POST") {
      const spid = String(u.searchParams.get("spid") || "").replace(/\D/g, "")
      const ab = await req.arrayBuffer()
      if (!spid || ab.byteLength < 5000 || ab.byteLength > 4_000_000) return J({ err: "bad" })
      const key = `main2-${spid}-${Date.now()}.jpg`
      await pub().set(key, ab, { metadata: { type: "image/jpeg", w: 1000, h: 1000 } })
      const st = getStore({ name: "admin-settings", consistency: "strong" })
      const m: any = (await st.get("photo-main2", { type: "json" })) || {}
      m[spid] = `${u.origin}/img/${key}`; await st.setJSON("photo-main2", m)
      return J({ ok: true, key })
    }
    if (a === "apply") {
      // 저장해 둔 새 대표사진을 쿠팡에 반영 (spids 쉼표)
      const st = getStore({ name: "admin-settings", consistency: "strong" })
      const m: any = (await st.get("photo-main2", { type: "json" })) || {}
      const res: any[] = []
      for (const spid of String(u.searchParams.get("spids") || "").split(",").filter(Boolean)) {
        if (!m[spid]) { res.push({ spid, err: "저장된 사진 없음" }); continue }
        try {
          const p = await getProduct(spid)
          const mi: Record<string, string> = {}; for (const it of p.items || []) mi[String(it.vendorItemId)] = m[spid]
          const r: any = await updateProductContent(spid, { mainImages: mi })
          res.push({ spid, r: String(r?.code || "") + " " + String(r?.message || "").slice(0, 80) })
        } catch (e: any) { res.push({ spid, err: String(e?.message || e).slice(0, 120) }) }
      }
      return J(res)
    }
    if (a === "units") return J((await units()).map((x, i) => ({ i, spid: x.spid, name: x.name, sfx: x.sfx })))
    if (a === "review") {
      const all = await units(), st = getStore({ name: "admin-settings", consistency: "strong" })
      const m: any = (await st.get("photo-main2", { type: "json" })) || {}
      const from = Number(u.searchParams.get("from") || 0), n = Number(u.searchParams.get("n") || 24)
      let h = `<meta charset=utf-8><style>body{font:11px sans-serif;margin:4px;display:grid;grid-template-columns:repeat(6,1fr);gap:6px}.c img{width:100%;aspect-ratio:1;object-fit:cover;display:block}</style>`
      for (let i = from; i < Math.min(all.length, from + n); i++) { const x = all[i]; h += `<div class=c><img src="${m[x.spid] || ""}">#${i} ${x.name} ${x.sfx}</div>` }
      return H(h)
    }
    if (a === "saved") { const st = getStore({ name: "admin-settings", consistency: "strong" }); return J(await st.get("photo-main2", { type: "json" })) }
    return J({ ok: true })
  } catch (e: any) { return J({ err: String(e?.message || e).slice(0, 500) }) }
}
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "content-type" }
export default async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("", { headers: CORS })
  const r = await handle(req)
  const h = new Headers(r.headers); for (const [k, v] of Object.entries(CORS)) h.set(k, v)
  return new Response(r.body, { status: r.status, headers: h })
}
