// 임시 (2026-12-09): 행운 공지 반영 — 석류 원산지(우즈베키스탄/미국), 무농약 딸기 인하(쿠팡·네이버), 파인애플 신규 쿠팡 등록. 끝나면 지운다.
import { getStore } from "@netlify/blobs"
import { internalKey } from "./_lib/auth.mts"
import { luckyProducts } from "./_lib/luckyfresh.mts"
import { getProduct, changePrice, call } from "./_lib/coupang.mts"
import { ncall } from "./_lib/naver.mts"
const J = (x: any) => new Response(JSON.stringify(x), { headers: { "content-type": "application/json; charset=utf-8" } })
const clean = (x: string) => String(x || "").replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}✅]/gu, "").replace(/맛없으면\s*환불/g, "").replace(/\s{2,}/g, " ").trim()
function priceOf(supply: number, s: any) {
  const d = { marginRate: 0.15, extraShipping: 0, coupangFee: 0.106, naverSalesFee: 0.0273, naverPayFee: 0.033, vatOnFee: 0.1, roundUnit: 100, sameMarketPrice: 1, ...(s || {}) }
  const cost = supply + Number(d.extraShipping || 0), unit = Number(d.roundUnit || 100), up = (x: number) => Math.ceil(x / unit) * unit
  const cp = up(cost / (1 - d.coupangFee * (1 + d.vatOnFee) - d.marginRate)), np = up(cost / (1 - (d.naverSalesFee + d.naverPayFee) * (1 + d.vatOnFee) - d.marginRate))
  return Number(d.sameMarketPrice) ? Math.max(cp, np) : cp
}
export default async (req: Request) => {
  const u = new URL(req.url)
  const tok = Netlify.env.get("D1209_TOKEN") || ""
  if (!tok || u.searchParams.get("t") !== tok) return new Response("no", { status: 404 })
  const st = getStore({ name: "admin-settings", consistency: "strong" })
  const a = u.searchParams.get("a"), go = !!u.searchParams.get("go")
  const bg = (fn: string, body: any) => fetch(`${u.origin}/.netlify/functions/${fn}`, { method: "POST", headers: { "x-internal": internalKey(), "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.status)
  try {
    const reg: any = (await st.get("lucky-reg", { type: "json" })) || { done: {} }
    const cfg: any = await st.get("settings", { type: "json" })
    if (a === "origin") {
      // 석류: 고시정보의 원산지 항목만 바꾼다
      const out: any[] = []
      const pl: any[] = (await luckyProducts(false)).data?.products || []
      for (const p of pl.filter((x) => /석류/.test(String(x.name)))) {
        const d = reg.done?.[p.id]; if (!d?.ok) continue
        for (const spid of d.sellerProductIds || [d.sellerProductId]) {
          const g: any = await getProduct(String(spid))
          const before: string[] = []
          for (const it of g.items || []) for (const n of it.notices || []) if (/원산지/.test(String(n.noticeCategoryDetailName))) { before.push(n.content); n.content = "우즈베키스탄, 미국" }
          if (!go) { out.push({ spid, name: p.name, before }); continue }
          g.requested = true
          const r: any = await call("PUT", "/v2/providers/seller_api/apis/api/v1/marketplace/seller-products", "", g)
          out.push({ spid, before, r: String(r?.code || "") + " " + String(r?.message || "").slice(0, 120) })
        }
      }
      return J(out)
    }
    if (a === "lower") {
      const re = new RegExp(u.searchParams.get("q") || "무농약인증 (설향|홍희)")
      const pl: any[] = (await luckyProducts(true)).data?.products || []
      const rows: any[] = []
      for (const p of pl.filter((x) => re.test(String(x.name)))) {
        const d = reg.done?.[p.id]; if (!d?.ok) continue
        const byId = new Map<string, any>(); for (const o of p.options || []) byId.set(o.id, o)
        for (const spid of d.sellerProductIds || [d.sellerProductId]) {
          const g: any = await getProduct(String(spid))
          for (const it of g.items || []) {
            const opt = (d.options || []).find((x: any) => String(it.itemName || "").includes(String(x.name).slice(0, 20)))
            const o = opt && byId.get(opt.id); if (!o) { rows.push({ p: p.name, item: it.itemName, note: "옵션 못 찾음" }); continue }
            const supply = Number(o.price) + Number(o.shippingFee || 0), target = priceOf(supply, cfg), cur = Number(it.salePrice)
            const lower = o.status === "판매중" && cur > target * 1.1
            const row: any = { p: p.name, item: it.itemName, supply, cur, target, lower }
            if (lower && go) { const r: any = await changePrice(String(it.vendorItemId), target); row.res = String(r?.code || "").slice(0, 20) }
            rows.push(row)
          }
        }
      }
      return J(rows)
    }
    if (a === "nvlower") {
      // 네이버: lucky-naver 로 올린 딸기 상품의 옵션가를 새 공급가 기준(마진 15%)으로 — 10% 넘게 비쌀 때만 내림
      const nv: any = (await st.get("lucky-naver", { type: "json" })) || { done: {} }
      const re = new RegExp(u.searchParams.get("q") || "홍희|설향 딸기")
      const pl: any[] = (await luckyProducts(true)).data?.products || []
      const out: any[] = []
      for (const [id, d] of Object.entries<any>(nv.done || {})) {
        const p = pl.find((x) => x.id === id); if (!p || !re.test(String(d.name || p.name))) continue
        const supplyOf = (nm: string) => { const o = (p.options || []).find((o: any) => clean(`${o.name}${o.prefixName ? " " + o.prefixName : ""}`).slice(0, 25) === nm); return o ? { s: Number(o.price) + Number(o.shippingFee || 0), on: o.status === "판매중" } : null }
        for (const [pname, part] of Object.entries<any>(d.parts || {})) {
          const r: any = await ncall("GET", `/v2/products/origin-products/${part.originProductNo}`)
          const op = r.originProduct, oc = op.detailAttribute.optionInfo.optionCombinations
          const full = oc.map((o: any) => op.salePrice + o.price)
          const tgt = oc.map((o: any, i: number) => { const s = supplyOf(o.optionName1); if (!s) return full[i]; const t = priceOf(s.s, cfg); return full[i] > t * 1.1 ? t : full[i] })
          const row: any = { pname, no: part.originProductNo, before: oc.map((o: any, i: number) => `${o.optionName1}=${full[i]}`), after: tgt }
          if (go && tgt.some((t: number, i: number) => t !== full[i])) {
            const min = Math.min(...tgt); op.salePrice = min; oc.forEach((o: any, i: number) => (o.price = tgt[i] - min))
            const w: any = await ncall("PUT", `/v2/products/origin-products/${part.originProductNo}`, "", { originProduct: op, smartstoreChannelProduct: r.smartstoreChannelProduct })
            row.res = JSON.stringify(w).slice(0, 60)
          }
          out.push(row)
        }
      }
      return J(out)
    }
    if (a === "lk") {
      const pl: any[] = (await luckyProducts(true)).data?.products || []
      const re = new RegExp(u.searchParams.get("q") || "파인애플")
      return J(pl.filter((p) => re.test(String(p.name))).map((p: any) => ({ id: p.id, name: p.name, photo: p.photoDriveLink, reg: !!reg.done?.[p.id]?.ok, opts: (p.options || []).map((o: any) => `${o.name} ${o.prefixName || ""}|${o.price}+${o.shippingFee}|${o.status}`) })))
    }
    if (a === "creg") {
      const job = JSON.parse(u.searchParams.get("job") || "{}")
      return J({ started: await bg("lucky-register-background", { retry: true, batch: 2, templateId: "16419735114", requestApproval: true, shipDays: 1, outboundShippingPlaceCode: 25572192, returnCenterCode: "1002729419", deliveryCompanyCode: "CJGLS", ...job }) })
    }
    if (a === "st") { const ids = String(u.searchParams.get("ids") || "").split(","); return J({ running: reg.running, items: ids.map((i) => reg.done?.[i] ? { ok: reg.done[i].ok, spids: reg.done[i].sellerProductIds, err: reg.done[i].error } : null) }) }
    if (a === "link") return J({ started: await bg("lucky-register-background", { mode: "link", shipDays: 1 }) })
    if (a === "watch") return J({ started: await bg("lucky-watch-background", {}) })
    return J({ ok: true })
  } catch (e: any) { return J({ err: String(e?.message || e).slice(0, 500) }) }
}
