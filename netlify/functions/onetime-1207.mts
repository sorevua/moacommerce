// 임시 (2026-12-07): 행운 공지 반영 — 점검 실행, 신규 상품(경산 건대추·봄동) 쿠팡 등록. 끝나면 지운다.
import { getStore } from "@netlify/blobs"
import { internalKey } from "./_lib/auth.mts"
import { luckyProducts } from "./_lib/luckyfresh.mts"
const J = (x: any) => new Response(JSON.stringify(x), { headers: { "content-type": "application/json; charset=utf-8" } })
export default async (req: Request) => {
  const u = new URL(req.url)
  const tok = Netlify.env.get("D1207_TOKEN") || ""
  if (!tok || u.searchParams.get("t") !== tok) return new Response("no", { status: 404 })
  const st = getStore({ name: "admin-settings", consistency: "strong" })
  const a = u.searchParams.get("a")
  const bg = (fn: string, body: any) => fetch(`${u.origin}/.netlify/functions/${fn}`, { method: "POST", headers: { "x-internal": internalKey(), "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.status)
  try {
    if (a === "watch") return J({ started: await bg("lucky-watch-background", {}) })
    if (a === "wr") return J({ last: await st.get("lucky-watch-last", { type: "json" }), log: ((await st.get("lucky-watch", { type: "json" })) || [])[0] })
    if (a === "link") return J({ started: await bg("lucky-register-background", { mode: "link", shipDays: 1 }) })
    const reg: any = (await st.get("lucky-reg", { type: "json" })) || { done: {} }
    const pl: any[] = (await luckyProducts(a === "lk")).data?.products || []
    const re = new RegExp(u.searchParams.get("q") || "건대추|봄동")
    const mine = pl.filter((p) => re.test(String(p.name)))
    if (a === "lk") return J(mine.map((p: any) => ({ id: p.id, name: p.name, photo: p.photoDriveLink, reg: !!reg.done?.[p.id]?.ok, opts: (p.options || []).map((o: any) => `${o.id}|${o.name} ${o.prefixName || ""}|${o.price}+${o.shippingFee}|${o.status}`) })))
    if (a === "creg") {
      const job = JSON.parse(u.searchParams.get("job") || "{}")
      for (const [id, parts] of Object.entries<any>(job.parts || {})) { const p = pl.find((x) => x.id === id); for (const c of parts) if (!c.folder && !c.files) c.folder = p?.photoDriveLink }
      return J({ started: await bg("lucky-register-background", { retry: true, batch: 2, templateId: "16419735114", requestApproval: true, shipDays: 1, outboundShippingPlaceCode: 25572192, returnCenterCode: "1002729419", deliveryCompanyCode: "CJGLS", ...job }) })
    }
    if (a === "st") return J({ running: reg.running, error: reg.error, items: mine.map((p: any) => reg.done?.[p.id] || null) })
    return J({ ok: true })
  } catch (e: any) { return J({ err: String(e?.message || e).slice(0, 500) }) }
}
