
import { sealToOutsidePub, openSealed, type SealedPayload } from './outsideSeal'

export interface SealedPair {
  m: SealedPayload
  o: SealedPayload
}

export async function sealPair(
  plaintext: string,
  medicPubB64: string,
  outsidePubB64: string,
): Promise<SealedPair> {
  const [m, o] = await Promise.all([
    sealToOutsidePub(medicPubB64, plaintext),
    sealToOutsidePub(outsidePubB64, plaintext),
  ])
  return { m, o }
}

export function openAsOutside(privateKey: CryptoKey, pair: SealedPair): Promise<string> {
  return openSealed(privateKey, pair.o)
}

export function openAsMedic(privateKey: CryptoKey, pair: SealedPair): Promise<string> {
  return openSealed(privateKey, pair.m)
}
