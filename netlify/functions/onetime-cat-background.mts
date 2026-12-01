// 임시 (2026-12-01): 행운 상품의 쿠팡 카테고리 점검(읽기만). 끝나면 지운다.
import { getStore } from "@netlify/blobs"
import { isInternal } from "./_lib/auth.mts"
import { getProduct, call, predictCategory } from "./_lib/coupang.mts"
export default async (req: Request) => {
  if (!isInternal(req)) return
  const st = getStore({ name: "admin-settings", consistency: "strong" })
  const job: any = await req.json().catch(() => ({}))
  if (job.fix) {
    // job.fix = [[sellerProductId, 새 카테고리 코드], ...] : 카테고리만 바꾸고 다시 승인 요청
    const res: string[] = []
    for (const [sp, code] of job.fix) {
      try {
        const p: any = await getProduct(String(sp))
        const before = p.displayCategoryCode
        p.displayCategoryCode = Number(code); p.requested = true
        const r: any = await call("PUT", "/v2/providers/seller_api/apis/api/v1/marketplace/seller-products", "", p)
        res.push(`${sp} ${p.sellerProductName}: ${before} → ${code} | ${String(r?.code || "")} ${String(r?.message || "").slice(0, 200)}`)
      } catch (e: any) { res.push(`${sp}: 오류 ${String(e?.message || e).slice(0, 200)}`) }
      await st.setJSON("cat-fix", { running: true, res })
    }
    await st.setJSON("cat-fix", { running: false, res })
    return
  }
  const reg: any = (await st.get("lucky-reg", { type: "json" })) || { done: {} }
  const out: any = { running: true, rows: [], errors: [] }
  await st.setJSON("cat-audit", out)
  const names: Record<string, string> = {}
  const catName = async (code: string) => {
    if (names[code]) return names[code]
    const r: any = await call("GET", `/v2/providers/seller_api/apis/api/v1/marketplace/meta/display-categories/${code}`)
    names[code] = String(r?.data?.name || r?.data?.displayItemCategoryName || JSON.stringify(r?.data || r).slice(0, 80))
    return names[code]
  }
  const started = Date.now()
  for (const d of Object.values<any>(reg.done)) {
    if (!d.ok) continue
    for (const sp of (d.sellerProductIds?.length ? d.sellerProductIds : [d.sellerProductId]).map(String)) {
      if (Date.now() - started > 13 * 60e3) break
      try {
        const p: any = await getProduct(sp)
        const code = String(p.displayCategoryCode || "")
        out.rows.push([sp, p.sellerProductName, code, await catName(code), p.statusName])
      } catch (e: any) { out.errors.push(`${sp}: ${String(e?.message || e).slice(0, 100)}`) }
    }
    await st.setJSON("cat-audit", out)
  }
  out.running = false; await st.setJSON("cat-audit", out)
}
