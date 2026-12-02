// 임시 (2026-12-02): 감말랭이·무농약 홍희딸기 쿠팡 등록. 끝나면 지운다.
import { getStore } from "@netlify/blobs"
import { internalKey } from "./_lib/auth.mts"
import { luckyProducts } from "./_lib/luckyfresh.mts"
const J = (x: any) => new Response(JSON.stringify(x), { headers: { "content-type": "application/json; charset=utf-8" } })
export default async (req: Request) => {
  const u = new URL(req.url)
  const tok = Netlify.env.get("NEW2_TOKEN") || ""
  if (!tok || u.searchParams.get("t") !== tok) return new Response("no", { status: 404 })
  const st = getStore({ name: "admin-settings", consistency: "strong" })
  const a = u.searchParams.get("a")
  const bg = (fn: string, body: any) => fetch(`${u.origin}/.netlify/functions/${fn}`, { method: "POST", headers: { "x-internal": internalKey(), "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.status)
  try {
    const pl: any[] = (await luckyProducts(a === "lk")).data?.products || []
    const gam = pl.find((p) => /감말랭이/.test(p.name)), berry = pl.find((p) => /홍희/.test(p.name))
    const mine = [gam, berry].filter(Boolean)
    if (a === "lk") return J(mine.map((p: any) => ({ id: p.id, name: p.name, photo: p.photoDriveLink, opts: (p.options || []).map((o: any) => `${o.name} ${o.prefixName || ""}|${o.price}+${o.shippingFee}|${o.status}`) })))
    if (a === "reg") {
      const parts: any = {}
      if (gam) parts[gam.id] = [{ suffix: "A", name: "전북 부안 프리미엄 감말랭이 500g 100g 소포장", match: ".", folder: gam.photoDriveLink, facts: "감말랭이(말린 감). 원산지 국내산(전북 부안). 제주·도서산간 배송 불가. 받으신 뒤 서늘한 곳 또는 냉장 보관." }]
      if (berry) parts[berry.id] = [{ suffix: "A", name: "무농약인증 홍희 딸기 경북 고령 500g 특", match: ".", folder: berry.photoDriveLink, facts: "무농약 인증 홍희 딸기. 원산지 국내산(경북 고령). 무농약 인증번호는 상세페이지 참조. 제주·도서산간 배송 불가. 받는 즉시 냉장 보관, 2~3일 안에 섭취." }]
      const ids = mine.map((p: any) => p.id)
      return J({ ids, started: await bg("lucky-register-background", { retry: true, batch: 2, productIds: ids, parts, noRemote: ids, templateId: "16419735114", requestApproval: true, shipDays: 1, outboundShippingPlaceCode: 25572192, returnCenterCode: "1002729419", deliveryCompanyCode: "CJGLS" }) })
    }
    if (a === "st") { const r: any = await st.get("lucky-reg", { type: "json" }); return J({ running: r.running, error: r.error, items: mine.map((p: any) => r.done?.[p.id]) }) }
    if (a === "link") return J({ started: await bg("lucky-register-background", { mode: "link", shipDays: 1 }) })
    return J({ ok: true })
  } catch (e: any) { return J({ err: String(e?.message || e).slice(0, 500) }) }
}
