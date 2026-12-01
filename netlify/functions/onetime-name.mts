// 임시 (2026-12-01): 상품명 정리 실행·결과. 끝나면 지운다.
import { getStore } from "@netlify/blobs"
import { internalKey } from "./_lib/auth.mts"
import { getProduct, categoryMeta } from "./_lib/coupang.mts"
export default async (req: Request) => {
  const u = new URL(req.url)
  const tok = Netlify.env.get("NAME_TOKEN") || ""
  if (!tok || u.searchParams.get("t") !== tok) return new Response("no", { status: 404 })
  if (u.searchParams.get("a") === "run") return Response.json({ started: (await fetch(u.origin + "/.netlify/functions/onetime-name-background", { method: "POST", headers: { "x-internal": internalKey() } })).status })
  if (u.searchParams.get("a") === "dbg") {
    const p: any = await getProduct(u.searchParams.get("sp") || "16476154007")
    const it = (p.items || [])[0] || {}
    const meta: any = await categoryMeta(String(p.displayCategoryCode))
    const { contents, images, ...rest } = it
    return new Response(JSON.stringify({ top: Object.fromEntries(Object.entries(p).filter(([k]) => k !== "items")), item: rest, meta: (meta?.attributes || []).map((a: any) => [a.attributeTypeName, a.required, a.exposed, a.dataType, a.basicUnit, a.groupNumber]) }), { headers: { "content-type": "application/json; charset=utf-8" } })
  }
  return new Response(JSON.stringify(await getStore({ name: "admin-settings", consistency: "strong" }).get("name-fix", { type: "json" })), { headers: { "content-type": "application/json; charset=utf-8" } })
}
