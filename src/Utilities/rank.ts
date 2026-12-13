
export function rankForComponent(ranks: readonly string[] | undefined, currentRank: string): string {
  if (!currentRank) return ''
  return ranks?.includes(currentRank) ? currentRank : ''
}
