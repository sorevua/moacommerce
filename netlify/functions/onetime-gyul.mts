// 임시 (2026-12-02): 무농약 노지감귤 '맛없으면 환불' 종료 → 외관 특성 안내 추가. 끝나면 지운다.
import { getProduct, call } from "./_lib/coupang.mts"
const J = (x: any) => new Response(JSON.stringify(x), { headers: { "content-type": "application/json; charset=utf-8" } })
const SP = "16460088861"
const NOTICE = `<div style="max-width:860px;margin:0 auto 16px;padding:18px 20px;border:2px solid #e9a23b;border-radius:10px;background:#fff8ec;text-align:left;font-size:16px;line-height:1.7;color:#333"><b style="font-size:18px">무농약 감귤 외관 안내 (꼭 읽어 주세요)</b><br>무농약으로 재배해 껍질에 <b>깍지벌레 흔적, 검은 반점, 그을음</b>이 있을 수 있습니다.<br>이는 농약을 쓰지 않아 생기는 겉모양의 특징이며, 상품 하자가 아닙니다.<br>겉모양을 이유로 한 교환·반품은 어려우니 구매 전 확인해 주세요.<br>상품 변질·파손은 수령 후 24시간 이내에 사진과 함께 문의해 주시면 확인 후 처리해 드립니다.</div>`
export default async (req: Request) => {
  const u = new URL(req.url)
  const tok = Netlify.env.get("GYUL_TOKEN") || ""
  if (!tok || u.searchParams.get("t") !== tok) return new Response("no", { status: 404 })
  const p: any = await getProduct(SP)
  const it0 = (p.items || [])[0] || {}
  if (u.searchParams.get("a") !== "set") return J({ name: p.sellerProductName, contents: (it0.contents || []).map((c: any) => [c.contentsType, (c.contentDetails || []).map((d: any) => d.detailType === "IMAGE" ? d.content : String(d.content).slice(0, 300))]) })
  const drop = (u.searchParams.get("drop") || "").split(",").filter(Boolean).map(Number)
  for (const it of p.items || []) {
    const imgs: string[] = []
    for (const c of it.contents || []) for (const d of c.contentDetails || []) if (d.detailType === "IMAGE") imgs.push(d.content)
    const keep = imgs.filter((_, i) => !drop.includes(i))
    it.contents = [{ contentsType: "HTML", contentDetails: [{ content: NOTICE + keep.map((s) => `<img src="${s}" style="width:100%;max-width:860px;display:block;margin:0 auto" />`).join(""), detailType: "TEXT" }] }]
  }
  p.requested = true
  const r: any = await call("PUT", "/v2/providers/seller_api/apis/api/v1/marketplace/seller-products", "", p)
  return J({ code: r?.code, message: r?.message })
}
