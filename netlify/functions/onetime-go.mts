// 임시 (2026-12-01): 국내산 냉이 신규 등록(쿠팡). 끝나면 지운다.
import { getStore } from "@netlify/blobs"
import { internalKey } from "./_lib/auth.mts"
import { luckyProducts } from "./_lib/luckyfresh.mts"
const F = [["1I2iGPclN_58n-X5G-ZbzO-hx6Qv3NUzP","냉이 썸네일.png"],["1SoR2CGA-WHdM85OcihvIZncMQFVQjW_Z","국내산_냉이_상세.jpg"],["1OWlLHrEC0wOt6buY6TUD2eSimncZY-Ic","산지.jpg"],["1NoWbaNp9X8m7EFM0NfXz0aBCJQ1FBpAQ","상세컷1.jpg"],["1_477NNtblCUi4eOctZmBbXSyeoVlminU","상세컷2.jpg"],["1RIvK5VfofD9BKA2-U4kqkrDawUc1uHj6","상세컷3.jpg"],["1yxXDq3ffn3fYS2lATR85PJN2btoZh4pO","상세컷4.jpg"],["1mG9kzKnpE8yQjevaC2XP_QEo0XRKh8Gb","상세컷5.jpg"],["1Pi4n87X52L-HnTpRfiXNpB1ubx0RsNZf","상세컷6.jpg"],["1lpfsv9KGW3I8rLaGXLRFyHg9wfCBFM9U","상세컷7.jpg"],["1jAWrKZt0UiJcj7tinlJHE2bPb6a6EL4E","상세컷8.jpg"],["1yUaFzIwFFCMGDrIjxbQaPw-iurG0-KtW","포장.jpg"]].map(([id, name]) => ({ id, name }))
export default async (req: Request) => {
  const u = new URL(req.url)
  const tok = Netlify.env.get("ONETIME_TOKEN") || ""
  if (!tok || u.searchParams.get("t") !== tok) return new Response("no", { status: 404 })
  const st = getStore({ name: "admin-settings", consistency: "strong" })
  const a = u.searchParams.get("a"), out: any = {}
  const bg = (fn: string, body: any) => fetch(`${u.origin}/.netlify/functions/${fn}`, { method: "POST", headers: { "x-internal": internalKey(), "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.status)
  try {
    const reg: any = (await st.get("lucky-reg", { type: "json" })) || { done: {} }
    const p = ((await luckyProducts(true)).data?.products || []).find((x: any) => /냉이/.test(x.name))
    if (!p) throw new Error("행운 목록에 냉이 없음")
    out.p = { id: p.id, name: p.name, opts: (p.options || []).map((o: any) => `${o.name}|${o.price}+${o.shippingFee}|${o.status}`) }
    if (a === "reg") {
      if (reg.done[p.id]?.ok) return Response.json({ already: reg.done[p.id] })
      out.started = await bg("lucky-register-background", { retry: true, batch: 1, productIds: [p.id], noRemote: [p.id],
        parts: { [p.id]: [{ suffix: "A", name: "국내산 햇냉이", match: ".", main: "썸네일", facts: "국내산(충남 서산 등) 냉이. 향긋한 제철 나물로 된장국·무침 등에 활용. 받으신 뒤 냉장 보관하세요. 제주·도서산간 배송 불가.", files: F }] },
        templateId: "16419735114", requestApproval: true, shipDays: 1, outboundShippingPlaceCode: 25572192, returnCenterCode: "1002729419", deliveryCompanyCode: "CJGLS" })
    }
    if (a === "st") { out.running = reg.running; out.error = reg.error; out.item = reg.done[p.id] }
    if (a === "link") out.started = await bg("lucky-register-background", { mode: "link", shipDays: 1 })
  } catch (e: any) { out.err = String(e?.message || e).slice(0, 400) }
  return new Response(JSON.stringify(out, null, 1), { headers: { "content-type": "application/json; charset=utf-8" } })
}
