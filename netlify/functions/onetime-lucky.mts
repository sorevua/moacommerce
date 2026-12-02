// 임시 (2026-12-02): 행운 공지 반영 — 점검 실행, 왕방울토마토 판매중지, 행운 상품 조회. 끝나면 지운다.
import { getStore } from "@netlify/blobs"
import { internalKey } from "./_lib/auth.mts"
import { luckyProducts } from "./_lib/luckyfresh.mts"
import { getProduct, stopSale, call } from "./_lib/coupang.mts"
const J = (x: any) => new Response(JSON.stringify(x), { headers: { "content-type": "application/json; charset=utf-8" } })
export default async (req: Request) => {
  const u = new URL(req.url)
  const tok = Netlify.env.get("LUCKY_TOKEN") || ""
  if (!tok || u.searchParams.get("t") !== tok) return new Response("no", { status: 404 })
  const a = u.searchParams.get("a")
  if (a === "watch") return J({ started: (await fetch(u.origin + "/.netlify/functions/lucky-watch-background", { method: "POST", headers: { "x-internal": internalKey() }, body: "{}" })).status })
  if (a === "wr") { const s = getStore({ name: "admin-settings", consistency: "strong" }); return J({ last: await s.get("lucky-watch-last", { type: "json" }), log: ((await s.get("lucky-watch", { type: "json" })) || [])[0] }) }
  if (a === "stop") {
    const p: any = await getProduct(u.searchParams.get("sp") || "")
    const out: string[] = []
    for (const it of p.items || []) { const r: any = await stopSale(String(it.vendorItemId)); out.push(`${p.sellerProductName} ${it.itemName}: ${r?.code || ""} ${String(r?.message || "").slice(0, 60)}`) }
    return J(out)
  }
  if (a === "gat") {
    // 2026-12-02 행운 공지: 여수 돌산갓 1단 2.5kg내외 → 2kg내외. 우리 표기(3kg)도 같이 바로잡는다
    const p: any = await getProduct("16460055090")
    const W: Record<string, [string, number]> = { "1단": ["1단 (2kg내외)", 2], "2단": ["2단 (총 4kg내외)", 4], "3단": ["3단 (총 6kg내외)", 6] }
    for (const it of p.items || []) {
      const k = Object.keys(W).find((x) => String(it.itemName).startsWith(x)); if (!k) continue
      const [nm, kg] = W[k]
      it.itemName = nm
      for (const at of it.attributes || []) {
        if (at.attributeTypeName === "총 중량(g)") at.attributeValueName = `${kg}kg`
        if (at.attributeTypeName === "개당 중량") at.attributeValueName = `${kg * 1000}g`
      }
      for (const n of it.notices || []) n.content = String(n.content).replace("1단 3kg내외", "1단 2kg내외").replace("2단 총 6kg내외", "2단 총 4kg내외").replace("3단 총 9kg내외", "3단 총 6kg내외")
    }
    p.requested = true
    const r: any = await call("PUT", "/v2/providers/seller_api/apis/api/v1/marketplace/seller-products", "", p)
    return J({ code: r?.code, message: r?.message })
  }
  if (a === "item") { const p: any = await getProduct(u.searchParams.get("sp") || ""); return J({ name: p.sellerProductName, items: (p.items || []).map((it: any) => [it.itemName, it.salePrice, (it.attributes || []).filter((x: any) => x.attributeValueName).map((x: any) => `${x.attributeTypeName}=${x.attributeValueName}`).join(";"), (it.notices || []).map((n: any) => n.content).join(" / ").slice(0, 300)]) }) }
  const q = u.searchParams.get("q") || ""
  const pl: any[] = (await luckyProducts(true)).data?.products || []
  return J(pl.filter((p) => String(p.name || "").includes(q)).map((p) => ({ name: p.name, options: (p.options || []).map((o: any) => [o.name, o.price, o.shippingFee, o.status]) })))
}
