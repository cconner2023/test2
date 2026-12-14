import { useState, useCallback, useMemo, useRef, useEffect, useLayoutEffect } from 'react'
import { ScanLine, X, LayoutTemplate, Pencil, Check, ChevronRight, ListOrdered, Plus, Save, GitBranch } from 'lucide-react'
import { ImportResultPopover } from './ImportResultPopover'
import { BaseDrawer } from '@/Components/primitives/BaseDrawer'
import { FooterPill } from '@/Components/primitives/FooterPill'
import { ContentWrapper } from '@/Components/primitives/ContentWrapper'
import { HeaderPill, PillButton } from '@/Components/primitives/HeaderPill'
import { HeaderMenuPill } from '@/Components/primitives/HeaderMenuPill'
import { SearchInput } from '@/Components/primitives/SearchInput'
import { SearchDropdownCard, SearchDropdownGroup } from '@/Components/primitives/SearchDropdown'
import { ActionButton } from '@/Components/primitives/ActionButton'
import { AddFab } from '@/Components/primitives/AddFab'
import type { ContextMenuItem } from '@/Components/primitives/ContextMenu'
import { DesktopRail } from '@/Components/primitives/DesktopRail'
import { PaneCard, PaneSurface } from '@/Components/primitives/PaneCard'
import { useStack } from '@/Components/primitives/useStack'
import { StackSheet, StackBodyPad, paneFooter } from '@/Components/primitives/PaneStack'
import { type StackNav, type StackScreen } from './stackNav'
import { useIsMobile } from '../Hooks/useIsMobile'
import { useEscBackout } from '../Hooks/useEscBackout'
import { useBarcodeImport } from '../Hooks/useBarcodeImport'
import { useProviderEncoded } from '../Hooks/useProviderEncoded'
import { ProviderNote, NotePartSection, NoteText, medicAttribution, sameNoteAuthor, type ProviderSection } from './Provider/ProviderNote'
import { MEDIC_FIELD_TITLES, MEDIC_FIELD_KEYS, medicFieldText, type MedicField } from './Provider/medicFields'
import { ProviderNoteOutput, providerNoteTitle, useProviderNoteOutput } from './Provider/ProviderNoteOutput'
import { ProviderTemplateTree, templateFieldPreview } from './Provider/ProviderTemplateTree'
import { TemplateDetailBody } from './Provider/ProviderTemplateDetail'
import { TextSectionEditor, resetHeaderMenu } from './Provider/ProviderPaneSections'
import { usePEPaneScreens, PECenter, PEBody, PESectionMenu } from './Provider/ProviderPESections'
import { usePlanPaneScreens } from './Provider/ProviderPlanSections'
import { useAlgorithmPaneScreens, MedicAssessmentBody } from './Provider/ProviderAlgorithmSections'
import { ddxPaneScreen } from './NoteDdxSection'
import { availableDdxFor } from '../Utilities/ddx'
import type { CardState } from '../Hooks/useAlgorithm'
import { generatePEText, parsePEText } from './PhysicalExam'
import { parsePlanState } from './Plan'
import { useMergedNoteContent } from '../Hooks/useMergedNoteContent'
import type { PlanState } from '../Types/PlanTypes'
import { ProviderTemplateMenu } from './Provider/ProviderTemplateMenu'
import {
  ProviderTemplateEditPopover,
  useProviderTemplateEditorScreens,
  type EditState as TemplateEditState,
} from './Provider/ProviderTemplateEditPopover'
import type { PEState, PEItemState } from '../Types/PETypes'
import type { UserTypes, ProviderNoteTemplate, TextExpander, PlanOrderSet, PlanBlockKey } from '../Data/User'
import { PLAN_ORDER_LABELS } from '../Data/User'
import { useUserProfile } from '../Hooks/useUserProfile'
import { getMasterBlockByKey } from '../Data/PhysicalExamData'
import { parseNoteEncoding, findAlgorithmByCode, findSymptomByCode, reconstructCardStates, amendMedicBarcode, type ParsedNote, type MedicAmendment } from '../Utilities/noteParser'
import type { AlgorithmOptions, dispositionType } from '../Types/AlgorithmTypes'
import { decodePEState, peStateHasContent } from '../Utilities/peCodec'
import { assembleNote, formatSignature } from '../Utilities/NoteFormatter'
import { EMPTY_HISTORY, type NoteHistory } from '../Utilities/noteHistory'
import { historyPaneScreen } from './NoteHistorySection'
import { useSavedNotesStore } from '../stores/useSavedNotesStore'
import { emitErrorToast } from '../lib/errorFeedback'
import { useNavigationStore } from '../stores/useNavigationStore'
import { useAuthStore } from '../stores/useAuthStore'
import { SAVED_NOTES_CAP } from '../lib/savedNotesDb'
import { emitCopied } from '../lib/copyFeedback'
import { logError } from '../Utilities/ErrorHandler'

type PaneScreen = { key: string; params?: unknown }

const ADD_PROVIDER_PART_LABELS: Record<MedicField, string> = {
  hpi: 'Add provider HPI',
  pe: 'Add provider exam',
  assessment: 'Add provider assessment',
  plan: 'Add provider plan',
}

export interface ProviderAlgorithmState {
  symptomCode: string
  algorithmOptions: AlgorithmOptions[]
  cardStates: CardState[]
  disposition: dispositionType | null
}

function restoreProviderAlgorithm(parsed: ParsedNote): ProviderAlgorithmState | null {
  const seg = parsed.providerAlgorithm
  if (!seg) return null
  const options = findAlgorithmByCode(seg.symptomCode)
  if (!options?.length) return null
  const { cardStates, disposition } = reconstructCardStates(options, { ...parsed, ...seg })
  return { symptomCode: seg.symptomCode, algorithmOptions: options, cardStates, disposition }
}

export interface ImportedMedicNote {
  medicHpi: string
  medicPe: string
  medicAssessment: string
  medicAssessmentNarrative: string
  medicPlan: string
  medicPeState: PEState | null
  medicSymptomCode: string
  medicChiefComplaint: string
  medicName: string
  medicSignature: string
  amended: boolean
  medicAlgorithmOptions: AlgorithmOptions[]
  medicCardStates: CardState[]
  medicDisposition: dispositionType | null
  medicAlgorithmTitle: string
  medicDdx: { selected: string[]; custom: string[] }
  medicAlgorithmAmendedBy?: string
  medicAmendedBy?: string
}

