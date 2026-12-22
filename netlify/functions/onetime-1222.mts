// 임시 (2026-12-22): 행운 공지 반영 — 점검(단감·샤인머스캣·딸기·생강 인상), 다발무 판매중지, 네이버 딸기 인상, 과일 선물세트 신규 등록. 끝나면 지운다.
import { getStore } from "@netlify/blobs"
import { internalKey } from "./_lib/auth.mts"
import { luckyProducts } from "./_lib/luckyfresh.mts"
import { getProduct, changePrice, stopSale, updateProductContent } from "./_lib/coupang.mts"
import { ncall } from "./_lib/naver.mts"
const clean = (x: string) => String(x || "").replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}✅]/gu, "").replace(/맛없으면\s*환불/g, "").replace(/\s{2,}/g, " ").trim()
const J = (x: any) => new Response(JSON.stringify(x), { headers: { "content-type": "application/json; charset=utf-8" } })
const pub = () => getStore({ name: "public-images", consistency: "strong" })
function priceOf(supply: number, s: any) {
  const d = { marginRate: 0.15, extraShipping: 0, coupangFee: 0.106, naverSalesFee: 0.0273, naverPayFee: 0.033, vatOnFee: 0.1, roundUnit: 100, sameMarketPrice: 1, ...(s || {}) }
  const cost = supply + Number(d.extraShipping || 0), unit = Number(d.roundUnit || 100), up = (x: number) => Math.ceil(x / unit) * unit
  const cp = up(cost / (1 - d.coupangFee * (1 + d.vatOnFee) - d.marginRate)), np = up(cost / (1 - (d.naverSalesFee + d.naverPayFee) * (1 + d.vatOnFee) - d.marginRate))
  return Number(d.sameMarketPrice) ? Math.max(cp, np) : cp
}
async function driveList(id: string) {
  const r = await fetch(`https://drive.google.com/embeddedfolderview?id=${id}#list`, { headers: { "accept-language": "ko" } })
  const html = await r.text()
  const files = [...html.matchAll(/\/file\/d\/([\w-]+)\/[^"]*"[\s\S]*?flip-entry-title">([^<]+)</g)].map((m) => ({ id: m[1], name: m[2].normalize("NFC") })).filter((f) => /\.(png|jpe?g|webp)$/i.test(f.name))
  const folders = [...html.matchAll(/\/drive\/folders\/([\w-]+)"[\s\S]*?flip-entry-title">([^<]+)</g)].map((m) => ({ id: m[1], name: m[2].normalize("NFC") }))
  return { files, folders }
}
// 사진이 하위 폴더에 나뉘어 있으면 상품 이름과 가장 비슷한 폴더를 고른다
async function driveFiles(link: string, productName: string) {
  const id = (String(link).match(/folders\/([\w-]+)/) || [])[1]
  if (!id) return []
  const top = await driveList(id)
  if (top.files.length || !top.folders.length) return top.files
  const norm = (x: string) => x.replace(/[^가-힣a-zA-Z0-9]/g, "")
  const pn = norm(productName)
  const score = (n: string) => { const a = norm(n); if (!a) return 0; if (pn.includes(a)) return 100 + a.length; let c = 0; for (const ch of new Set(a)) if (pn.includes(ch)) c++; return c / a.length }
  const best = top.folders.map((f) => ({ f, sc: score(f.name) })).sort((a, b) => b.sc - a.sc)[0]
  if (!best || best.sc < 0.6) return []
  return (await driveList(best.f.id)).files
}
function jpegSize(ab: ArrayBuffer) {
  const b = new Uint8Array(ab); let i = 2
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i++; continue }
    const m = b[i + 1]
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8] }
    i += 2 + ((b[i + 2] << 8) | b[i + 3])
  }
  return { w: 0, h: 0 }
}
// 드라이브 사진을 JPG로 줄여 우리 저장소에 복사한다 (원본이 지워져도 상세페이지가 깨지지 않게)
async function copyImage(origin: string, fileId: string, key: string, opt: string) {
  const have: any = await pub().getMetadata(key).catch(() => null)
  if (have) return `${origin}/img/${key}`
  const src = `https://lh3.googleusercontent.com/d/${fileId}=s0`
  let lastErr = ""
  for (const q of [85, 72, 58]) {
    const r = await fetch(`${origin}/.netlify/images?url=${encodeURIComponent(src)}&${opt}&fm=jpg&q=${q}`)
    if (!r.ok) { lastErr = `변환 실패 ${r.status}`; continue }
    const ab = await r.arrayBuffer()
    if (ab.byteLength > 4_200_000) { lastErr = `너무 큼 ${ab.byteLength}`; continue }
    if (ab.byteLength < 2000) { lastErr = "빈 사진"; continue }
    const sz = jpegSize(ab)
    await pub().set(key, ab, { metadata: { type: "image/jpeg", w: sz.w, h: sz.h } })
    return `${origin}/img/${key}`
  }
  throw new Error("사진 준비 실패: " + lastErr)}
