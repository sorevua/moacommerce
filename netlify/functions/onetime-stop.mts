// 임시 (2026-12-01): 청무화과 긴급 품절 → 쿠팡 판매중지(삭제 아님). 끝나면 지운다.
import { getStore } from "@netlify/blobs"
import { getProduct, stopSale } from "./_lib/coupang.mts"
export default async (req: Request) => {
  const u = new URL(req.url)
  const tok = Netlify.env.get("STOP_TOKEN") || ""
  if (!tok || u.searchParams.get("t") !== tok) return new Response("no", { status: 404 })
  const out: any = { stopped: [], naver: [] }
  try {
    const p: any = await getProduct("16477942887")
    out.name = p.sellerProductName
    for (const it of p.items || []) {
      const r: any = await stopSale(String(it.vendorItemId))
      out.stopped.push(`${it.itemName} ${it.vendorItemId}: ${String(r?.code || "")} ${String(r?.message || "").slice(0, 80)}`)
    }
    const vs = getStore({ name: "admin-vendors", consistency: "strong" })
    const { blobs } = await vs.list()
    const v: any = (await Promise.all(blobs.map((b) => vs.get(b.key, { type: "json" })))).filter(Boolean).find((x: any) => x.lucky)
    out.naver = (v?.products || []).filter((x: any) => /청무화과/.test(x.name)).map((x: any) => `${x.name} naver:${x.naverItemId || "-"} coupang:${x.coupangItemId || "-"}`)
  } catch (e: any) { out.err = String(e?.message || e).slice(0, 300) }
  return new Response(JSON.stringify(out), { headers: { "content-type": "application/json; charset=utf-8" } })
}