function buildImportedMedicNote(parsed: ParsedNote, algorithmOptions: AlgorithmOptions[]): ImportedMedicNote {
  const authorLabel = parsed.user ? formatSignature(parsed.user) || 'Unknown Medic' : 'Unknown Medic'
  const { cardStates, disposition } = reconstructCardStates(algorithmOptions, parsed)
  const symptomInfo = findSymptomByCode(parsed.symptomCode)
  const selectedSymptom = symptomInfo ? { icon: symptomInfo.symptom.icon || '', text: symptomInfo.symptom.text || '' } : undefined
  const peState = parsed.peRaw ? decodePEState(parsed.peRaw, parsed.symptomCode) : null
  const algorithmAmendedBy = parsed.flags.algorithmAmended ? parsed.amendedBy : undefined
  const assembled = assembleNote(
    {
      includeAlgorithm: parsed.flags.includeAlgorithm,
      includeDecisionMaking: parsed.flags.includeDecisionMaking,
      chiefComplaint: parsed.ccText,
      customNote: '',
      assessmentNote: parsed.flags.includeAssessment ? parsed.assessmentText : '',
      selectedDdx: parsed.ddx.selected,
      customDdx: parsed.ddx.custom,
      algorithmAmendedBy,
    },
    algorithmOptions, cardStates, disposition?.type ?? '', disposition?.text ?? '', selectedSymptom,
  )
  return {
    medicHpi: parsed.hpiText || '', medicPe: parsed.peText || '',
    medicAssessment: assembled.sections.assessmentSection ?? '',
    medicAssessmentNarrative: parsed.flags.includeAssessment ? parsed.assessmentText : '',
    medicPlan: parsed.planText || '',
    medicPeState: peState?.mode === 'template' && peState.blockKeys && peStateHasContent(peState) ? peState : null,
    medicSymptomCode: parsed.symptomCode,
    medicChiefComplaint: assembled.sections.chiefComplaint ?? '',
    medicName: authorLabel, medicSignature: authorLabel,
    amended: parsed.flags.amended,
    medicAlgorithmOptions: algorithmOptions,
    medicCardStates: cardStates,
    medicDisposition: disposition,
    medicAlgorithmTitle: selectedSymptom ? `${selectedSymptom.icon}: ${selectedSymptom.text}` : 'Algorithm',
    medicDdx: parsed.ddx,
    medicAlgorithmAmendedBy: algorithmAmendedBy,
    medicAmendedBy: parsed.amendedBy,
  }
}

interface ProviderDrawerProps {
  isVisible: boolean
  onClose: () => void
}

