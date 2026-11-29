// 임시 (2026-11-29): 자동가격조정 켠 뒤 행운 상품 쿠팡 판매가 점검 실행·결과 보기. 끝나면 지운다.
import { getStore } from "@netlify/blobs"
import { internalKey } from "./_lib/auth.mts"
export default async (req: Request) => {
  const u = new URL(req.url)
  const tok = Netlify.env.get("ONETIME_TOKEN") || ""
  if (!tok || u.searchParams.get("t") !== tok) return new Response("no", { status: 404 })
  if (u.searchParams.get("a") === "run") return Response.json({ started: (await fetch(u.origin + "/.netlify/functions/lucky-price-audit-background", { method: "POST", headers: { "x-internal": internalKey() } })).status })
  const r: any = (await getStore({ name: "admin-settings", consistency: "strong" }).get("lucky-price-audit", { type: "json" })) || {}
  return new Response(JSON.stringify({ day: r.day, running: r.running, checked: Object.keys(r.seen || {}).length, left: r.left, total: r.total, finished: r.finished, raised: r.raised, loss: r.loss, errors: (r.errors || []).slice(0, 30), errCount: (r.errors || []).length }), { headers: { "content-type": "application/json; charset=utf-8" } })
}
