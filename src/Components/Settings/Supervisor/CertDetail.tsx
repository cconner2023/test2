import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { BadgeCheck, BadgeX, Bell, Check, FileText, Pencil, Trash2, Upload, X } from 'lucide-react'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { SectionHeader } from '@/Components/primitives/Section'
import { EmptyState } from '@/Components/primitives/EmptyState'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { OverlayHeaderMenu } from '@/Components/primitives/OverlayHeaderMenu'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { useIsMobile } from '../../../Hooks/useIsMobile'
import { CertOverlayFields } from '../../Certifications/CertOverlayFields'
import { formatCertDate, statusLabel, type CertFormData } from '../../Certifications/certHelpers'
import { formatMedicName, type CertHolder } from './supervisorHelpers'
import {
  certDocumentUrl,
  hasCertDocument,
  uploadCertDocument,
} from '../../../lib/certDocumentService'
import { UploadChip, useUploadTask } from '@/Components/primitives/UploadProgress'

function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  })
}

function Fact({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-start gap-3 px-4 py-2.5 border-t border-tertiary/8 first:border-t-0">
      <span className="text-[9pt] text-tertiary shrink-0 w-24">{label}</span>
      <span className="text-[10pt] text-primary min-w-0 flex-1 break-words">{value}</span>
    </div>
  )
}

export function certToForm(holder: CertHolder): CertFormData {
  const { cert } = holder
  return {
    title: cert.title,
    cert_number: cert.cert_number ?? '',
    issue_date: cert.issue_date ?? '',
    exp_date: cert.exp_date ?? '',
    is_primary: cert.is_primary,
  }
}

interface CertDetailProps {
  holder: CertHolder
  resolveName: (id: string | null) => string
  onSave: (holder: CertHolder, form: CertFormData) => void
  onVerify: (holder: CertHolder, verified: boolean) => void
  onRemind?: (holder: CertHolder) => void
  onDelete: (holder: CertHolder) => void
  onHeaderActions?: (node: ReactNode | null) => void
}

