
import type { MessageContent, OutsideEntityReplyContent } from './signal/messageContent'
import { openSealed } from './outsideSeal'
import { getOutsideEntityChannel } from './outsideEntityChannelStore'
import { createLogger } from '../Utilities/Logger'

const logger = createLogger('OutsideEntityRouting')

export function isOutsideEntityReply(
  content: MessageContent | undefined | null,
): content is OutsideEntityReplyContent {
  return content?.type === 'outside_entity_reply'
}

function importMedicPriv(jwk: JsonWebKey): Promise<CryptoKey> {
  return crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits'])
}

export async function routeOutsideEntityReply(
  content: OutsideEntityReplyContent,
): Promise<string | null> {
  const channel = await getOutsideEntityChannel(content.entity_id)
  if (!channel) return null
  try {
    const priv = await importMedicPriv(channel.medic_priv_jwk)
    return await openSealed(priv, content.sealed)
  } catch (e) {
    logger.warn(`Could not open outside reply for ${content.entity_id}:`, e instanceof Error ? e.message : e)
    return null
  }
}
