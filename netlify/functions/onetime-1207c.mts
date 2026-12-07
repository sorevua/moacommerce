// 임시 (2026-12-07): 공급가가 크게 내린 행운 상품(수입 체리·레드 자몽)의 쿠팡 판매가를 마진 15% 기준으로 내린다 (사장님 지시). 끝나면 지운다.
import { getStore } from "@netlify/blobs"
import { luckyProducts } from "./_lib/luckyfresh.mts"
import { getProduct, changePrice, fetchOrdersheets } from "./_lib/coupang.mts"
const J = (x: any) => new Response(JSON.stringify(x), { headers: { "content-type": "application/json; charset=utf-8" } })
function priceOf(supply: number, s: any) {
  const d = { marginRate: 0.15, extraShipping: 0, coupangFee: 0.106, naverSalesFee: 0.0273, naverPayFee: 0.033, vatOnFee: 0.1, roundUnit: 100, sameMarketPrice: 1, ...(s || {}) }
  const cost = supply + Number(d.extraShipping || 0), unit = Number(d.roundUnit || 100), up = (x: number) => Math.ceil(x / unit) * unit
  const cp = up(cost / (1 - d.coupangFee * (1 + d.vatOnFee) - d.marginRate)), np = up(cost / (1 - (d.naverSalesFee + d.naverPayFee) * (1 + d.vatOnFee) - d.marginRate))
  return Number(d.sameMarketPrice) ? Math.max(cp, np) : cp
}
export default async (req: Request) => {
  const u = new URL(req.url)
  const tok = Netlify.env.get("D1207C_TOKEN") || ""
  if (!tok || u.searchParams.get("t") !== tok) return new Response("no", { status: 404 })
  const st = getStore({ name: "admin-settings", consistency: "strong" })
  const a = u.searchParams.get("a")
  try {
    if (a === "o") {
      const out: any[] = []
      for (const s of ["ACCEPT", "INSTRUCT", "DEPARTURE", "DELIVERING", "FINAL_DELIVERY"]) {
        const l = await fetchOrdersheets(s, -30)
        for (const o of l) for (const it of o.orderItems || []) out.push({ s, at: o.orderedAt, name: `${it.sellerProductName} / ${it.sellerProductItemName}`, qty: it.shippingCount, price: it.salesPrice, total: it.orderPrice })
      }
      return J(out)
    }
    const cfg: any = await st.get("settings", { type: "json" })
    const reg: any = (await st.get("lucky-reg", { type: "json" })) || { done: {} }
    const re = new RegExp(u.searchParams.get("q") || "체리|자몽")
    const ratio = Number(u.searchParams.get("r") || 1.1)
    const pl: any[] = (await luckyProducts(true)).data?.products || []
    const rows: any[] = []
    for (const p of pl.filter((x) => re.test(String(x.name)))) {
      const d = reg.done?.[p.id]
      if (!d?.ok) { rows.push({ p: p.name, note: "쿠팡 미등록" }); continue }
      const byName = new Map<string, any>(); for (const o of p.options || []) byName.set(o.id, o)
      for (const spid of d.sellerProductIds || [d.sellerProductId]) {
        const g: any = await getProduct(String(spid))
        for (const it of g.items || []) {
          const opt = (d.options || []).find((x: any) => String(it.itemName || "").includes(String(x.name).slice(0, 20)))
          const o = opt && byName.get(opt.id)
          if (!o) { rows.push({ p: p.name, item: it.itemName, cur: it.salePrice, note: "공급 옵션 못 찾음" }); continue }
          const supply = Number(o.price) + Number(o.shippingFee || 0), target = priceOf(supply, cfg), cur = Number(it.salePrice)
          const lower = o.status === "판매중" && cur > target * ratio
          const row: any = { p: p.name, item: it.itemName, supply, cur, target, lower }
          if (lower && a === "apply") { const r: any = await changePrice(String(it.vendorItemId), target); row.res = String(r?.code || r?.message || "").slice(0, 60) }
          rows.push(row)
        }
      }
    }
    return J(rows)
  } catch (e: any) { return J({ err: String(e?.message || e).slice(0, 500) }) }
}