export function CertDetail({
  holder,
  resolveName,
  onSave,
  onVerify,
  onRemind,
  onDelete,
  onHeaderActions,
}: CertDetailProps) {
  const { cert, soldier, status } = holder
  const isMobile = useIsMobile()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState<CertFormData>(() => certToForm(holder))

  const [hasDoc, setHasDoc] = useState<boolean | null>(null)
  const docUpload = useUploadTask<true>()
  const lastFileRef = useRef<File | null>(null)
  const [docError, setDocError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const original = useMemo(() => certToForm(holder), [holder])
  const dirty = editing && !!form.title.trim() && (
    form.title !== original.title
    || form.cert_number !== original.cert_number
    || form.issue_date !== original.issue_date
    || form.exp_date !== original.exp_date
    || form.is_primary !== original.is_primary
  )

  useEffect(() => {
    let live = true
    void hasCertDocument(cert.user_id, cert.id).then(present => {
      if (live) setHasDoc(present)
    })
    return () => { live = false }
  }, [cert.user_id, cert.id])

  const pickDocument = useCallback(() => {
    setDocError(null)
    fileRef.current?.click()
  }, [])

  const handleFile = useCallback(async (file: File | undefined) => {
    if (!file) return
    lastFileRef.current = file
    setDocError(null)
    const done = await docUpload.start(file, async ({ onProgress, signal }) => {
      const res = await uploadCertDocument(cert.user_id, cert.id, file, { onProgress, signal })
      return res.success ? { ok: true, data: true } : { ok: false, error: res.error }
    })
    if (done) setHasDoc(true)
  }, [cert.user_id, cert.id, docUpload.start])

  const docPhase = docUpload.task?.phase
  useEffect(() => {
    if (docPhase !== 'done') return
    const t = setTimeout(docUpload.clear, 1400)
    return () => clearTimeout(t)
  }, [docPhase, docUpload.clear])

  const openDocument = useCallback(async () => {
    setDocError(null)
    const tab = window.open('', '_blank')
    const url = await certDocumentUrl(cert.user_id, cert.id)
    if (!url) {
      tab?.close()
      setDocError('Could not open the document — you may be offline.')
      return
    }
    if (tab) tab.location.href = url
    else window.open(url, '_blank')
  }, [cert.user_id, cert.id])

  const headerActions = useMemo(() => {
    const items: ContextMenuItem[] = [
      editing
        ? { key: 'cancel-edit', label: 'Cancel edit', icon: X, onAction: () => setEditing(false) }
        : { key: 'edit', label: 'Edit', icon: Pencil, onAction: () => setEditing(true) },
      cert.verified
        ? { key: 'unverify', label: 'Remove verification', icon: BadgeX, onAction: () => onVerify(holder, false) }
        : { key: 'verify', label: 'Verify', icon: BadgeCheck, onAction: () => onVerify(holder, true) },
      ...(onRemind ? [{
        key: 'remind',
        label: 'Schedule renewal',
        icon: Bell,
        onAction: () => onRemind(holder),
      }] : []),
      {
        key: 'document',
        label: hasDoc ? 'Replace document' : 'Upload document',
        icon: Upload,
        onAction: pickDocument,
      },
      {
        key: 'delete',
        label: 'Delete certification',
        icon: Trash2,
        destructive: true,
        onAction: () => setConfirmOpen(true),
      },
    ]
    return (
      <>
        {editing && (
          <PillButton
            icon={Check}
            iconSize={18}
            accent="success"
            disabled={!dirty}
            onClick={() => onSave(holder, form)}
            label="Save certification"
          />
        )}
        <OverlayHeaderMenu items={items} />
      </>
    )
  }, [editing, cert.verified, hasDoc, holder, onVerify, onRemind, pickDocument, dirty, form, onSave])

  useEffect(() => {
    onHeaderActions?.(headerActions)
    return () => onHeaderActions?.(null)
  }, [headerActions, onHeaderActions])

  const s = statusLabel(status)

  return (
    <div className="px-4 py-4">
      <div>
        <SectionHeader>Certification</SectionHeader>
        <div>
          <Fact label="Soldier" value={formatMedicName(soldier)} />
          {cert.cert_number && <Fact label="Cert #" value={cert.cert_number} />}
          {cert.issue_date && <Fact label="Issued" value={formatCertDate(cert.issue_date)} />}
          <Fact
            label="Expires"
            value={
              <span className="flex items-center gap-2">
                {cert.exp_date ? formatCertDate(cert.exp_date) : 'No date on file'}
                <span className={`text-[9pt] font-semibold px-2 py-0.5 rounded-full ${s.cls}`}>
                  {s.text}
                </span>
              </span>
            }
          />
          {cert.is_primary && <Fact label="Primary" value="Yes" />}
          <Fact
            label="Verified"
            value={cert.verified
              ? `${resolveName(cert.verified_by)}${cert.verified_at ? ` · ${fmtDateTime(cert.verified_at)}` : ''}`
              : 'Not verified'}
          />
        </div>
      </div>

      <div className="mt-4">
        <SectionHeader>Document</SectionHeader>
        <UploadChip
          task={docUpload.task}
          doneLabel="Uploaded"
          onDismiss={docUpload.clear}
          onRetry={() => void handleFile(lastFileRef.current ?? undefined)}
        />
        {docUpload.task ? null : hasDoc ? (
          <button
            onClick={() => void openDocument()}
            className="w-full flex items-center gap-3 px-4 py-3 text-left transition-all
              hover:bg-themeblue2/5 active:scale-95"
          >
            <FileText size={16} className="text-tertiary shrink-0" />
            <span className="text-[10pt] text-primary flex-1 min-w-0 truncate">
              View PDF
            </span>
          </button>
        ) : hasDoc === false ? (
          <EmptyState
            title="Upload a PDF"
            action={{ icon: Upload, label: 'Upload PDF', onClick: () => pickDocument() }}
          />
        ) : (
          <div className="px-4 py-3">
            <p className="text-[10pt] text-tertiary">Checking…</p>
          </div>
        )}
        {docError && (
          <p className="text-[9pt] text-themeredred mt-1.5 px-1">{docError}</p>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="application/pdf"
          className="hidden"
          onChange={(e) => {
            void handleFile(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </div>

      {editing && (
        <div className="mt-4">
          <SectionHeader>Edit</SectionHeader>
          <CertOverlayFields
            form={form}
            setForm={setForm}
            isMobile={isMobile}
            datalistId="supervisor-cert-titles"
            hidePrimary
          />
        </div>
      )}

      <ConfirmDialog
        visible={confirmOpen}
        title="Delete this certification?"
        subtitle="The row and any document filed with it are removed. The soldier's cert compliance falls back to whatever else is on file."
        confirmLabel="Delete"
        variant="danger"
        onConfirm={() => { setConfirmOpen(false); onDelete(holder) }}
        onCancel={() => setConfirmOpen(false)}
        zIndex={1300}
      />
    </div>
  )
}
