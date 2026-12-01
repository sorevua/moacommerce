// 임시 (2026-12-01): 감귤·딸기 상품명·검색어 정리 (인사이트 1위 상품명 형식 참고, 사실만). 끝나면 지운다.
import { getStore } from "@netlify/blobs"
import { isInternal } from "./_lib/auth.mts"
import { updateProductContent } from "./_lib/coupang.mts"
const G = ["감귤", "귤", "제주감귤", "제주귤", "노지감귤", "제주노지감귤", "조생귤", "조생감귤", "감귤10kg", "감귤5kg", "감귤3kg", "귤10kg", "귤5kg", "귤박스", "감귤박스", "제철과일", "겨울과일", "제주과일"]
const S = ["딸기", "설향딸기", "설향", "논산딸기", "논산설향딸기", "국내산딸기", "생딸기", "겨울딸기", "제철딸기", "딸기350g", "딸기500g", "딸기1kg", "딸기선물", "제철과일", "겨울과일"]
const L: [string, string, string[]][] = [
  ["16460091645", "제주 타이벡 조생 노지 감귤 귤 대과 중과 로얄과 프리미엄과 3kg 5kg 10kg", ["타이벡귤", "타이벡감귤", ...G]],
  ["16460054479", "제주 노지 감귤 귤 실속형 가정용 대과 로얄과 3kg 5kg 10kg", ["가정용감귤", "실속감귤", ...G]],
  ["16460041067", "제주 조생 노지 감귤 귤 소과 중과 중대과 대과 프리미엄과 3kg 5kg 10kg", G],
  ["16460088861", "무농약인증 제주 노지 감귤 귤 대과 로얄과 3kg 4.5kg", ["무농약감귤", "무농약귤", ...G]],
  ["16476154007", "논산 설향 딸기 국내산 생딸기 한입과 350g 팩당 20~24구", ["한입딸기", ...S]],
  ["16476154933", "논산 설향 딸기 국내산 생딸기 특 350g 팩당 12~15구", ["특딸기", ...S]],
  ["16476151363", "무농약인증 설향 딸기 국내산 생딸기 상 500g", ["무농약딸기", ...S]],
  ["16476152092", "무농약인증 설향 딸기 국내산 생딸기 특 500g", ["무농약딸기", ...S]],
]
export default async (req: Request) => {
  if (!isInternal(req)) return
  const st = getStore({ name: "admin-settings", consistency: "strong" })
  const res: string[] = []
  for (const [sp, nm, tags] of L) {
    try {
      const r: any = await updateProductContent(sp, { displayProductName: nm, sellerProductName: nm, searchTags: tags })
      res.push(`${sp} ${nm}: ${String(r?.code || "")} ${String(r?.message || "").slice(0, 160)}`)
    } catch (e: any) { res.push(`${sp}: 오류 ${String(e?.message || e).slice(0, 160)}`) }
    await st.setJSON("name-fix", { running: true, res })
  }
  await st.setJSON("name-fix", { running: false, res })
}
