import { supabase } from './supabase'
import { createLogger } from '../Utilities/Logger'
import { ok, err, succeed, fail, rpcNullable, type Result, type ServiceResult } from './result'
import { getErrorMessage } from '../Utilities/errorUtils'


const logger = createLogger('SubClusterService')

export interface SubCluster {
  id: string
  clinic_id: string
  name: string
  created_at: string
}

export async function fetchSubClusters(clinicId: string): Promise<Result<SubCluster[]>> {
  const { data, error } = await supabase
    .from('sub_clusters')
    .select('id, clinic_id, name, created_at')
    .eq('clinic_id', clinicId)
    .order('name', { ascending: true })
  if (error) {
    logger.warn('fetchSubClusters failed:', error.message)
    return err(error.message)
  }
  return ok((data ?? []) as SubCluster[])
}

export async function createSubCluster(name: string): Promise<ServiceResult<{ subCluster: SubCluster }>> {
  const { data, error } = await supabase.rpc('create_sub_cluster', { p_name: name })
  if (error) {
    logger.error('createSubCluster failed:', error.message)
    return fail(getErrorMessage(error))
  }
  return succeed({ subCluster: data as SubCluster })
}

export async function renameSubCluster(id: string, name: string): Promise<ServiceResult<{ subCluster: SubCluster }>> {
  const { data, error } = await supabase.rpc('rename_sub_cluster', { p_id: id, p_name: name })
  if (error) {
    logger.error('renameSubCluster failed:', error.message)
    return fail(getErrorMessage(error))
  }
  return succeed({ subCluster: data as SubCluster })
}

export async function deleteSubCluster(id: string): Promise<ServiceResult> {
  const { error } = await supabase.rpc('delete_sub_cluster', { p_id: id })
  if (error) {
    logger.error('deleteSubCluster failed:', error.message)
    return fail(getErrorMessage(error))
  }
  return succeed()
}

export async function setMemberSubCluster(userId: string, subClusterId: string | null): Promise<ServiceResult> {
  const { error } = await supabase.rpc('supervisor_set_sub_cluster', {
    p_user_id: userId,
    p_sub_cluster_id: rpcNullable(subClusterId),
  })
  if (error) {
    logger.error('setMemberSubCluster failed:', error.message)
    return fail(getErrorMessage(error))
  }
  return succeed()
}


export async function fetchAllSubClusters(): Promise<Result<SubCluster[]>> {
  const { data, error } = await supabase
    .from('sub_clusters')
    .select('id, clinic_id, name, created_at')
    .order('name', { ascending: true })
  if (error) {
    logger.warn('fetchAllSubClusters failed:', error.message)
    return err(error.message)
  }
  return ok((data ?? []) as SubCluster[])
}

export async function fetchClinicSubClusters(clinicId: string): Promise<Result<SubCluster[]>> {
  const { data, error } = await supabase
    .from('sub_clusters')
    .select('id, clinic_id, name, created_at')
    .eq('clinic_id', clinicId)
    .order('name', { ascending: true })
  if (error) {
    logger.warn('fetchClinicSubClusters failed:', error.message)
    return err(error.message)
  }
  return ok((data ?? []) as SubCluster[])
}

export async function adminSetMemberSubCluster(userId: string, subClusterId: string | null): Promise<ServiceResult> {
  const { error } = await supabase.rpc('admin_set_sub_cluster', {
    p_user_id: userId,
    p_sub_cluster_id: rpcNullable(subClusterId),
  })
  if (error) {
    logger.error('adminSetMemberSubCluster failed:', error.message)
    return fail(getErrorMessage(error))
  }
  return succeed()
}

export async function adminCreateSubCluster(clinicId: string, name: string): Promise<ServiceResult<{ subCluster: SubCluster }>> {
  const { data, error } = await supabase.rpc('admin_create_sub_cluster', { p_clinic_id: clinicId, p_name: name })
  if (error) {
    logger.error('adminCreateSubCluster failed:', error.message)
    return fail(getErrorMessage(error))
  }
  return succeed({ subCluster: data as SubCluster })
}

export async function adminRenameSubCluster(id: string, name: string): Promise<ServiceResult<{ subCluster: SubCluster }>> {
  const { data, error } = await supabase.rpc('admin_rename_sub_cluster', { p_id: id, p_name: name })
  if (error) {
    logger.error('adminRenameSubCluster failed:', error.message)
    return fail(getErrorMessage(error))
  }
  return succeed({ subCluster: data as SubCluster })
}

export async function adminDeleteSubCluster(id: string): Promise<ServiceResult> {
  const { error } = await supabase.rpc('admin_delete_sub_cluster', { p_id: id })
  if (error) {
    logger.error('adminDeleteSubCluster failed:', error.message)
    return fail(getErrorMessage(error))
  }
  return succeed()
}