export default async (req: Request) => {
  const u = new URL(req.url)
  const tok = Netlify.env.get("D1222_TOKEN") || ""
  if (!tok || u.searchParams.get("t") !== tok) return new Response("no", { status: 404 })
  const st = getStore({ name: "admin-settings", consistency: "strong" })
  const vendors = getStore({ name: "admin-vendors", consistency: "strong" })
  const a = u.searchParams.get("a"), go = !!u.searchParams.get("go")
  const bg = (fn: string, body: any) => fetch(`${u.origin}/.netlify/functions/${fn}`, { method: "POST", headers: { "x-internal": internalKey(), "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.status)
  try {
    if (a === "watch") return J({ started: await bg("lucky-watch-background", {}) })
    if (a === "wr") return J({ last: await st.get("lucky-watch-last", { type: "json" }), log: ((await st.get("lucky-watch", { type: "json" })) || [])[0] })
    if (a === "link") return J({ started: await bg("lucky-register-background", { mode: "link", shipDays: 1 }) })
    const reg: any = (await st.get("lucky-reg", { type: "json" })) || { done: {} }
    const cfg: any = await st.get("settings", { type: "json" })
    if (a === "stop") {
      const re = new RegExp(String(u.searchParams.get("q")))
      const { blobs } = await vendors.list()
      const v: any = (await Promise.all(blobs.map((b) => vendors.get(b.key, { type: "json" })))).filter(Boolean).find((x: any) => x.lucky)
      const out: any[] = []
      for (const x of v.products || []) {
        if (!x.coupangItemId || !re.test(String(x.luckyProductName))) continue
        if (!go) { out.push(x.name); continue }
        const r: any = await stopSale(String(x.coupangItemId)); x.noticeStopped = "2026-12-10"; out.push(`${x.name}: ${String(r?.code || "").slice(0, 20)}`)
      }
      if (go) await vendors.setJSON(v.id, v)
      return J(out)
    }
    const pl: any[] = (await luckyProducts(a === "lower" || a === "diff" || a === "nvfix")).data?.products || []
    if (a === "diff") {
      // 이미 쿠팡에 올린 상품 중, 행운에 새로 생긴(쿠팡에 없는) 판매중 옵션 / 아직 안 올린 상품
      const out: any[] = []
      for (const p of pl) {
        const d = reg.done?.[p.id]; const on = (p.options || []).filter((o: any) => o.status === "판매중")
        if (!d?.ok) { if (on.length) out.push({ id: p.id, name: p.name, new: true, opts: on.map((o: any) => `${o.name} ${o.prefixName || ""}|${o.price}`) }); continue }
        const have = new Set((d.options || []).map((o: any) => o.id))
        const add = on.filter((o: any) => !have.has(o.id))
        if (add.length) out.push({ id: p.id, name: p.name, parts: Object.keys(d.parts || {}), add: add.map((o: any) => `${o.name} ${o.prefixName || ""}|${o.price}`) })
      }
      return J(out)
    }
    if (a === "lower") {
      const re = new RegExp(String(u.searchParams.get("q")))
      const rows: any[] = []
      for (const p of pl.filter((x) => re.test(String(x.name)))) {
        const d = reg.done?.[p.id]; if (!d?.ok) continue
        const byId = new Map<string, any>(); for (const o of p.options || []) byId.set(o.id, o)
        for (const spid of d.sellerProductIds || [d.sellerProductId]) {
          const g: any = await getProduct(String(spid))
          for (const it of g.items || []) {
            const opt = (d.options || []).find((x: any) => String(it.itemName || "").includes(String(x.name).slice(0, 20)))
            const o = opt && byId.get(opt.id); if (!o) continue
            const supply = Number(o.price) + Number(o.shippingFee || 0), target = priceOf(supply, cfg), cur = Number(it.salePrice)
            const lower = o.status === "판매중" && cur > target * 1.1
            if (!lower) continue
            const row: any = { p: p.name, item: it.itemName, supply, cur, target }
            if (go) { const r: any = await changePrice(String(it.vendorItemId), target); row.res = String(r?.code || "").slice(0, 20) }
            rows.push(row)
          }
        }
      }
      return J(rows)
    }
    if (a === "creg") {
      // reopen: 이미 등록된 상품에 새 묶음(parts)을 추가 등록할 때 done.ok 를 잠시 풀어 준다
      const job = u.searchParams.get("preset") === "1222" ? JSON.parse(JSON.stringify(PRESET1222)) : JSON.parse(u.searchParams.get("job") || "{}")
      if (job.productIds && !job.noRemote) job.noRemote = job.productIds
      for (const id of job.reopen || []) if (reg.done?.[id]) { const d = reg.done[id]; if (!d.parts || !Object.keys(d.parts).length) d.parts = { "": String(d.sellerProductId) }; d.ok = false; d.tries = 0; d.error = "" }
      if ((job.reopen || []).length) await st.setJSON("lucky-reg", reg)
      for (const [id, parts] of Object.entries<any>(job.parts || {})) { const p = pl.find((x) => x.id === id); for (const c of parts) if (!c.folder && !c.files) c.folder = p?.photoDriveLink }
      delete job.reopen
      return J({ started: await bg("lucky-register-background", { retry: true, batch: 3, templateId: "16419735114", requestApproval: true, shipDays: 1, outboundShippingPlaceCode: 25572192, returnCenterCode: "1002729419", deliveryCompanyCode: "CJGLS", ...job }) })
    }
    if (a === "st") { const ids = String(u.searchParams.get("ids") || "").split(","); return J(ids.map((i) => reg.done?.[i] ? { ok: reg.done[i].ok, parts: reg.done[i].parts, err: reg.done[i].error } : null)) }
    if (a === "redetail") {
      // 행운이 상세페이지를 고쳤을 때: 사진 폴더의 '상세' 이미지를 다시 복사해 쿠팡 상세에 넣는다 (대표사진은 그대로)
      const id = String(u.searchParams.get("id")); const p = pl.find((x) => x.id === id); const d = reg.done?.[id]
      if (!p || !d?.ok) return J({ err: "상품 없음" })
      const fs = (await driveFiles(p.photoDriveLink, p.name)).filter((f: any) => /상세/.test(f.name))
      if (!fs.length) return J({ err: "상세 이미지 없음" })
      const stamp = String(Date.now()).slice(-2)
      const urls: string[] = []; for (let i = 0; i < Math.min(fs.length, 6); i++) urls.push(await copyImage(u.origin, fs[i].id, `lk-${id}-${stamp}-d${i}.jpg`, "w=860"))
      if (!go) return J({ files: fs.map((f: any) => f.name), urls })
      const out: any[] = []
      for (const spid of d.sellerProductIds || [d.sellerProductId]) { const r: any = await updateProductContent(String(spid), { detailImages: urls }); out.push({ spid, r: String(r?.code || "") + " " + String(r?.message || "").slice(0, 80) }) }
      return J({ urls, out })
    }
    if (a === "nvfix") {
      // 네이버(행운 상품): 옵션 판매가가 마진 15% 가격보다 낮으면 올린다 (손해 방지). 높은 건 그대로.
      const nv: any = (await st.get("lucky-naver", { type: "json" })) || { done: {} }
      const out: any[] = []
      for (const [id, d] of Object.entries<any>(nv.done || {})) {
        const p = pl.find((x) => x.id === id); if (!p) continue
        if (u.searchParams.get("q") && !new RegExp(String(u.searchParams.get("q"))).test(String(p.name))) continue
        const supplyOf = (nm: string) => { const o = (p.options || []).find((o: any) => clean(`${o.name}${o.prefixName ? " " + o.prefixName : ""}`).slice(0, 25) === nm); return o ? Number(o.price) + Number(o.shippingFee || 0) : 0 }
        for (const [pname, part] of Object.entries<any>(d.parts || {})) {
          const r: any = await ncall("GET", `/v2/products/origin-products/${part.originProductNo}`)
          const op = r.originProduct, oc = op.detailAttribute.optionInfo.optionCombinations
          const full = oc.map((o: any) => op.salePrice + o.price)
          const tgt = oc.map((o: any, i: number) => { const s = supplyOf(o.optionName1); if (!s) return full[i]; const t = priceOf(s, cfg); return full[i] < t ? t : full[i] })
          const changed = tgt.some((t: number, i: number) => t !== full[i])
          const row: any = { pname, status: op.statusType, change: oc.map((o: any, i: number) => full[i] !== tgt[i] ? `${o.optionName1}: ${full[i]}→${tgt[i]}` : null).filter(Boolean) }
          if (go && changed) { const min = Math.min(...tgt); op.salePrice = min; oc.forEach((o: any, i: number) => (o.price = tgt[i] - min)); const w: any = await ncall("PUT", `/v2/products/origin-products/${part.originProductNo}`, "", { originProduct: op, smartstoreChannelProduct: r.smartstoreChannelProduct }); row.res = JSON.stringify(w).slice(0, 40) }
          if (changed || !go) out.push(row)
        }
      }
      return J(out)
    }
    if (a === "find") { const re = new RegExp(String(u.searchParams.get("q"))); return J(pl.filter((p) => re.test(String(p.name))).map((p) => ({ id: p.id, name: p.name, reg: reg.done?.[p.id] ? { ok: reg.done[p.id].ok, parts: reg.done[p.id].parts, spid: reg.done[p.id].sellerProductId } : null }))) }
    if (a === "fixparts") {
      // 새 묶음 등록 때 원래 쿠팡 상품 번호가 기록에서 빠진 것을 되살린다: id, spid(원래), key(새 묶음 이름)
      const id = String(u.searchParams.get("id")), d = reg.done?.[id]; if (!d) return J({ err: "없음" })
      d.parts = { "": String(u.searchParams.get("spid")), ...(d.parts || {}) }; d.sellerProductIds = Object.values(d.parts); d.sellerProductId = d.sellerProductIds[0]
      await st.setJSON("lucky-reg", reg); return J({ parts: d.parts })
    }
    if (a === "naver") {
      const job = JSON.parse(u.searchParams.get("job") || "{}")
      return J({ started: await bg("lucky-naver-background", { shipAddr: 200731147, retAddr: 200731147, phone: "01055168254", ...job }) })
    }
    if (a === "nvst") { const s: any = await st.get("lucky-naver", { type: "json" }); return J({ running: s?.running, log: s?.log }) }
    return J({ ok: true })
  } catch (e: any) { return J({ err: String(e?.message || e).slice(0, 500) }) }
}

// 12/22 신규 등록 묶음 (선물세트는 선물가방 유무, 생강은 알뜰·특품, 모과는 크기별로 나눠 쿠팡 '중복 옵션' 거절을 피한다)
const PRESET1222: any = {"productIds": ["01MA48YWQV4MWQ6EJSW5TETQ8D", "01M9HDY8M8H2RSE646C39WYA3Q", "01MA0QNWMFX79PNQGN385B9MTD", "01M9HG40GBDXFQK73MC7BARNVR", "01M9HFKQK19RPQT7PAQS24ZF59", "01M9H995FCD02P4F4STAR6NBMG", "01M9T1N23P4Z793G87S11PR2VH", "01M9SYA2YA1E15JXADDBE63VBP", "01M9Y5XWNRZET0Y935S9WP8E4P", "01M9SCJ13KVQXBTYVDAVV57ZMW", "01MA40V4FM3G7B2SXWDP7J2NQW", "01M9HGJJAQ9JSYW10K2D68NJGC", "01M9HFT6MNRHGX4KGKTC2RV0Q6", "01M9HF88CRZE6JFB9F3QTYP4BH", "01M9HCH7H4571A4VD1XAD4Q20C", "01M9WSMDZRXNY1WCW6XT2KHQP3", "01M9WSAA2TF1RJM2M6PHZFBDP7", "01M9SW93DRY8CZ50THRXB4KRMN"], "parts": {"01MA40V4FM3G7B2SXWDP7J2NQW": [{"suffix": "", "match": "^(?!.*선물가방)", "name": "제주 윈터프린스 만감류 감귤 선물세트"}, {"suffix": "가방", "match": "선물가방", "name": "제주 윈터프린스 만감류 감귤 선물세트 선물가방 포함"}], "01M9HGJJAQ9JSYW10K2D68NJGC": [{"suffix": "", "match": "^(?!.*선물가방)", "name": "레드향 선물세트"}, {"suffix": "가방", "match": "선물가방", "name": "레드향 선물세트 선물가방 포함"}], "01M9HFT6MNRHGX4KGKTC2RV0Q6": [{"suffix": "", "match": "^(?!.*선물가방)", "name": "천혜향 선물세트"}, {"suffix": "가방", "match": "선물가방", "name": "천혜향 선물세트 선물가방 포함"}], "01M9HF88CRZE6JFB9F3QTYP4BH": [{"suffix": "", "match": "^(?!.*선물가방)", "name": "써니트 한라봉 선물세트"}, {"suffix": "가방", "match": "선물가방", "name": "써니트 한라봉 선물세트 선물가방 포함"}], "01M9HCH7H4571A4VD1XAD4Q20C": [{"suffix": "", "match": "^(?!.*선물가방)", "name": "홍미향 선물세트"}, {"suffix": "가방", "match": "선물가방", "name": "홍미향 선물세트 선물가방 포함"}], "01M9WSMDZRXNY1WCW6XT2KHQP3": [{"suffix": "알뜰", "match": "알뜰", "name": "세척생강 알뜰"}, {"suffix": "특품", "match": "특품", "name": "세척생강 특품"}], "01M9WSAA2TF1RJM2M6PHZFBDP7": [{"suffix": "알뜰", "match": "알뜰", "name": "흙생강 알뜰"}, {"suffix": "특품", "match": "특품", "name": "흙생강 특품"}], "01M9SW93DRY8CZ50THRXB4KRMN": [{"suffix": "소", "match": "^소", "name": "국내산 모과 소"}, {"suffix": "중", "match": "^중", "name": "국내산 모과 중"}, {"suffix": "대", "match": "^대", "name": "국내산 모과 대"}, {"suffix": "못난이", "match": "못난이", "name": "국내산 모과 못난이 혼합과"}], "01MA48YWQV4MWQ6EJSW5TETQ8D": [{"suffix": "1호", "match": "\\[1호\\]", "name": "착한 과일 선물세트 GAP 저탄소 1호 사과"}, {"suffix": "2호", "match": "\\[2호\\]", "name": "착한 과일 선물세트 GAP 저탄소 2호 배"}, {"suffix": "3호", "match": "\\[3호\\]", "name": "착한 과일 선물세트 GAP 저탄소 3호 사과 배 혼합"}, {"suffix": "4호", "match": "\\[4호\\]", "name": "착한 과일 선물세트 GAP 저탄소 4호 사과 배 한라봉 혼합"}], "01MA0QNWMFX79PNQGN385B9MTD": [{"suffix": "", "match": ".", "name": "제주 윈터프린스 만감류 감귤"}]}, "batch": 6}
