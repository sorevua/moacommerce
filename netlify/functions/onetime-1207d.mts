// 임시 (2026-12-07 오후): 행운 공지 반영(골드키위 못난이·돌산갓·청갓/홍갓·GAP 황금향 판매중지, 논산 설향딸기 인하) + 네이버 키위 판매중지·딸기 정리. 끝나면 지운다.
import { getStore } from "@netlify/blobs"
import { internalKey } from "./_lib/auth.mts"
import { luckyProducts } from "./_lib/luckyfresh.mts"
import { getProduct, changePrice, stopSale } from "./_lib/coupang.mts"
import { ncall } from "./_lib/naver.mts"
const J = (x: any) => new Response(JSON.stringify(x), { headers: { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*" } })
function priceOf(supply: number, s: any) {
  const d = { marginRate: 0.15, extraShipping: 0, coupangFee: 0.106, naverSalesFee: 0.0273, naverPayFee: 0.033, vatOnFee: 0.1, roundUnit: 100, sameMarketPrice: 1, ...(s || {}) }
  const cost = supply + Number(d.extraShipping || 0), unit = Number(d.roundUnit || 100), up = (x: number) => Math.ceil(x / unit) * unit
  const cp = up(cost / (1 - d.coupangFee * (1 + d.vatOnFee) - d.marginRate)), np = up(cost / (1 - (d.naverSalesFee + d.naverPayFee) * (1 + d.vatOnFee) - d.marginRate))
  return Number(d.sameMarketPrice) ? Math.max(cp, np) : cp
}
export default async (req: Request) => {
  const u = new URL(req.url)
  const tok = Netlify.env.get("D1207D_TOKEN") || ""
  if (!tok || u.searchParams.get("t") !== tok) return new Response("no", { status: 404 })
  const st = getStore({ name: "admin-settings", consistency: "strong" })
  const vendors = getStore({ name: "admin-vendors", consistency: "strong" })
  const a = u.searchParams.get("a")
  try {
    if (a === "stop") {
      // 공지로 품절 예정·긴급 품절인 옵션을 쿠팡에서 바로 판매중지 (삭제 아님)
      const { blobs } = await vendors.list()
      const v: any = (await Promise.all(blobs.map((b) => vendors.get(b.key, { type: "json" })))).filter(Boolean).find((x: any) => x.lucky)
      const pick = (x: any) => /돌산갓|청갓\/홍갓|GAP인증 황금향/.test(String(x.luckyProductName)) || (/^국내산 골드키위$/.test(String(x.luckyProductName)) && /주스용|못난이/.test(String(x.name)))
      const out: any[] = []
      for (const x of v.products || []) {
        if (!x.coupangItemId || !pick(x)) continue
        if (u.searchParams.get("dry")) { out.push(x.name); continue }
        const r: any = await stopSale(String(x.coupangItemId)); x.noticeStopped = "2026-12-07"
        out.push(`${x.name}: ${String(r?.code || r?.message || "").slice(0, 40)}`)
      }
      if (!u.searchParams.get("dry")) await vendors.setJSON(v.id, v)
      return J(out)
    }
    if (a === "lower") {
      const cfg: any = await st.get("settings", { type: "json" })
      const reg: any = (await st.get("lucky-reg", { type: "json" })) || { done: {} }
      const re = new RegExp(u.searchParams.get("q") || "논산 설향딸기")
      const pl: any[] = (await luckyProducts(true)).data?.products || []
      const rows: any[] = []
      for (const p of pl.filter((x) => re.test(String(x.name)))) {
        const d = reg.done?.[p.id]; if (!d?.ok) continue
        const byId = new Map<string, any>(); for (const o of p.options || []) byId.set(o.id, o)
        for (const spid of d.sellerProductIds || [d.sellerProductId]) {
          const g: any = await getProduct(String(spid))
          for (const it of g.items || []) {
            const opt = (d.options || []).find((x: any) => String(it.itemName || "").includes(String(x.name).slice(0, 20)))
            const o = opt && byId.get(opt.id); if (!o) { rows.push({ item: it.itemName, note: "옵션 못 찾음" }); continue }
            const supply = Number(o.price) + Number(o.shippingFee || 0), target = priceOf(supply, cfg), cur = Number(it.salePrice)
            const lower = o.status === "판매중" && cur > target * 1.1
            const row: any = { item: it.itemName, supply, cur, target, lower }
            if (lower && a === "lower" && u.searchParams.get("go")) { const r: any = await changePrice(String(it.vendorItemId), target); row.res = String(r?.code || "").slice(0, 20) }
            rows.push(row)
          }
        }
      }
      return J(rows)
    }
    if (a === "nv") {
      const r: any = await ncall("POST", "/v1/products/search", "", { page: Number(u.searchParams.get("p") || 1), size: 100 })
      return J({ total: r.totalElements, items: (r.contents || []).flatMap((c: any) => (c.channelProducts || []).map((p: any) => `${c.originProductNo}|${p.channelProductNo}|${p.statusType}|${p.salePrice}|${p.name}`)) })
    }
    if (a === "nvstat") {
      // 네이버 상품 판매중지 (삭제 아님): nos=원상품번호들
      const out: any[] = []
      for (const no of String(u.searchParams.get("nos") || "").split(",").filter(Boolean)) {
        try { const r: any = await ncall("PUT", `/v1/products/origin-products/${no}/change-status`, "", { statusType: u.searchParams.get("s") || "SUSPENSION" }); out.push({ no, r: JSON.stringify(r).slice(0, 120) }) } catch (e: any) { out.push({ no, err: String(e?.message || e).slice(0, 200) }) }
      }
      return J(out)
    }
    if (a === "nvget") { const r: any = await ncall("GET", `/v2/products/origin-products/${u.searchParams.get("no")}`); const op = r.originProduct || {}; return J({ name: op.name, tags: op.detailAttribute?.seoInfo?.sellerTags, attrs: op.detailAttribute?.productAttributes, cat: op.leafCategoryId, status: op.statusType, price: op.salePrice, opts: (op.detailAttribute?.optionInfo?.optionCombinations || []).map((o: any) => `${o.optionName1}+${o.price}`), cert: op.detailAttribute?.productCertificationInfos, excl: op.detailAttribute?.certificationTargetExcludeContent, ch: r.smartstoreChannelProduct?.channelProductName }) }
    if (a === "nvedit") {
      // 상품명·태그만 바꾼다: no, name, tags(JSON [{code,text}] 또는 [{text}])
      const no = u.searchParams.get("no")
      const r: any = await ncall("GET", `/v2/products/origin-products/${no}`)
      const name = u.searchParams.get("name"); const tags = u.searchParams.get("tags") ? JSON.parse(String(u.searchParams.get("tags"))) : null
      if (name) { r.originProduct.name = name; if (r.smartstoreChannelProduct) r.smartstoreChannelProduct.channelProductName = name; r.originProduct.detailAttribute.seoInfo = { ...(r.originProduct.detailAttribute.seoInfo || {}), pageTitle: name, metaDescription: name } }
      const prices = u.searchParams.get("prices") ? JSON.parse(String(u.searchParams.get("prices"))) : null
      if (prices) { const oc = r.originProduct.detailAttribute.optionInfo.optionCombinations; const full = oc.map((o: any) => Number(prices[o.optionName1] ?? (r.originProduct.salePrice + o.price))); const min = Math.min(...full); r.originProduct.salePrice = min; oc.forEach((o: any, i: number) => (o.price = full[i] - min)) }
      if (tags) r.originProduct.detailAttribute.seoInfo = { ...(r.originProduct.detailAttribute.seoInfo || {}), sellerTags: tags }
      const w: any = await ncall("PUT", `/v2/products/origin-products/${no}`, "", { originProduct: r.originProduct, smartstoreChannelProduct: r.smartstoreChannelProduct })
      return J({ ok: true, r: JSON.stringify(w).slice(0, 300) })
    }
    if (a === "tags") { const r: any = await ncall("GET", "/v2/tags/recommend-tags", `keyword=${encodeURIComponent(String(u.searchParams.get("k")))}`); return J(r) }
    if (a === "nvreg") {
      const job = JSON.parse(String(u.searchParams.get("job") || "{}"))
      const s = await fetch(`${u.origin}/.netlify/functions/lucky-naver-background`, { method: "POST", headers: { "x-internal": internalKey(), "content-type": "application/json" }, body: JSON.stringify({ shipAddr: 200731147, retAddr: 200731147, phone: "01055168254", ...job }) }).then((r) => r.status)
      return J({ started: s })
    }
    if (a === "nvst") { const s: any = await st.get("lucky-naver", { type: "json" }); return J({ running: s?.running, log: s?.log, err: Object.fromEntries(Object.entries<any>(s?.done || {}).filter(([, d]) => d.err).map(([k, d]) => [k, d.err])) }) }
    if (a === "lk") {
      const reg: any = (await st.get("lucky-reg", { type: "json" })) || { done: {} }
      const pl: any[] = (await luckyProducts(false)).data?.products || []
      const re = new RegExp(u.searchParams.get("q") || "딸기|킹스베리")
      return J(pl.filter((p) => re.test(String(p.name))).map((p) => ({ id: p.id, name: p.name, cp: !!reg.done?.[p.id]?.ok, opts: (p.options || []).filter((o: any) => o.status === "판매중").length })))
    }
    return J({ ok: true })
  } catch (e: any) { return J({ err: String(e?.message || e).slice(0, 500) }) }
}
