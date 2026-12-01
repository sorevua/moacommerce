// 임시 (2026-12-01): 카테고리 점검 실행·결과 보기. 끝나면 지운다.
import { getStore } from "@netlify/blobs"
import { internalKey } from "./_lib/auth.mts"
import { predictCategory } from "./_lib/coupang.mts"
export default async (req: Request) => {
  const u = new URL(req.url)
  const tok = Netlify.env.get("CAT_TOKEN") || ""
  if (!tok || u.searchParams.get("t") !== tok) return new Response("no", { status: 404 })
  if (u.searchParams.get("a") === "run") return Response.json({ started: (await fetch(u.origin + "/.netlify/functions/onetime-cat-background", { method: "POST", headers: { "x-internal": internalKey() } })).status })
  const a = u.searchParams.get("a")
  if (a === "pred") { const out: any = {}; for (const q of (u.searchParams.get("q") || "").split(",")) out[q] = await predictCategory(q); return new Response(JSON.stringify(out), { headers: { "content-type": "application/json; charset=utf-8" } }) }
  if (a === "fix") return Response.json({ started: (await fetch(u.origin + "/.netlify/functions/onetime-cat-background", { method: "POST", headers: { "x-internal": internalKey(), "content-type": "application/json" }, body: JSON.stringify({ fix: JSON.parse(u.searchParams.get("f") || "[]") }) })).status })
  if (a === "fr") return new Response(JSON.stringify(await getStore({ name: "admin-settings", consistency: "strong" }).get("cat-fix", { type: "json" })), { headers: { "content-type": "application/json; charset=utf-8" } })
  const r: any = (await getStore({ name: "admin-settings", consistency: "strong" }).get("cat-audit", { type: "json" })) || {}
  return new Response(JSON.stringify({ running: r.running, n: (r.rows || []).length, errors: r.errors, rows: (r.rows || []).map((x: any) => x.join("|")) }), { headers: { "content-type": "application/json; charset=utf-8" } })
}
