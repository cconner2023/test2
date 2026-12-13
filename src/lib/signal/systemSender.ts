
import { x3dhInitiate } from './x3dh'
import { initSender, ratchetEncrypt } from './ratchet'
import { seal, type SealedEnvelope } from './sealedSender'
import { importDhPublicKey } from './keyPrimitives'
import type { StoredLocalIdentity, PublicKeyBundle, InitialMessage } from './types'

export async function encryptAsSystemWith(
  identity: StoredLocalIdentity,
  senderUuid: string,
  recipientId: string,
  recipientBundle: PublicKeyBundle,
  serialized: string,
): Promise<SealedEnvelope> {
  const x3dh = await x3dhInitiate(identity, recipientBundle)

  const peerSpk = await importDhPublicKey(recipientBundle.signedPreKey.publicKey)
  const ratchetState = await initSender(
    x3dh.sharedSecret,
    peerSpk,
    recipientBundle.signedPreKey.publicKey,
  )

  const ptBytes = new TextEncoder().encode(serialized)
  const { message } = await ratchetEncrypt(ratchetState, ptBytes, x3dh.associatedData)

  const initialMessage: InitialMessage = {
    identitySigningKey: identity.signingPublicKeyBase64,
    identityDhKey: identity.dhPublicKeyBase64,
    ephemeralKey: x3dh.ephemeralPublicKeyBase64,
    signedPreKeyId: x3dh.signedPreKeyId,
    oneTimePreKeyId: x3dh.oneTimePreKeyId,
    message,
  }

  return seal(
    initialMessage as unknown as Record<string, unknown>,
    senderUuid,
    identity,
    recipientId,
    recipientBundle.identityDhKey,
  )
}
