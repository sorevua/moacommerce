// 임시 (2026-12-07): 이미 등록된 행운 상품의 새 옵션(곶감 26·21·22호, 대추방울 혼합과)을 새 쿠팡 상품으로 등록. 끝나면 지운다.
import { getStore } from "@netlify/blobs"
import { internalKey } from "./_lib/auth.mts"
const J = (x: any) => new Response(JSON.stringify(x), { headers: { "content-type": "application/json; charset=utf-8" } })
export default async (req: Request) => {
  const u = new URL(req.url)
  const tok = Netlify.env.get("D1207B_TOKEN") || ""
  if (!tok || u.searchParams.get("t") !== tok) return new Response("no", { status: 404 })
  const st = getStore({ name: "admin-settings", consistency: "strong" })
  const a = u.searchParams.get("a")
  const ids = (u.searchParams.get("ids") || "").split(",").filter(Boolean)
  const bg = (fn: string, body: any) => fetch(`${u.origin}/.netlify/functions/${fn}`, { method: "POST", headers: { "x-internal": internalKey(), "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.status)
  try {
    const reg: any = (await st.get("lucky-reg", { type: "json" })) || { done: {} }
    if (a === "d") return J(ids.map((id) => reg.done?.[id] || null))
    if (a === "creg") {
      const job = JSON.parse(u.searchParams.get("job") || "{}")
      for (const id of job.productIds || []) if (reg.done?.[id]) { reg.done[id].ok = false; reg.done[id].tries = 0; reg.done[id].error = "" ; reg.done[id].reopen = true }
      await st.setJSON("lucky-reg", reg)
      return J({ started: await bg("lucky-register-background", { retry: true, batch: 2, templateId: "16419735114", requestApproval: true, shipDays: 1, outboundShippingPlaceCode: 25572192, returnCenterCode: "1002729419", deliveryCompanyCode: "CJGLS", ...job }) })
    }
    if (a === "link") return J({ started: await bg("lucky-register-background", { mode: "link", shipDays: 1 }) })
    return J({ ok: true })
  } catch (e: any) { return J({ err: String(e?.message || e).slice(0, 500) }) }
}
