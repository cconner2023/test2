import { useState, useCallback } from 'react'
import { Plus, Check, Trash2 } from 'lucide-react'
import type { Certification } from '../../Data/User'
import { ConfirmDialog } from '@/Components/primitives/ConfirmDialog'
import { FooterPill } from '@/Components/primitives/FooterPill'
import { PaneStack } from '@/Components/primitives/PaneStack'
import { PillButton } from '@/Components/primitives/HeaderPill'
import { ActionPill } from '@/Components/primitives/ActionPill'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { SectionCard } from '@/Components/primitives/Section'
import {
  updateCertification,
  adminAddCertification,
  adminDeleteCertification,
  syncPrimaryToProfile,
} from '../../lib/certificationService'
import { CertificationRow } from '../Certifications/CertificationRow'
import { CertOverlayFields } from '../Certifications/CertOverlayFields'
import { emptyCertForm } from '../Certifications/certHelpers'
import type { CertFormData } from '../Certifications/certHelpers'
import { EmptyState } from '@/Components/primitives/EmptyState'
import { useIsMobile } from '../../Hooks/useIsMobile'

interface AdminCertsSectionProps {
  userId: string
  certs: Certification[]
  onChanged: () => void
}

export function AdminCertsSection({ userId, certs, onChanged }: AdminCertsSectionProps) {
  const isMobile = useIsMobile()
  const [form, setForm] = useState<CertFormData>(emptyCertForm)
  const [saving, setSaving] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [editTarget, setEditTarget] = useState<{ certId: string } | null>(null)
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)
  const [pendingDeletePrimary, setPendingDeletePrimary] = useState(false)

  const closeOverlays = useCallback(() => {
    setAddOpen(false)
    setEditTarget(null)
    setForm(emptyCertForm)
    setSaving(false)
  }, [])

  const openAdd = useCallback(() => {
    setForm(emptyCertForm)
    setAddOpen(true)
  }, [])

  const openEdit = useCallback((cert: Certification) => {
    setForm({
      title: cert.title,
      cert_number: cert.cert_number ?? '',
      issue_date: cert.issue_date ?? '',
      exp_date: cert.exp_date ?? '',
      is_primary: cert.is_primary,
    })
    setEditTarget({ certId: cert.id })
  }, [])

  const handleAdd = useCallback(async () => {
    if (!form.title.trim()) return
    setSaving(true)
    const result = await adminAddCertification(userId, {
      title: form.title.trim(),
      cert_number: form.cert_number.trim() || null,
      issue_date: form.issue_date || null,
      exp_date: form.exp_date || null,
      is_primary: form.is_primary,
    })
    if (result.success) {
      closeOverlays()
      onChanged()
    } else {
      setSaving(false)
    }
  }, [form, userId, closeOverlays, onChanged])

  const handleEdit = useCallback(async () => {
    if (!form.title.trim() || !editTarget) return
    setSaving(true)
    const result = await updateCertification(editTarget.certId, {
      title: form.title.trim(),
      cert_number: form.cert_number.trim() || null,
      issue_date: form.issue_date || null,
      exp_date: form.exp_date || null,
      is_primary: form.is_primary,
    })
    if (result.success) {
      const cert = certs.find(c => c.id === editTarget.certId)
      if (cert && form.is_primary !== cert.is_primary) {
        await syncPrimaryToProfile(cert.user_id)
      }
      closeOverlays()
      onChanged()
    } else {
      setSaving(false)
    }
  }, [form, editTarget, certs, closeOverlays, onChanged])

  const handleDelete = useCallback(async (certId: string, wasPrimary: boolean) => {
    setSaving(true)
    await adminDeleteCertification(certId, userId, wasPrimary)
    closeOverlays()
    onChanged()
  }, [userId, closeOverlays, onChanged])

  const editingCert = editTarget ? certs.find(c => c.id === editTarget.certId) : null
  const pendingDeleteCert = pendingDeleteId ? certs.find(c => c.id === pendingDeleteId) : null

  return (
    <>
      {certs.length > 0 ? (
        <div className="relative">
          <SectionCard>
            <div className="px-2 py-2 space-y-1">
              {certs.map((cert) => (
                <CertificationRow
                  key={cert.id}
                  cert={cert}
                  onClick={() => openEdit(cert)}
                />
              ))}
            </div>
          </SectionCard>
          <ActionPill shadow="sm" placement="overlay">
            <ActionButton icon={Plus} label="Add certification" onClick={openAdd} />
          </ActionPill>
        </div>
      ) : (
        <EmptyState
          title="No certifications"
          action={{ icon: Plus, label: 'Add certification', onClick: openAdd }}
        />
      )}

      <PaneStack
        isOpen={addOpen}
        onClose={closeOverlays}
        initial={{ key: 'add' }}
        width={360}
        maxHeight={60}
        loading={saving}
        screens={{
          add: {
            title: 'Add certification',
            headerActions: !saving && form.title.trim() ? (
              <PillButton icon={Check} label="Add" accent="success" onClick={handleAdd} />
            ) : undefined,
            render: () => <CertOverlayFields form={form} setForm={setForm} isMobile={isMobile} />,
          },
        }}
      />

      <PaneStack
        isOpen={!!editTarget && !!editingCert}
        onClose={closeOverlays}
        initial={{ key: 'edit' }}
        width={360}
        maxHeight={60}
        loading={saving}
        screens={{
          edit: {
            title: 'Edit certification',
            headerActions: !saving && form.title.trim() ? (
              <PillButton icon={Check} label="Save" accent="success" onClick={handleEdit} />
            ) : undefined,
            footer: editingCert ? (
              <FooterPill>
                <ActionButton
                  icon={Trash2}
                  label="Delete certification"
                  variant="danger"
                  onClick={() => {
                    setPendingDeleteId(editingCert.id)
                    setPendingDeletePrimary(editingCert.is_primary)
                  }}
                />
              </FooterPill>
            ) : undefined,
            render: () => <CertOverlayFields form={form} setForm={setForm} isMobile={isMobile} />,
          },
        }}
      />

      <ConfirmDialog
        visible={!!pendingDeleteId}
        title={`Delete "${pendingDeleteCert?.title || 'this certification'}"?`}
        subtitle="Permanent."
        confirmLabel="Delete"
        variant="danger"
        onConfirm={async () => {
          if (pendingDeleteId) {
            const id = pendingDeleteId
            const wasPrimary = pendingDeletePrimary
            setPendingDeleteId(null)
            await handleDelete(id, wasPrimary)
          }
        }}
        onCancel={() => setPendingDeleteId(null)}
      />
    </>
  )
}
