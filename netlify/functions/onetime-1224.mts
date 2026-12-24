// 임시 (2026-12-24): 반품(배송 멈춤) 원인 확인 — 쿠팡 주문·행운 주문의 발송 시각을 모아 보고, 행운 상품 출고 소요일을 하루씩 늘린다. 끝나면 지운다.
import { getStore } from "@netlify/blobs"
import { internalKey } from "./_lib/auth.mts"
import { fetchOrdersheets, call, vendorId } from "./_lib/coupang.mts"
import { luckyRecentOrders } from "./_lib/luckyfresh.mts"
const J = (x: any) => new Response(JSON.stringify(x), { headers: { "content-type": "application/json; charset=utf-8" } })
export default async (req: Request) => {
  const u = new URL(req.url)
  const tok = Netlify.env.get("D1224_TOKEN") || ""
  if (!tok || u.searchParams.get("t") !== tok) return new Response("no", { status: 404 })
  const st = getStore({ name: "admin-settings", consistency: "strong" })
  const a = u.searchParams.get("a")
  const bg = (fn: string, body: any) => fetch(`${u.origin}/.netlify/functions/${fn}`, { method: "POST", headers: { "x-internal": internalKey(), "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.status)
  try {
    if (a === "cp") {
      // 쿠팡 주문: 상태별로 주문·결제·발송·배송 시각
      const days = Number(u.searchParams.get("d") || 10)
      const out: any[] = []
      for (const s of ["ACCEPT", "INSTRUCT", "DEPARTURE", "DELIVERING", "FINAL_DELIVERY", "NONE_TRACKING"]) {
        const l = await fetchOrdersheets(s, -days).catch((e) => [{ err: String(e?.message || e) }])
        for (const x of l) out.push({ st: s, box: x.shipmentBoxId, ordered: x.orderedAt, paid: x.paidAt, inv: x.invoiceNumber, co: x.deliveryCompanyName, transit: x.inTrasitDateTime, delivered: x.deliveredDate, est: x.orderItems?.[0]?.estimatedShippingDate, name: x.receiver?.name, item: (x.orderItems || []).map((i: any) => i.vendorItemName).join(" / ").slice(0, 60), err: x.err })
      }
      return J(out)
    }
    if (a === "lk") {
      const l = await luckyRecentOrders()
      return J({ keys: Object.keys(l[0] || {}), rows: l.map((x: any) => ({ ...x, receiverAddress: undefined, address: undefined, phone: undefined, receiverPhone: undefined })) })
    }
    if (a === "days") {
      const reg: any = (await st.get("lucky-reg", { type: "json" })) || { done: {} }
      const c: Record<string, number> = {}
      for (const d of Object.values<any>(reg.done)) if (d.ok) c[String(d.shipDays ?? "?")] = (c[String(d.shipDays ?? "?")] || 0) + 1
      return J({ c, ship: reg.ship, errs: Object.values<any>(reg.done).filter((d) => d.shipError).map((d) => d.name + ": " + d.shipError) })
    }
    if (a === "cc") {
      // 쿠팡 고객센터가 넘긴 문의 (콜센터 문의) 목록
      const kst = (o: number) => new Date(Date.now() + 9 * 3600e3 + o * 86400e3).toISOString().slice(0, 10)
      const r: any = await call("GET", `/v2/providers/openapi/apis/api/v4/vendors/${vendorId()}/callCenterInquiries`, `vendorId=${vendorId()}&inquiryStartAt=${kst(-3)}&inquiryEndAt=${kst(0)}&partnerCounselingStatus=${u.searchParams.get("s") || "NONE"}&pageSize=30&pageNum=1`)
      return J(r)
    }
    if (a === "ccreply") {
      const id = String(u.searchParams.get("id")), parent = String(u.searchParams.get("p") || "")
      const body: any = { vendorId: vendorId(), inquiryId: id, content: String(u.searchParams.get("c")), replyBy: String(u.searchParams.get("by") || Netlify.env.get("COUPANG_WING_ID") || ""), parentAnswerId: Number(parent) }
      if (!u.searchParams.get("go")) return J(body)
      return J(await call("POST", `/v2/providers/openapi/apis/api/v4/vendors/${vendorId()}/callCenterInquiries/${id}/replies`, "", body))
    }
    if (a === "plus") return J({ started: await bg("lucky-register-background", { mode: "ship", addDays: 1, tag: "1224" }) })
    return J({ err: "a?" })
  } catch (e: any) { return J({ err: String(e?.message || e) }) }
}
