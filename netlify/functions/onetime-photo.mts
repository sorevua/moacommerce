// 임시 (2026-12-07): 행운 상품 쿠팡 대표사진 교체 — 실제 사진 중 고른 컷을 정사각형으로 자르고 밝기·색감만 보정한다 (AI 생성 아님). 끝나면 지운다.
import { getStore } from "@netlify/blobs"
import { getProduct, updateProductContent } from "./_lib/coupang.mts"
import { luckyProducts } from "./_lib/luckyfresh.mts"
const J = (x: any) => new Response(JSON.stringify(x), { headers: { "content-type": "application/json; charset=utf-8" } })
const H = (x: string) => new Response(x, { headers: { "content-type": "text/html; charset=utf-8" } })
const pub = () => getStore({ name: "public-images", consistency: "strong" })
const SKIPN = /귤|고구마/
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
export default async (req: Request) => {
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
    if (a === "saved") { const st = getStore({ name: "admin-settings", consistency: "strong" }); return J(await st.get("photo-main2", { type: "json" })) }
    return J({ ok: true })
  } catch (e: any) { return J({ err: String(e?.message || e).slice(0, 500) }) }
}
