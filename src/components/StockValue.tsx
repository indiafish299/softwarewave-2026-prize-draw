import { stockSummary, untilStockRunsOut } from '../utils/drawEngine'

export function StockValue({ counts }: { counts: readonly (number | null)[] }) {
  const { quantity, hasUnlimited } = stockSummary(counts)
  return <>
    {quantity && <b className="stock-status">{quantity}{hasUnlimited && ' +'}</b>}
    {quantity && hasUnlimited && ' '}
    {hasUnlimited && <b className="stock-status">{untilStockRunsOut}</b>}
  </>
}
