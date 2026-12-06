import { uploadEncryptedAttachment } from './signal'
import { ensurePdfFile } from './docScan'
import type { PmcsDoc } from './propertyService'
import { createLogger } from '../Utilities/Logger'

const logger = createLogger('recordDoc')

export const DOC_UPLOAD_ERROR = 'Could not upload the document — try again.'

export async function uploadRecordDoc(userId: string | undefined, file: File): Promise<PmcsDoc | null> {
  if (!userId) {
    logger.warn('record doc upload skipped: no user')
    return null
  }
  try {
    const pdf = await ensurePdfFile(file)
    const up = await uploadEncryptedAttachment(userId, pdf, { class: 'p' })
    if (!up.ok) {
      logger.warn('record doc upload failed:', up.error)
      return null
    }
    return {
      path: up.data.path,
      key: up.data.key,
      ...(up.data.store ? { store: up.data.store } : {}),
      mime: pdf.type || undefined,
      name: pdf.name,
    }
  } catch (e) {
    logger.warn('record doc upload failed:', e)
    return null
  }
}