export function ProviderDrawer({ isVisible, onClose }: ProviderDrawerProps) {
  const [chiefComplaint, setChiefComplaint] = useState('')
  const [hpiNote, setHpiNote] = useState('')
  const [peNote, setPeNote] = useState('')
  const [peState, setPeState] = useState<PEState | null>(null)
  const [planState, setPlanState] = useState<PlanState | null>(null)
  const [selectedBlockKeys, setSelectedBlockKeys] = useState<string[]>([])
  const [assessmentNote, setAssessmentNote] = useState('')
  const [planNote, setPlanNote] = useState('')
  const [history, setHistory] = useState<NoteHistory>(EMPTY_HISTORY)
  const [importedMedicNote, setImportedMedicNote] = useState<ImportedMedicNote | null>(null)
  const [medicBarcode, setMedicBarcode] = useState('')
  const [medicPlanState, setMedicPlanState] = useState<PlanState | null>(null)
  const [providerAlgo, setProviderAlgo] = useState<ProviderAlgorithmState | null>(null)
  const [providerPeOpen, setProviderPeOpen] = useState(false)

  const [importExpanded, setImportExpanded] = useState(false)
  const savedIdRef = useRef<string | undefined>(undefined)

  const isMobile = useIsMobile()
  const { profile, updateProfile, syncProfileField } = useUserProfile()
  const providerSignature = useMemo(() => (profile ? formatSignature(profile) : ''), [profile])
  const { orderTags: planOrderTags, instructionTags: planInstructionTags, orderSets: planOrderSets } = useMergedNoteContent()
  const templates = profile.providerNoteTemplates ?? []
  const orderSetsForExport = planOrderSets

  const [templateDrawerOpen, setTemplateDrawerOpen] = useState(false)

  const [templateSearch, setTemplateSearch] = useState('')
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null)
  const selectedTemplate = selectedTemplateId
    ? templates.find(t => t.id === selectedTemplateId) ?? null
    : null

  const [paneScreen, setPaneScreen] = useState<PaneScreen | null>(null)
  const paneOpen = paneScreen !== null

  const [templateEditState, setTemplateEditState] = useState<TemplateEditState | null>(null)

  const persistTemplates = useCallback((next: ProviderNoteTemplate[]) => {
    updateProfile({ providerNoteTemplates: next })
    syncProfileField({ provider_note_templates: next as unknown as UserTypes['providerNoteTemplates'] })
  }, [updateProfile, syncProfileField])

  const closePane = useCallback(() => {
    setPaneScreen(null)
    setTemplateEditState(null)
  }, [])

  const handleTemplateSave = useCallback((entry: ProviderNoteTemplate, isNew: boolean) => {
    const current = profile.providerNoteTemplates ?? []
    const next = isNew ? [...current, entry] : current.map(t => t.id === entry.id ? entry : t)
    persistTemplates(next)
    setTemplateEditState(null)
    setPaneScreen(null)
  }, [profile.providerNoteTemplates, persistTemplates])

  const handleTemplateDelete = useCallback((id: string) => {
    const current = profile.providerNoteTemplates ?? []
    persistTemplates(current.filter(t => t.id !== id))
    setTemplateEditState(null)
    setPaneScreen(null)
    if (selectedTemplateId === id) setSelectedTemplateId(null)
  }, [profile.providerNoteTemplates, persistTemplates, selectedTemplateId])

  const handleTemplateEdit = useCallback((template: ProviderNoteTemplate) => {
    setTemplateEditState({ mode: 'edit', template })
  }, [])

  const expandTemplateText = useCallback((text: string | undefined, abbrs: string[] | undefined, legacyAbbr: string | undefined, expanders: TextExpander[]): string => {
    if (text?.trim()) {
      const abbrMap = new Map(expanders.map(e => [e.abbr, e.expansion]));
      return text.split(/(\s+)/).map(token => abbrMap.get(token) ?? token).join('');
    }
    const list = abbrs?.length ? abbrs : legacyAbbr ? [legacyAbbr] : [];
    if (!list.length) return '';
    return list
      .map(abbr => expanders.find(e => e.abbr === abbr)?.expansion ?? '')
      .filter(Boolean)
      .join('\n\n');
  }, [])

  const generatePlanFromOrderSet = useCallback((orderSet: PlanOrderSet): string => {
    const labels: Record<string, string> = { ...PLAN_ORDER_LABELS, instructions: 'Instructions' }
    const blockOrder: PlanBlockKey[] = ['meds', 'lab', 'radiology', 'referral', 'instructions', 'followUp']
    const lines: string[] = []
    for (const key of blockOrder) {
      const tags = orderSet.presets[key]
      if (tags?.length) lines.push(`${labels[key]}: ${tags.join('; ')}`)
    }
    return lines.join('\n')
  }, [])

  const handleApplyTemplate = useCallback((template: ProviderNoteTemplate) => {
    const expanders = profile.textExpanders ?? []

    setHpiNote(expandTemplateText(template.hpiText, template.hpiExpanderAbbrs, template.hpiExpanderAbbr, expanders))

    if (template.peBlockKeys?.length) {
      const items: Record<string, PEItemState> = {}
      for (const key of template.peBlockKeys) {
        const saved = template.peItems?.[key]
        if (saved) { items[key] = saved; continue }
        const block = getMasterBlockByKey(key)
        if (!block) continue
        items[key] = {
          status: 'normal',
          selectedNormals: block.findings.filter(f => f.normal).map(f => f.key),
          selectedAbnormals: [],
          specifyDetails: {},
          findings: '',
        }
      }
      const nextPeState: PEState = {
        categoryLetter: 'A',
        laterality: 'right',
        spineRegion: 'lumbar',
        items,
        vitals: {},
        additional: '',
        mode: 'template',
        blockKeys: template.peBlockKeys,
      }
      setSelectedBlockKeys(template.peBlockKeys)
      setPeState(nextPeState)
      setPeNote(generatePEText(nextPeState))
    } else {
      const peText = expandTemplateText(template.peText, template.peExpanderAbbrs, template.peExpanderAbbr, expanders)
      const parsedPe = peText ? parsePEText(peText, 'A') : null
      setSelectedBlockKeys(parsedPe?.blockKeys ?? [])
      setPeState(parsedPe)
      setPeNote(peText)
    }

    setAssessmentNote(expandTemplateText(template.assessmentText, template.assessmentExpanderAbbrs, template.assessmentExpanderAbbr, expanders))

    let planText = expandTemplateText(template.planText, template.planExpanderAbbrs, template.planExpanderAbbr, expanders)
    if (!planText && template.planOrderSetId) {
      const orderSet = planOrderSets.find(os => os.id === template.planOrderSetId)
      if (orderSet) planText = generatePlanFromOrderSet(orderSet)
    }
    setPlanNote(planText)
    setPlanState(planText ? parsePlanState(planText, planOrderTags, planInstructionTags) : null)
  }, [profile.textExpanders, planOrderSets, expandTemplateText, generatePlanFromOrderSet, planOrderTags, planInstructionTags])

  const seedPe = useCallback((restored: PEState | null, text: string | undefined) => {
    const next = restored ?? (text ? parsePEText(text, 'A') : null)
    if (!next) return
    setPeState(next)
    setSelectedBlockKeys(next.blockKeys ?? Object.keys(next.items))
  }, [])

  const handleProviderDecoded = useCallback(({ payload }: { payload: string; encodedText: string }) => {
    const parsed = parseNoteEncoding(payload)
    if (!parsed) throw new Error('Could not decode note.')

    if (parsed.symptomCode === 'PRV') {
      if (parsed.providerChiefComplaint) setChiefComplaint(parsed.providerChiefComplaint)
      if (parsed.providerHpi) setHpiNote(parsed.providerHpi)
      if (parsed.providerPe) setPeNote(parsed.providerPe)
      let restored: PEState | null = null
      if (parsed.providerPeRaw) {
        try {
          restored = decodePEState(parsed.providerPeRaw, 'PRV')
        } catch (e) {
          logError('ProviderDrawer.decodePE', e)
        }
      }
      seedPe(restored, parsed.providerPe)
      if (parsed.providerAssessment) setAssessmentNote(parsed.providerAssessment)
      if (parsed.providerPlan) {
        setPlanNote(parsed.providerPlan)
        setPlanState(parsePlanState(parsed.providerPlan, planOrderTags, planInstructionTags))
      }
      if (parsed.providerHistory) setHistory(parsed.providerHistory)
      setProviderAlgo(restoreProviderAlgorithm(parsed))
      setImportedMedicNote(null)
      setMedicBarcode('')
      setImportExpanded(false)
      return
    }

    const algorithmOptions = findAlgorithmByCode(parsed.symptomCode)
    if (!algorithmOptions?.length) throw new Error('Not a medic note — provider import takes ADTMC notes only.')

    if (parsed.providerHpi || parsed.providerPe || parsed.providerAssessment || parsed.providerPlan) {
      if (parsed.providerHpi) setHpiNote(parsed.providerHpi)
      if (parsed.providerPe) setPeNote(parsed.providerPe)
      seedPe(parsed.providerPeRaw ? decodePEState(parsed.providerPeRaw, parsed.symptomCode) : null, parsed.providerPe)
      if (parsed.providerAssessment) setAssessmentNote(parsed.providerAssessment)
      if (parsed.providerPlan) {
        setPlanNote(parsed.providerPlan)
        setPlanState(parsePlanState(parsed.providerPlan, planOrderTags, planInstructionTags))
      }
    }

    const seededHistory = parsed.providerHistory ?? parsed.history
    if (seededHistory) setHistory(seededHistory)
    setProviderAlgo(restoreProviderAlgorithm(parsed))
    setImportedMedicNote(buildImportedMedicNote(parsed, algorithmOptions))
    setMedicBarcode(payload)
    setMedicPlanState(parsed.planText ? parsePlanState(parsed.planText, planOrderTags, planInstructionTags) : null)
    setImportExpanded(false)
  }, [planOrderTags, planInstructionTags, seedPe])

  const barcodeImport = useBarcodeImport({ onDecoded: handleProviderDecoded })

  const amendMedic = useCallback((edits: MedicAmendment, raw?: Partial<ImportedMedicNote>) => {
    if (!medicBarcode) return
    const next = amendMedicBarcode(medicBarcode, { ...edits, amendedBy: formatSignature(profile) })
    if (next === medicBarcode) {
      if (raw) setImportedMedicNote(prev => prev && { ...prev, ...raw })
      return
    }
    const parsed = parseNoteEncoding(next)
    const algorithmOptions = parsed ? findAlgorithmByCode(parsed.symptomCode) : null
    if (!parsed || !algorithmOptions?.length) return
    setMedicBarcode(next)
    setImportedMedicNote({ ...buildImportedMedicNote(parsed, algorithmOptions), ...raw })
  }, [medicBarcode, profile])

  const handleEditMedic = useCallback((field: MedicField, text: string) => {
    amendMedic({ [field]: text }, { [MEDIC_FIELD_KEYS[field]]: text })
  }, [amendMedic])

  const handleEditMedicCc = useCallback((text: string) => {
    amendMedic({ cc: text }, text.trim() ? { medicChiefComplaint: text } : undefined)
  }, [amendMedic])

  const handleEditMedicPe = useCallback((state: PEState) => {
    amendMedic({ peState: state })
  }, [amendMedic])

  const handleEditMedicAlgorithm = useCallback((next: { symptomCode: string; algorithmOptions: AlgorithmOptions[]; cardStates: CardState[] }) => {
    amendMedic({ algorithm: next })
  }, [amendMedic])

  const handleEditMedicDdx = useCallback((next: { selected: string[]; custom: string[] }) => {
    amendMedic({ ddx: next })
  }, [amendMedic])

  useEffect(() => {
    if (barcodeImport.stagedImage || barcodeImport.scanRequested) {
      setImportExpanded(false)
    }
  }, [barcodeImport.stagedImage, barcodeImport.scanRequested])

  const handleExpandImport = useCallback(() => {
    setImportExpanded(true)
  }, [])

  const handleCollapseImport = useCallback(() => {
    setImportExpanded(false)
    barcodeImport.reset()
  }, [barcodeImport.reset])

  const goToOutput = useCallback(() => {
    setPaneScreen({ key: 'output' })
  }, [])

  const openSection = useCallback((s: ProviderSection) => {
    setPaneScreen({ key: `s-${s}` })
  }, [])

  const openMedic = useCallback((field: MedicField) => {
    setPaneScreen(field === 'plan' ? { key: 'm-s-plan' } : { key: 'm-edit', params: { field } })
  }, [])

  const handleNewTemplate = useCallback(() => {
    setTemplateEditState({ mode: 'new' })
    if (!isMobile) setPaneScreen({ key: 'editor' })
  }, [isMobile])

  const handleClose = useCallback(() => {
    setSelectedTemplateId(null)
    setTemplateSearch('')
    setPaneScreen(null)
    setTemplateEditState(null)
    setChiefComplaint('')
    setHpiNote('')
    setPeNote('')
    setPeState(null)
    setSelectedBlockKeys([])
    setAssessmentNote('')
    setPlanNote('')
    setPlanState(null)
    setHistory(EMPTY_HISTORY)
    setImportedMedicNote(null)
    setMedicBarcode('')
    setMedicPlanState(null)
    setProviderAlgo(null)
    setProviderPeOpen(false)
    setImportExpanded(false)
    savedIdRef.current = undefined
    barcodeImport.reset()
    onClose()
  }, [onClose, barcodeImport.reset])

  const providerAlgorithmSymptom = useMemo(() => {
    const info = providerAlgo ? findSymptomByCode(providerAlgo.symptomCode) : null
    return info ? { icon: info.symptom.icon || '', text: info.symptom.text || '' } : undefined
  }, [providerAlgo])

  const providerAssessmentText = useMemo(() => {
    if (!providerAlgo?.algorithmOptions.length) return assessmentNote
    const assembled = assembleNote(
      {
        includeAlgorithm: true,
        includeDecisionMaking: true,
        customNote: '',
        assessmentNote,
        selectedDdx: [],
        customDdx: [],
      },
      providerAlgo.algorithmOptions, providerAlgo.cardStates,
      providerAlgo.disposition?.type ?? '', providerAlgo.disposition?.text ?? '',
      providerAlgorithmSymptom,
    )
    return assembled.sections.assessmentSection ?? assessmentNote
  }, [providerAlgo, assessmentNote, providerAlgorithmSymptom])

  const encodedValue = useProviderEncoded({
    chiefComplaint, hpiNote, peNote, peState, assessmentNote, planNote, history, importedMedicNote, medicBarcode,
    providerAlgorithm: providerAlgo,
  })
  const authUserId = useAuthStore(s => s.user?.id)
  const savedNotes = useSavedNotesStore(s => s.notes)
  const saveNote = useSavedNotesStore(s => s.save)
  const providerRestore = useNavigationStore(s => s.providerRestore)
  const clearProviderRestore = useNavigationStore(s => s.clearProviderRestore)
  const [finishOpen, setFinishOpen] = useState(false)

  useEffect(() => {
    if (!isVisible || !providerRestore) return
    clearProviderRestore()
    try {
      handleProviderDecoded({ payload: providerRestore.payload, encodedText: providerRestore.payload })
      savedIdRef.current = providerRestore.savedNoteId
    } catch (e) {
      logError('ProviderDrawer.restore', e)
      emitErrorToast('Couldn’t open note', 'This note could not be opened. It is still saved — try again.')
    }
  }, [isVisible, providerRestore, clearProviderRestore, handleProviderDecoded])

  const handleSave = useCallback(async (): Promise<boolean> => {
    if (!encodedValue) return false
    const medicCode = medicBarcode ? parseNoteEncoding(medicBarcode)?.symptomCode : undefined
    const symptom = medicCode ? findSymptomByCode(medicCode)?.symptom : undefined
    const id = await saveNote({
      id: savedIdRef.current,
      userId: authUserId ?? null,
      kind: 'provider',
      encodedText: encodedValue,
      symptomIcon: symptom?.icon || '',
      symptomText: symptom?.text || chiefComplaint.trim() || 'Provider Note',
      dispositionType: '',
      dispositionText: '',
    })
    if (id) savedIdRef.current = id
    return !!id
  }, [encodedValue, medicBarcode, saveNote, authUserId, chiefComplaint])

  const { previewNote, exportOptions, exportFlow } = useProviderNoteOutput({
    chiefComplaint, hpiNote, peNote, assessmentNote: providerAssessmentText, planNote, history, importedMedicNote, encodedValue,
  })

  const outputOpen = paneScreen?.key === 'output'
  const exportScreen = outputOpen ? exportFlow.screen : null

  useEffect(() => {
    if (outputOpen) return
    exportFlow.reset()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outputOpen])

  useEscBackout(!isMobile && paneOpen && !finishOpen, exportScreen ? exportFlow.back : closePane)

  const finishOptions = useMemo<ContextMenuItem[]>(() => {
    const isUpdate = !!savedIdRef.current && savedNotes.some(n => n.id === savedIdRef.current)
    const saveLabel = isUpdate
      ? 'Update My Notes'
      : savedNotes.length >= SAVED_NOTES_CAP ? 'Save (replaces oldest)' : 'Save to My Notes'
    const opts: ContextMenuItem[] = []
    if (encodedValue) {
      opts.push({ key: 'save', label: saveLabel, icon: Save, onAction: async () => {
        if (!await handleSave()) return
        emitCopied('Saved to My Notes')
        handleClose()
      } })
    }
    opts.push(...exportOptions)
    return opts
  }, [savedNotes, encodedValue, handleSave, handleClose, exportOptions])

  const { screens: templateEditorScreens } = useProviderTemplateEditorScreens({
    state: templateEditState,
    onSave: handleTemplateSave,
  })

  const { screens: pePaneScreens, reorder: reorderPe, toggleSystem: togglePeSystem } = usePEPaneScreens({
    peState,
    selectedBlockKeys,
    onPeStateChange: setPeState,
    onBlockKeysChange: setSelectedBlockKeys,
    onPeNoteChange: setPeNote,
    onClose: closePane,
  })

  const medicPeState = importedMedicNote?.medicPeState ?? null
  const medicPeKeys = useMemo(() => {
    if (!medicPeState?.blockKeys) return []
    const keys = medicPeState.blockKeys
    const order = medicPeState.blockOrder?.filter(k => keys.includes(k)) ?? []
    return [...order, ...keys.filter(k => !order.includes(k))]
  }, [medicPeState])
  const { screens: medicPePaneScreens, reorder: reorderMedicPe, toggleSystem: toggleMedicPeSystem } = usePEPaneScreens({
    peState: medicPeState,
    selectedBlockKeys: medicPeKeys,
    onPeStateChange: handleEditMedicPe,
    onBlockKeysChange: () => {},
    onPeNoteChange: () => {},
    onClose: closePane,
    keyPrefix: 'm-',
  })

  const medicPeBody = importedMedicNote && (
    medicPeState ? (
      <PEBody
        selectedBlockKeys={medicPeKeys}
        items={medicPeState.items}
        vitals={medicPeState.vitals}
        onToggleSystem={toggleMedicPeSystem}
        onOpenBlock={(blockKey) => setPaneScreen({ key: 'm-s-pe-block', params: { blockKey } })}
        onOpenVitals={() => setPaneScreen({ key: 'm-s-pe-vitals' })}
        onReorder={reorderMedicPe}
        additional={medicPeState.additional}
        onOpenFreeText={() => setPaneScreen({ key: 'm-s-pe-freetext' })}
      />
    ) : medicFieldText(importedMedicNote, 'pe') ? (
      <NoteText text={medicFieldText(importedMedicNote, 'pe')} />
    ) : null
  )

  const providerPeProps = {
    selectedBlockKeys,
    items: peState?.items ?? {},
    vitals: peState?.vitals ?? {},
    onToggleSystem: togglePeSystem,
    onOpenBlock: (blockKey: string) => setPaneScreen({ key: 's-pe-block', params: { blockKey } }),
    onOpenVitals: () => setPaneScreen({ key: 's-pe-vitals' }),
    onReorder: reorderPe,
    additional: peState?.additional ?? '',
    onOpenFreeText: () => setPaneScreen({ key: 's-pe-freetext' }),
  }

  const providerPeStarted = selectedBlockKeys.length > 0 || (!!peState && peStateHasContent(peState)) || !!peNote.trim()

  const peSection = importedMedicNote && medicPeBody ? (
    <NotePartSection
      label="Physical Exam"
      addLabel="Add exam"
      medic={{
        content: medicPeBody,
        ...medicAttribution(importedMedicNote, providerSignature),
        ...(medicPeState ? {} : { onEdit: () => openMedic('pe') }),
      }}
      provider={providerPeOpen || providerPeStarted
        ? { content: <PEBody {...providerPeProps} />, author: providerSignature || undefined }
        : null}
      action={providerPeOpen || providerPeStarted
        ? <PESectionMenu selectedBlockKeys={selectedBlockKeys} onToggleSystem={togglePeSystem} onOpenFreeText={providerPeProps.onOpenFreeText} />
        : undefined}
    />
  ) : (
    <PECenter {...providerPeProps} />
  )

  const { screens: planPaneScreens } = usePlanPaneScreens({
    planState,
    orderTags: planOrderTags,
    instructionTags: planInstructionTags,
    orderSets: planOrderSets,
    onPlanStateChange: setPlanState,
    onPlanNoteChange: setPlanNote,
    onClose: closePane,
  })

  const { screens: medicPlanPaneScreens } = usePlanPaneScreens({
    planState: medicPlanState,
    orderTags: planOrderTags,
    instructionTags: planInstructionTags,
    orderSets: planOrderSets,
    onPlanStateChange: setMedicPlanState,
    onPlanNoteChange: (text) => handleEditMedic('plan', text),
    onClose: closePane,
    keyPrefix: 'm-',
  })

  const medicAlgorithmEdit = useMemo(() => ({
    symptomCode: importedMedicNote?.medicSymptomCode ?? '',
    algorithmOptions: importedMedicNote?.medicAlgorithmOptions ?? [],
    cardStates: importedMedicNote?.medicCardStates ?? [],
    disposition: importedMedicNote?.medicDisposition ?? null,
    onChange: handleEditMedicAlgorithm,
  }), [importedMedicNote, handleEditMedicAlgorithm])

  const { screens: medicAlgorithmScreens } = useAlgorithmPaneScreens({
    edit: medicAlgorithmEdit,
    onClose: closePane,
    keyPrefix: 'm-',
  })

  const providerAlgorithmEdit = useMemo(() => ({
    symptomCode: providerAlgo?.symptomCode ?? '',
    algorithmOptions: providerAlgo?.algorithmOptions ?? [],
    cardStates: providerAlgo?.cardStates ?? [],
    disposition: providerAlgo?.disposition ?? null,
    onChange: (next: { symptomCode: string; algorithmOptions: AlgorithmOptions[]; cardStates: CardState[]; disposition?: dispositionType | null }) => {
      setProviderAlgo(next.algorithmOptions.length
        ? { symptomCode: next.symptomCode, algorithmOptions: next.algorithmOptions, cardStates: next.cardStates, disposition: next.disposition ?? null }
        : null)
    },
  }), [providerAlgo])

  const { screens: providerAlgorithmScreens } = useAlgorithmPaneScreens({
    edit: providerAlgorithmEdit,
    onClose: closePane,
    onRemove: (nav: StackNav) => {
      setProviderAlgo(null)
      if (nav.depth > 1) nav.pop(); else closePane()
    },
  })

  const medicAvailableDdx = useMemo(
    () => availableDdxFor(medicAlgorithmEdit.algorithmOptions, medicAlgorithmEdit.cardStates, medicAlgorithmEdit.disposition),
    [medicAlgorithmEdit],
  )

  const medicDdx = useMemo(
    () => [...(importedMedicNote?.medicDdx.selected ?? []), ...(importedMedicNote?.medicDdx.custom ?? [])],
    [importedMedicNote],
  )

  const medicAssessmentNode = importedMedicNote
    && (importedMedicNote.medicAlgorithmOptions.length > 0 || importedMedicNote.medicAssessmentNarrative.trim() || medicDdx.length > 0) && (
    <MedicAssessmentBody
      algorithmTitle={importedMedicNote.medicAlgorithmTitle}
      hasAlgorithm={importedMedicNote.medicAlgorithmOptions.length > 0}
      disposition={importedMedicNote.medicDisposition}
      amendedBy={importedMedicNote.medicAlgorithmAmendedBy}
      ddx={medicDdx}
      narrative={importedMedicNote.medicAssessmentNarrative}
      onOpenAlgorithm={() => setPaneScreen({ key: 'm-s-algo' })}
      onOpenNarrative={() => openMedic('assessment')}
    />
  )

  const providerAssessmentNode = providerAlgo && providerAlgo.algorithmOptions.length > 0 ? (
    <MedicAssessmentBody
      algorithmTitle={providerAlgorithmSymptom ? `${providerAlgorithmSymptom.icon}: ${providerAlgorithmSymptom.text}` : 'Algorithm'}
      hasAlgorithm
      disposition={providerAlgo.disposition}
      ddx={[]}
      narrative={assessmentNote}
      onOpenAlgorithm={() => setPaneScreen({ key: 's-algo' })}
      onOpenNarrative={() => openSection('assessment')}
    />
  ) : null

  const hasAlgorithm = !!providerAlgo?.algorithmOptions.length
    || !!importedMedicNote?.medicAlgorithmOptions.length

  const providerPartStarted: Record<MedicField, boolean> = {
    hpi: !!hpiNote.trim(),
    pe: providerPeStarted,
    assessment: !!assessmentNote.trim(),
    plan: !!planNote.trim(),
  }

  const addProviderPart = useCallback((field: MedicField) => {
    if (field === 'pe') {
      setProviderPeOpen(true)
      return
    }
    setPaneScreen({ key: field === 'plan' ? 's-plan' : `s-${field}` })
  }, [])

  const medicPartHasContent: Record<MedicField, boolean> = {
    hpi: !!importedMedicNote?.medicHpi.trim(),
    pe: !!medicPeBody,
    assessment: !!medicAssessmentNode,
    plan: !!importedMedicNote?.medicPlan.trim(),
  }

  const sameAuthor = sameNoteAuthor(importedMedicNote, providerSignature)

  const medicComplaint = importedMedicNote?.medicChiefComplaint ?? ''

  const providerAddFooter = (field: MedicField) => (
    importedMedicNote && !sameAuthor && medicPartHasContent[field] && !providerPartStarted[field] ? (
      <FooterPill>
        <ActionButton icon={Plus} label={ADD_PROVIDER_PART_LABELS[field]} onClick={() => addProviderPart(field)} />
      </FooterPill>
    ) : undefined
  )

  const withProviderAdd = (screens: Record<string, StackScreen>, field: MedicField): Record<string, StackScreen> =>
    Object.fromEntries(Object.entries(screens).map(([key, screen]) => [
      key,
      screen.footer ? screen : { ...screen, footer: () => providerAddFooter(field) },
    ]))

  const doneHeaderAction = (
    <PillButton icon={Check} iconSize={18} accent="success" onClick={closePane} label="Done" />
  )

  const paneScreens: Record<string, StackScreen> = {
    ...templateEditorScreens,
    ...pePaneScreens,
    ...planPaneScreens,
    ...withProviderAdd(medicPePaneScreens, 'pe'),
    ...withProviderAdd(medicPlanPaneScreens, 'plan'),
    ...medicAlgorithmScreens,
    ...providerAlgorithmScreens,
    'm-s-ddx': ddxPaneScreen(
      {
        available: medicAvailableDdx,
        selected: importedMedicNote?.medicDdx.selected ?? [],
        custom: importedMedicNote?.medicDdx.custom ?? [],
        onChange: handleEditMedicDdx,
      },
      doneHeaderAction,
    ),
    detail: {
      title: selectedTemplate?.name ?? 'Template',
      headerActions: (_p: unknown, nav: StackNav) => selectedTemplate ? (
        <PillButton
          icon={Pencil}
          iconSize={16}
          label="Edit"
          onClick={() => { handleTemplateEdit(selectedTemplate); nav.push('editor') }}
        />
      ) : null,
      rightFooter: selectedTemplate ? (
        <FooterPill side="right">
          <ActionButton
            icon={Check}
            label="Apply"
            variant="confirm"
            onClick={() => { handleApplyTemplate(selectedTemplate); setSelectedTemplateId(null); closePane() }}
          />
        </FooterPill>
      ) : undefined,
      render: () => selectedTemplate
        ? <TemplateDetailBody template={selectedTemplate} expanders={profile.textExpanders ?? []} orderSets={planOrderSets} />
        : null,
    },
    's-cc': {
      title: 'Chief Complaint',
      headerLeft: resetHeaderMenu(!medicComplaint && !!chiefComplaint.trim(), () => setChiefComplaint('')),
      headerActions: doneHeaderAction,
      render: () => (
        <TextSectionEditor
          value={medicComplaint || chiefComplaint}
          onChange={medicComplaint ? handleEditMedicCc : setChiefComplaint}
          placeholder="Chief complaint"
          multiline={false}
        />
      ),
    },
    's-hpi': {
      title: 'History of Present Illness',
      headerLeft: resetHeaderMenu(!!hpiNote.trim(), () => setHpiNote('')),
      headerActions: doneHeaderAction,
      render: () => <TextSectionEditor value={hpiNote} onChange={setHpiNote} placeholder="Chief complaint, onset, duration, character, associated symptoms..." />,
    },
    's-hx': historyPaneScreen(history, setHistory, doneHeaderAction),
    's-assessment': {
      title: 'Assessment',
      headerLeft: resetHeaderMenu(!!assessmentNote.trim(), () => setAssessmentNote('')),
      headerActions: doneHeaderAction,
      footer: (_p: unknown, nav: StackNav) => hasAlgorithm ? undefined : (
        <FooterPill side="left">
          <ActionButton icon={GitBranch} label="ADTMC" onClick={() => nav.push('s-algo-pick')} />
        </FooterPill>
      ),
      render: () => <TextSectionEditor value={assessmentNote} onChange={setAssessmentNote} placeholder="Clinical assessment, diagnosis, differential..." />,
    },
    'm-edit': {
      title: (p: { field: MedicField }) => MEDIC_FIELD_TITLES[p.field],
      headerLeft: (p: { field: MedicField }, nav: StackNav) => p.field === 'assessment' ? (
        <HeaderMenuPill
          side="left"
          label="Assessment actions"
          items={[{ key: 'ddx', label: 'Differentials', icon: ListOrdered, onAction: () => nav.push('m-s-ddx') }]}
        />
      ) : null,
      headerActions: doneHeaderAction,
      footer: (p: { field: MedicField }) => providerAddFooter(p.field),
      render: (p: { field: MedicField }) => importedMedicNote ? (
        <TextSectionEditor
          value={medicFieldText(importedMedicNote, p.field)}
          onChange={(text) => handleEditMedic(p.field, text)}
          placeholder={p.field === 'assessment' ? 'Medic assessment narrative...' : ''}
        />
      ) : null,
    },
  }

  const paneNavRef = useRef<StackNav | null>(null)
  const prevPaneRef = useRef<PaneScreen | null>(null)
  useLayoutEffect(() => {
    const prev = prevPaneRef.current
    prevPaneRef.current = paneScreen
    const nav = paneNavRef.current
    if (nav && prev && paneScreen && prev !== paneScreen && prev.key === paneScreen.key) {
      nav.reset()
      nav.replace(paneScreen.key, paneScreen.params)
    }
  }, [paneScreen])

  const paneStack = useStack({
    isOpen: paneOpen && !outputOpen,
    initial: paneScreen ?? { key: 'detail' },
    screens: paneScreens,
    navRef: paneNavRef,
  })

  const desktopHeaderRight = (
    <HeaderPill>
      <PillButton icon={ScanLine} iconSize={20} onClick={handleExpandImport} label="Import Medic Note" />
      <ProviderTemplateMenu
        templates={templates}
        orderSets={orderSetsForExport}
        onNew={handleNewTemplate}
        variant="header"
      />
      <PillButton icon={X} onClick={handleClose} label="Close" />
    </HeaderPill>
  )

  const mobileHeaderItems = useMemo<ContextMenuItem[]>(() => [
    { key: 'templates', label: 'Templates', icon: LayoutTemplate, onAction: () => setTemplateDrawerOpen(true) },
    { key: 'import', label: 'Import Medic Note', icon: ScanLine, onAction: handleExpandImport },
  ], [handleExpandImport])

  const headerTitle = providerNoteTitle(importedMedicNote, chiefComplaint) || 'Blank Note'

  const templateHits = useMemo(() => {
    const q = templateSearch.trim().toLowerCase()
    if (isMobile || !q) return []
    return templates.filter(t =>
      t.name.toLowerCase().includes(q) || templateFieldPreview(t).toLowerCase().includes(q),
    )
  }, [isMobile, templateSearch, templates])

  const templateDropdown = useMemo(() => {
    if (isMobile || !templateSearch.trim()) return null
    return (
      <SearchDropdownCard ariaLabel="Template search results">
        {templateHits.length === 0 ? (
          <div className="px-4 py-6 text-center">
            <p className="text-[10pt] text-primary">No templates for "{templateSearch.trim()}"</p>
            <p className="text-[9pt] text-tertiary mt-1">Try a template name or section</p>
          </div>
        ) : (
          <SearchDropdownGroup
            title="Templates"
            trailing={<span className="text-[9pt] text-tertiary">{templateHits.length}</span>}
          >
            {templateHits.map(t => (
              <button
                key={t.id}
                type="button"
                onClick={() => { setTemplateSearch(''); handleApplyTemplate(t) }}
                className="w-full flex items-center gap-2 py-2 pl-4 pr-4 text-left border-l-2 border-l-transparent hover:bg-secondary/5 transition-colors"
              >
                <span className="flex-1 min-w-0">
                  <span className="block text-[10pt] font-medium text-primary truncate">{t.name}</span>
                  <span className="block text-[9pt] text-tertiary truncate mt-0.5">{templateFieldPreview(t)}</span>
                </span>
              </button>
            ))}
          </SearchDropdownGroup>
        )}
      </SearchDropdownCard>
    )
  }, [isMobile, templateSearch, templateHits, handleApplyTemplate])

  const headerConfig = useMemo(() => {
    if (isMobile) {
      return {
        title: headerTitle,
        rightContent: (
          <HeaderPill>
            <HeaderMenuPill items={mobileHeaderItems} />
          </HeaderPill>
        ),
        hideDefaultClose: true,
      }
    }
    return {
      title: headerTitle,
      search: { value: templateSearch, onChange: setTemplateSearch, placeholder: 'Search templates', dropdown: templateDropdown },
      rightContent: desktopHeaderRight,
      hideDefaultClose: true,
    }
  }, [isMobile, desktopHeaderRight, mobileHeaderItems, headerTitle, templateSearch, templateDropdown])

  const providerNote = (
    <ProviderNote
      onOpenSection={openSection}
      onOpenMedic={openMedic}
      peSection={peSection}
      medicAssessmentNode={medicAssessmentNode}
      providerAssessmentNode={providerAssessmentNode}
      providerSignature={providerSignature}
      chiefComplaint={chiefComplaint}
      hpiNote={hpiNote}
      assessmentNote={assessmentNote}
      planNote={planNote}
      history={history}
      setHistory={setHistory}
      onOpenHistory={(key) => setPaneScreen({ key: 's-hx', params: { key } })}
      importedMedicNote={importedMedicNote}
    />
  )

  return (
    <BaseDrawer
      desktopPosition="left"
      isVisible={isVisible}
      onClose={handleClose}
      mobilePanel
      header={headerConfig}
      scrollDisabled
      glassHeader={isMobile}
    >
      <div className="relative h-full">
        {!isMobile ? (
          <div className="flex h-full">
            <DesktopRail>
              <div className="flex-1 min-h-0 overflow-y-auto">
                <ProviderTemplateTree
                  templates={templates}
                  activeTemplateId={selectedTemplateId}
                  onSelect={handleApplyTemplate}
                  onView={(t) => { setSelectedTemplateId(t.id); setPaneScreen({ key: 'detail' }) }}
                  onEdit={(t) => { handleTemplateEdit(t); setPaneScreen({ key: 'editor' }) }}
                  onDelete={(t) => handleTemplateDelete(t.id)}
                  onNew={handleNewTemplate}
                />
              </div>
            </DesktopRail>

            <div className="relative flex-1 min-w-0 flex flex-col min-h-0">
              <div className="flex-1 min-h-0 overflow-y-auto">
                <ContentWrapper>
                  {barcodeImport.error && (
                    <div className="px-4 pt-2">
                      <div className="text-[10pt] text-themeredred">{barcodeImport.error}</div>
                    </div>
                  )}
                  <div className="p-5 pb-24">
                    {providerNote}
                  </div>
                </ContentWrapper>
              </div>
              <AddFab dock="pinned" icon={ChevronRight} label="Next" onClick={goToOutput} />
            </div>

            <PaneCard
              isOpen={paneOpen && !outputOpen && paneStack.hasScreen}
              onClose={closePane}
              title={paneStack.title ?? 'Note detail'}
              onBack={paneStack.onBack}
              leading={paneStack.headerLeft}
              actions={paneStack.headerActions}
              footer={paneFooter(paneStack)}
              closeOnEsc={false}
              zIndex={40}
            >
              <StackBodyPad>{paneStack.body('')}</StackBodyPad>
            </PaneCard>
          </div>
        ) : (
            <ContentWrapper scrollable>
              <div className="pt-[calc(var(--drawer-header-h,3.5rem)+0.75rem)]">
                {barcodeImport.error && (
                  <div className="px-4 pt-2">
                    <div className="text-[10pt] text-themeredred">{barcodeImport.error}</div>
                  </div>
                )}
                <div className="px-5 pb-24">{providerNote}</div>
              </div>
            </ContentWrapper>
        )}

        {isMobile && <AddFab dock="pinned" icon={ChevronRight} label="Next" onClick={goToOutput} />}
        {isMobile && paneStack.hasScreen && (
          <StackSheet stack={paneStack} isOpen={paneOpen && !outputOpen} onClose={closePane} maxHeight={80}>
            {paneStack.body('')}
          </StackSheet>
        )}

        <PaneSurface
          isOpen={outputOpen}
          onClose={closePane}
          title={exportScreen ? exportFlow.title : 'Note Output'}
          onBack={exportScreen ? exportFlow.back : undefined}
          actions={exportScreen ? exportFlow.actions : undefined}
          loading={exportFlow.loading}
          closeOnEsc={false}
          width={480}
          maxHeight={90}
          desktopZIndex={70}
        >
          {!exportScreen && (
            <>
              <div className="px-4 py-3">
                <ProviderNoteOutput previewNote={previewNote} encodedValue={encodedValue} />
              </div>
              <AddFab
                dock="sticky"
                icon={Check}
                label="Finish"
                items={finishOptions}
                menuHeader="Finish note"
                onMenuOpenChange={setFinishOpen}
              />
            </>
          )}
          {exportScreen && exportFlow.body}
        </PaneSurface>
        {exportFlow.picker}

        <ImportResultPopover
          entry={{
            isOpen: importExpanded,
            text: barcodeImport.importText,
            onTextChange: barcodeImport.setImportText,
            onSubmit: barcodeImport.handleSubmit,
            onClose: handleCollapseImport,
            error: barcodeImport.error,
          }}
          stagedImage={barcodeImport.stagedImage}
          isScanning={barcodeImport.isScanning}
          scanRequested={barcodeImport.scanRequested}
          videoRef={barcodeImport.videoRef}
          isDecodingImage={barcodeImport.isDecodingImage}
          partProgress={barcodeImport.partProgress}
          onResetParts={barcodeImport.resetParts}
          anchorRect={null}
          onConfirmImage={barcodeImport.confirmStagedImage}
          onDismissImage={barcodeImport.clearStagedImage}
          onStopScan={barcodeImport.handleStopScan}
          onScanRest={barcodeImport.handleScan}
          onAddImage={barcodeImport.stageImage}
          onClose={barcodeImport.reset}
        />

        {isMobile && (
          <PaneSurface
            isOpen={templateDrawerOpen}
            onClose={() => setTemplateDrawerOpen(false)}
            title="Templates"
            maxHeight={60}
            backdrop="none"
            zIndex={1200}
            leading={
              <ProviderTemplateMenu
                templates={templates}
                orderSets={orderSetsForExport}
                onNew={handleNewTemplate}
                variant="ellipsis"
              />
            }
          >
            <div className="px-3 pt-1 pb-2">
              <SearchInput
                value={templateSearch}
                onChange={setTemplateSearch}
                placeholder="Search templates"
                className="w-full"
              />
            </div>
            <ProviderTemplateTree
              templates={templates}
              searchQuery={templateSearch}
              onSelect={(t) => { handleApplyTemplate(t); setTemplateDrawerOpen(false) }}
              onEdit={handleTemplateEdit}
              onDelete={(t) => handleTemplateDelete(t.id)}
              onNew={handleNewTemplate}
            />
          </PaneSurface>
        )}

        {isMobile && (
          <ProviderTemplateEditPopover
            state={templateEditState}
            onClose={() => setTemplateEditState(null)}
            onSave={handleTemplateSave}
            zIndex={1300}
          />
        )}
      </div>
    </BaseDrawer>
  )
}
