// 임시 (2026-11-30): 블루베리·석류 공급가 인상 반영(점검 실행), 키위 옵션 이름 확인. 끝나면 지운다.
import { getStore } from "@netlify/blobs"
import { internalKey } from "./_lib/auth.mts"
import { luckyProducts } from "./_lib/luckyfresh.mts"
const J = (x: any) => new Response(JSON.stringify(x), { headers: { "content-type": "application/json; charset=utf-8" } })
export default async (req: Request) => {
  const u = new URL(req.url)
  const tok = Netlify.env.get("ONETIME_TOKEN") || ""
  if (!tok || u.searchParams.get("t") !== tok) return new Response("no", { status: 404 })
  const a = u.searchParams.get("a")
  if (a === "watch") return J({ started: (await fetch(u.origin + "/.netlify/functions/lucky-watch-background", { method: "POST", headers: { "x-internal": internalKey() }, body: "{}" })).status })
  if (a === "wr") { const s = getStore({ name: "admin-settings", consistency: "strong" }); return J({ last: await s.get("lucky-watch-last", { type: "json" }), log: ((await s.get("lucky-watch", { type: "json" })) || [])[0] }) }
  const q = u.searchParams.get("q") || "키위"
  const pl: any[] = (await luckyProducts(true)).data?.products || []
  return J(pl.filter((p) => String(p.name || "").includes(q)).map((p) => ({ name: p.name, options: (p.options || []).map((o: any) => [o.name, o.price, o.shippingFee, o.status]) })))
}
