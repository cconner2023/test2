
export const STP_VARIANT_SUFFIX = '(b)'

export const ICTL_STP_COLLISIONS: ReadonlySet<string> = new Set([
  '081-000-0037',
  '081-000-0040',
  '081-000-0044',
  '081-000-0049',
  '081-000-0055',
  '081-000-0118',
  '081-000-0122',
  '081-000-0125',
  '081-000-0127',
  '081-68W-0005',
  '081-68W-0125',
  '081-68W-0167',
  '081-68W-0168',
  '081-68W-0239',
  '081-68W-0240',
  '081-68W-0245',
  '081-68W-0246',
  '081-68W-2001',
])

export const ICTL_EVALUABLE_FROM: string | null = '2026-07-31T00:00:00Z'

export function aliasTrainingItemId(itemId: string, occurredAt: string): string {
  if (!ICTL_STP_COLLISIONS.has(itemId)) return itemId
  if (ICTL_EVALUABLE_FROM === null) return itemId + STP_VARIANT_SUFFIX
  return occurredAt < ICTL_EVALUABLE_FROM ? itemId + STP_VARIANT_SUFFIX : itemId
}
