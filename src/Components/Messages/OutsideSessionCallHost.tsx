import { useEffect, useState } from 'react'
import { onRingbackRequest, type OutsideRingbackRequest } from '../../lib/webrtc/outsideSessionCallBus'
import { OutsideSessionRingbackOverlay } from './OutsideSessionRingbackOverlay'

export function OutsideSessionCallHost() {
  const [req, setReq] = useState<OutsideRingbackRequest | null>(null)
  useEffect(() => onRingbackRequest((r) => setReq((cur) => cur ?? r)), [])
  if (!req) return null
  return <OutsideSessionRingbackOverlay req={req} onClose={() => setReq(null)} />
}
