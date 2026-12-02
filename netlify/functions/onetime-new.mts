// 임시 (2026-12-02): 킹스베리·유기농 그린키위 쿠팡 등록 + 킹스베리 네이버 등록. 끝나면 지운다.
import { getStore } from "@netlify/blobs"
import { internalKey } from "./_lib/auth.mts"
import { luckyProducts } from "./_lib/luckyfresh.mts"
import { ncall } from "./_lib/naver.mts"
const J = (x: any) => new Response(JSON.stringify(x), { headers: { "content-type": "application/json; charset=utf-8" } })
const RE = /킹스베리|유기농.*(그린키위|참다래)|(그린키위|참다래).*유기농/
export default async (req: Request) => {
  const u = new URL(req.url)
  const tok = Netlify.env.get("NEW_TOKEN") || ""
  if (!tok || u.searchParams.get("t") !== tok) return new Response("no", { status: 404 })
  const st = getStore({ name: "admin-settings", consistency: "strong" })
  const a = u.searchParams.get("a")
  const bg = (fn: string, body: any) => fetch(`${u.origin}/.netlify/functions/${fn}`, { method: "POST", headers: { "x-internal": internalKey(), "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.status)
  try {
    const pl: any[] = (await luckyProducts(a === "lk")).data?.products || []
    const mine = pl.filter((p) => RE.test(String(p.name)))
    if (a === "lk") { const reg: any = (await st.get("lucky-reg", { type: "json" })) || { done: {} }; return J(mine.map((p) => ({ id: p.id, name: p.name, photo: p.photoDriveLink, reg: reg.done?.[p.id], opts: (p.options || []).map((o: any) => `${o.name} ${o.prefixName || ""}|${o.price}+${o.shippingFee}|${o.status}`) }))) }
    if (a === "creg") {
      const ids = mine.map((p) => p.id)
      const berry = mine.filter((p) => /킹스베리/.test(p.name)).map((p) => p.id)
      return J({ ids, started: await bg("lucky-register-background", { retry: true, batch: 2, productIds: ids, split: true, noRemote: berry, templateId: "16419735114", requestApproval: true, shipDays: 1, outboundShippingPlaceCode: 25572192, returnCenterCode: "1002729419", deliveryCompanyCode: "CJGLS" }) })
    }
    if (a === "creg2") return J({ started: await bg("lucky-register-background", { retry: true, batch: 2, templateId: "16419735114", requestApproval: true, shipDays: 1, outboundShippingPlaceCode: 25572192, returnCenterCode: "1002729419", deliveryCompanyCode: "CJGLS", ...JSON.parse(u.searchParams.get("job") || "{}") }) })
    if (a === "cst") { const r: any = await st.get("lucky-reg", { type: "json" }); return J({ running: r.running, error: r.error, items: mine.map((p) => r.done?.[p.id]) }) }
    if (a === "link") return J({ started: await bg("lucky-register-background", { mode: "link", shipDays: 1 }) })
    if (a === "n") return J(await ncall((u.searchParams.get("m") || "GET") as any, u.searchParams.get("p") || "/", u.searchParams.get("q") || "", u.searchParams.get("b") ? JSON.parse(u.searchParams.get("b")!) : undefined))
    if (a === "nreg") return J({ started: await bg("lucky-naver-background", JSON.parse(u.searchParams.get("job") || "{}")) })
    if (a === "nst") { const r: any = await st.get("lucky-naver", { type: "json" }); return J({ running: r.running, log: r.log, items: mine.map((p) => r.done?.[p.id]) }) }
    return J({ ok: true })
  } catch (e: any) { return J({ err: String(e?.message || e).slice(0, 500) }) }
}
