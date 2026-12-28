// 임시 (2026-12-28): 행운 공지 반영(수입과일·딸기·보물초 인상, 석류·체리 등 인하, 금귤 신규, 애플망고·용과 옵션 변경) + 네이버 첫 주문 확인. 끝나면 지운다.
import { getStore } from "@netlify/blobs"
import { internalKey } from "./_lib/auth.mts"
import { luckyProducts } from "./_lib/luckyfresh.mts"
import { getProduct, changePrice, stopSale, updateProductContent } from "./_lib/coupang.mts"
import { ncall, syncNaverOrders } from "./_lib/naver.mts"
import { luckyPlaceOrder, luckyWallet } from "./_lib/luckyfresh.mts"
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
  const tok = Netlify.env.get("D1228_TOKEN") || ""
  if (!tok || u.searchParams.get("t") !== tok) return new Response("no", { status: 404 })
  const st = getStore({ name: "admin-settings", consistency: "strong" })
  const vendors = getStore({ name: "admin-vendors", consistency: "strong" })
  const a = u.searchParams.get("a"), go = !!u.searchParams.get("go")
  const bg = (fn: string, body: any) => fetch(`${u.origin}/.netlify/functions/${fn}`, { method: "POST", headers: { "x-internal": internalKey(), "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.status)
  try {
    if (a === "watch") return J({ started: await bg("lucky-watch-background", {}) })
    if (a === "wr") return J({ last: await st.get("lucky-watch-last", { type: "json" }), log: ((await st.get("lucky-watch", { type: "json" })) || [])[0] })
    if (a === "link") return J({ started: await bg("lucky-register-background", { mode: "link", shipDays: 2 }) })
    if (a === "nvstop") {
      // 네이버 상품 판매중지 (품절 공지): ids = 원상품번호들, go=1 이면 실제로
      const out: any[] = []
      for (const no of String(u.searchParams.get("ids") || "").split(",").filter(Boolean)) {
        const r: any = await ncall("GET", `/v2/products/origin-products/${no}`)
        const op = r.originProduct; const row: any = { no, name: op?.name, status: op?.statusType }
        if (go && op && op.statusType !== "SUSPENSION") { op.statusType = "SUSPENSION"; const w: any = await ncall("PUT", `/v2/products/origin-products/${no}`, "", { originProduct: op, smartstoreChannelProduct: r.smartstoreChannelProduct }); row.res = JSON.stringify(w).slice(0, 60) }
        out.push(row)
      }
      return J(out)
    }
    if (a === "vend") { const v: any = await vendors.get(String(u.searchParams.get("id") || "jeju-dameun"), { type: "json" }); return J({ ...v, order: { ...v?.order, columns: undefined } }) }
    if (a === "nvsearch") {
      // 네이버 상품 목록 (이름에 q 가 들어간 것)
      const re = new RegExp(String(u.searchParams.get("q") || "."))
      const out: any[] = []
      for (let page = 1; page <= 6; page++) {
        const r: any = await ncall("POST", "/v1/products/search", "", { page, size: 50 })
        for (const c of r?.contents || []) for (const ch of c.channelProducts || []) if (re.test(String(ch.name))) out.push({ no: c.originProductNo, ch: ch.channelProductNo, name: ch.name, st: ch.statusType, price: ch.salePrice, stock: ch.stockQuantity })
        if (!r?.contents?.length || page >= (r.totalPages || 1)) break
      }
      return J(out)
    }
    if (a === "nvcancel") {
      // 네이버 판매 취소 (품절): ids = 상품주문번호들, go=1 이면 실제로
      const out: any[] = []
      for (const id of String(u.searchParams.get("ids") || "").split(",").filter(Boolean)) {
        if (!go) { out.push({ id, dry: true }); continue }
        const r: any = await ncall("POST", `/v1/pay-order/seller/product-orders/${id}/claim/cancel/request`, "", { cancelReason: "SOLD_OUT" }).catch((e: any) => ({ err: String(e?.message || e) }))
        out.push({ id, r: JSON.stringify(r).slice(0, 300) })
      }
      return J(out)
    }
    if (a === "nvget") { const r: any = await ncall("GET", `/v2/products/origin-products/${u.searchParams.get("no")}`); const op = r.originProduct; return J({ name: op.name, status: op.statusType, price: op.salePrice, stock: op.stockQuantity, leaf: op.leafCategoryId, images: op.images, opts: op.detailAttribute?.optionInfo, delivery: op.deliveryInfo, detailLen: String(op.detailContent || "").length, detail: String(op.detailContent || "").slice(0, 3000), attrs: op.detailAttribute?.productAttributes, origin: op.detailAttribute?.originAreaInfo, seo: op.detailAttribute?.seoInfo, tags: op.detailAttribute?.seoInfo?.sellerTags, notice: op.detailAttribute?.productInfoProvidedNotice, ch: r.smartstoreChannelProduct }) }
    if (a === "nvlist") { const nv: any = (await st.get("lucky-naver", { type: "json" })) || { done: {} }; return J(Object.entries<any>(nv.done || {}).map(([id, d]) => ({ id, parts: Object.fromEntries(Object.entries<any>(d.parts || {}).map(([k, v]) => [k, v.originProductNo])) }))) }
    if (a === "jeju") {
      // 제주담은귤(농가 직송) 네이버 주문: 업체 연결 + 발주서에 들어갈 값
      const os = getStore({ name: "admin-orders", consistency: "strong" })
      const o: any = await os.get(String(u.searchParams.get("id")), { type: "json" }); if (!o) return J({ err: "주문 없음" })
      const v: any = await vendors.get("jeju-dameun", { type: "json" })
      const kg = (String(o.marketProductName).match(/(\d+)kg/) || [])[1]
      const vp = (v?.products || []).find((x: any) => kg && String(x.name).includes(kg + "kg"))
      if (go && v && vp) { o.vendorId = v.id; o.productName = vp.name; o.market.needsMapping = false; o.updatedAt = new Date().toISOString(); await os.setJSON(o.id, o) }
      return J({ order: o, vendor: { sender: v?.sender, order: v?.order, products: v?.products } })
    }
    if (a === "nvscan") {
      // 네이버 주문 상태 변경을 최근 7일치 하루씩 훑는다 (받는 사람 연락처·주소는 빼고)
      const iso = (t: number) => new Date(t + 9 * 3600e3).toISOString().replace("Z", "+09:00")
      const seen = new Map<string, any>()
      for (let d = 0; d < 7; d++) {
        const to = Date.now() - d * 86400e3, from = to - 86400e3
        const r: any = await ncall("GET", "/v1/pay-order/seller/product-orders/last-changed-statuses", `lastChangedFrom=${encodeURIComponent(iso(from))}&lastChangedTo=${encodeURIComponent(iso(to))}`).catch((e: any) => ({ err: String(e?.message || e) }))
        for (const x of r?.data?.lastChangeStatuses || []) seen.set(String(x.productOrderId), x)
        if (r?.err) seen.set("err" + d, r)
      }
      const ids = [...seen.keys()].filter((k) => !k.startsWith("err"))
      const det: any[] = ids.length ? (await ncall("POST", "/v1/pay-order/seller/product-orders/query", "", { productOrderIds: ids })).data || [] : []
      return J({ changes: [...seen.values()], det: det.map((d: any) => ({ id: d.productOrder?.productOrderId, st: d.productOrder?.productOrderStatus, place: d.productOrder?.placeOrderStatus, name: d.productOrder?.productName, opt: d.productOrder?.productOption, optionCode: d.productOrder?.optionCode, productId: d.productOrder?.productId, qty: d.productOrder?.quantity, pay: d.productOrder?.totalPaymentAmount, paid: d.order?.paymentDate, zip: d.productOrder?.shippingAddress?.zipCode, due: d.productOrder?.shippingDueDate })) })
    }
    if (a === "nvorders") {
      // 네이버 주문: 동기화 후 네이버 주문 목록 (받는 사람 연락처는 빼고)
      const sync = await syncNaverOrders().catch((e: any) => ({ err: String(e?.message || e) }))
      const os = getStore({ name: "admin-orders", consistency: "strong" })
      const { blobs } = await os.list({ prefix: "naver-" })
      const list: any[] = (await Promise.all(blobs.map((b) => os.get(b.key, { type: "json" })))).filter(Boolean)
      return J({ sync, orders: list.map((o: any) => ({ id: o.id, status: o.status, vendorId: o.vendorId, productName: o.productName, market: o.market, qty: o.qty, salePrice: o.salePrice, name: o.recipientName, lucky: o.lucky, createdAt: o.createdAt })) })
    }
    if (a === "nvdry" || a === "nvgo") {
      // 행운 발주: nvdry = 금액·잔액만 확인, nvgo = 실제 발주 + 네이버 발주확인
      const os = getStore({ name: "admin-orders", consistency: "strong" })
      const o: any = await os.get(String(u.searchParams.get("id")), { type: "json" }); if (!o) return J({ err: "주문 없음" })
      const { blobs } = await vendors.list()
      const v: any = (await Promise.all(blobs.map((b) => vendors.get(b.key, { type: "json" })))).filter(Boolean).find((x: any) => x.lucky)
      if (o.vendorId !== v.id) return J({ err: "행운 상품으로 연결 안 됨", vendorId: o.vendorId, market: o.market })
      const vp = (v.products || []).find((x: any) => x.name === o.productName)
      const r: any = await luckyPlaceOrder(o, v, a === "nvdry")
      const lines: any[] = r?.orders || []
      const sum = { total: lines.reduce((s, l) => s + Number(l.price || 0), 0), insufficientBalance: !!r?.insufficientBalance, requiredAmount: Number(r?.requiredAmount || 0), message: r?.message || "", productName: lines[0]?.productName, optionName: lines[0]?.productOptionName, supplyInVendor: vp?.supplyPrice, wallet: await luckyWallet().catch(() => null) }
      if (a === "nvdry") return J({ dry: true, salePrice: o.salePrice, qty: o.qty, ...sum, raw: JSON.stringify(r).slice(0, 600) })
      o.lucky = { orderIds: lines.map((l) => l.id).filter(Boolean), total: sum.total, status: lines[0]?.status || "발주 대기", paymentStatus: lines[0]?.paymentStatus || (sum.insufficientBalance ? "결제 대기" : "결제 완료"), requiredAmount: sum.requiredAmount, at: new Date().toISOString() }
      o.status = "발주완료"; o.updatedAt = new Date().toISOString()
      try { if (!o.market.acknowledged) { await ncall("POST", "/v1/pay-order/seller/product-orders/confirm", "", { productOrderIds: [o.market.productOrderId] }); o.market.acknowledged = true } } catch (e: any) { o.lucky.ackError = String(e?.message || e) }
      await os.setJSON(o.id, o)
      return J({ ...sum, lucky: o.lucky })
    }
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
            const opt = (d.options || []).find((x: any) => String(it.itemName || "").trim() === String(x.name).trim()) // 정확히 같은 이름만 (11팩이 1팩에 잘못 붙는 문제 방지)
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
      const job = JSON.parse(u.searchParams.get("job") || "{}")
      if (job.productIds && !job.noRemote) job.noRemote = job.productIds
      for (const id of job.reopen || []) if (reg.done?.[id]) { const d = reg.done[id]; if (!d.parts || !Object.keys(d.parts).length) d.parts = { "": String(d.sellerProductId) }; d.ok = false; d.tries = 0; d.error = "" }
      if ((job.reopen || []).length) await st.setJSON("lucky-reg", reg)
      for (const [id, parts] of Object.entries<any>(job.parts || {})) { const p = pl.find((x) => x.id === id); for (const c of parts) if (!c.folder && !c.files) c.folder = p?.photoDriveLink }
      delete job.reopen
      return J({ started: await bg("lucky-register-background", { retry: true, batch: 3, templateId: "16419735114", requestApproval: true, shipDays: 2, outboundShippingPlaceCode: 25572192, returnCenterCode: "1002729419", deliveryCompanyCode: "CJGLS", ...job }) })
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

