import type { AdminClinic, AdminUser } from '../../../lib/adminService'
import type { SubCluster } from '../../../lib/subClusterService'
import { adminUserName } from '../../../lib/adminModel'
import { buildScopeIndex } from '../adminScope'

export const MAX_DRAWERS = 5

export interface CabinetFolder {
  userId: string
  surname: string
  initial: string
  label: string
  sub: string | null
  flagged: boolean
}

export interface CabinetDrawer {
  key: string
  clinicId: string
  name: string
  link: boolean
  clusters: number
  memberIds: string[]
  flagged: number
  folders: CabinetFolder[]
}

export interface Cabinet {
  key: string
  title: string
  under: string | null
  drawers: CabinetDrawer[]
}

export interface CabinetModel {
  cabinets: Cabinet[]
  looseIds: string[]
}

const sortName = (u: AdminUser) => `${u.last_name ?? ''} ${u.first_name ?? ''}`.trim() || u.email

export function buildCabinetModel(
  clinics: AdminClinic[],
  users: AdminUser[],
  subClusters: SubCluster[],
  isFlagged: (u: AdminUser) => boolean,
): CabinetModel {
  const { clinicChildren, rootClinics } = buildScopeIndex(clinics)
  const known = new Set(clinics.map(c => c.id))
  const members = new Map<string, AdminUser[]>()
  const looseIds: string[] = []
  for (const u of [...users].sort((a, b) => sortName(a).localeCompare(sortName(b)))) {
    if (!u.clinic_id || !known.has(u.clinic_id)) { looseIds.push(u.id); continue }
    const list = members.get(u.clinic_id)
    if (list) list.push(u)
    else members.set(u.clinic_id, [u])
  }
  const units = new Map<string, SubCluster[]>()
  for (const s of subClusters) units.set(s.clinic_id, [...(units.get(s.clinic_id) ?? []), s])

  const kidsOf = (id: string) => clinicChildren.get(id) ?? []
  const treeOf = (c: AdminClinic): AdminClinic[] => [c, ...kidsOf(c.id).flatMap(treeOf)]

  const folder = (u: AdminUser, sub: string | null): CabinetFolder => ({
    userId: u.id,
    surname: u.last_name || adminUserName(u),
    initial: u.last_name && u.first_name ? u.first_name.charAt(0) : '',
    label: [u.rank, adminUserName(u)].filter(Boolean).join(' '),
    sub,
    flagged: isFlagged(u),
  })

  const ownDrawer = (c: AdminClinic): CabinetDrawer => {
    const people = members.get(c.id) ?? []
    const subs = units.get(c.id) ?? []
    const subIds = new Set(subs.map(s => s.id))
    const rest = people.filter(u => !u.sub_cluster_id || !subIds.has(u.sub_cluster_id))
    const grouped = subs.flatMap(s => people.filter(u => u.sub_cluster_id === s.id).map(u => folder(u, s.name)))
    const folders = [...grouped, ...rest.map(u => folder(u, grouped.length > 0 ? 'No sub-cluster' : null))]
    return {
      key: c.id,
      clinicId: c.id,
      name: c.name,
      link: false,
      clusters: 1,
      memberIds: people.map(u => u.id),
      flagged: folders.filter(f => f.flagged).length,
      folders,
    }
  }

  const linkDrawer = (c: AdminClinic): CabinetDrawer => {
    const tree = treeOf(c)
    const people = tree.flatMap(t => members.get(t.id) ?? [])
    return {
      key: `to:${c.id}`,
      clinicId: c.id,
      name: c.name,
      link: true,
      clusters: tree.length,
      memberIds: people.map(u => u.id),
      flagged: people.filter(isFlagged).length,
      folders: [],
    }
  }

  const cabinets: Cabinet[] = []
  const addCabinets = (key: string, title: string, under: string | null, drawers: CabinetDrawer[]) => {
    for (let i = 0; i < drawers.length; i += MAX_DRAWERS) {
      cabinets.push({ key: `${key}:${i}`, title, under, drawers: drawers.slice(i, i + MAX_DRAWERS) })
    }
  }
  const walk = (c: AdminClinic, parent: AdminClinic | null) => {
    const kids = kidsOf(c.id)
    const drawers = kids.map(k => (kidsOf(k.id).length > 0 ? linkDrawer(k) : ownDrawer(k)))
    addCabinets(c.id, c.name, parent?.name ?? null, [ownDrawer(c), ...drawers])
    for (const k of kids) if (kidsOf(k.id).length > 0) walk(k, c)
  }

  const single = rootClinics.filter(c => kidsOf(c.id).length === 0)
  for (const c of rootClinics) if (kidsOf(c.id).length > 0) walk(c, null)
  addCabinets('single', single.length === 1 ? single[0].name : 'Single clusters', null, single.map(ownDrawer))

  return { cabinets, looseIds }
}
