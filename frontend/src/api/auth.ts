import { apiRequest } from './client'
import type {
  FacultyCreatePayload,
  FacultyDirectoryMember,
  FacultyManageListResponse,
  FacultyManageUpdatePayload,
  FacultyProfile,
  FacultyProfileUpdatePayload,
  LoginPayload,
  ManagedFacultyMember,
  ProfileUpdatePayload,
  RoleDashboardResponse,
  StudentRegisterPayload,
  User,
  UserRole,
} from '../types/auth'

interface UserEnvelope {
  user: User
}

interface FacultyProfileEnvelope {
  faculty_profile: FacultyProfile
}

interface FacultyListEnvelope {
  faculty: FacultyDirectoryMember[]
}

interface FacultyDetailEnvelope {
  faculty: FacultyDirectoryMember
}

export async function registerStudent(
  payload: StudentRegisterPayload,
): Promise<User> {
  const res = await apiRequest<UserEnvelope>('/api/auth/register/', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.user
}

export async function loginUser(payload: LoginPayload): Promise<User> {
  const res = await apiRequest<UserEnvelope>('/api/auth/login/', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.user
}

export async function logoutUser(): Promise<void> {
  await apiRequest<{ detail: string }>('/api/auth/logout/', {
    method: 'POST',
  })
}

export async function fetchCurrentUser(): Promise<User> {
  const res = await apiRequest<UserEnvelope>('/api/auth/me/')
  return res.user
}

export async function updateCurrentProfile(
  payload: ProfileUpdatePayload,
): Promise<User> {
  const res = await apiRequest<UserEnvelope>('/api/auth/me/', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
  return res.user
}

export async function fetchFacultyProfile(): Promise<FacultyProfile> {
  const res = await apiRequest<FacultyProfileEnvelope>('/api/faculty/me/')
  return res.faculty_profile
}

export async function updateFacultyProfile(
  payload: FacultyProfileUpdatePayload,
): Promise<FacultyProfile> {
  const res = await apiRequest<FacultyProfileEnvelope>('/api/faculty/me/', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
  return res.faculty_profile
}

const ROLE_DASHBOARD_API: Record<UserRole, string> = {
  STUDENT: '/api/dashboards/student/',
  FACULTY: '/api/dashboards/faculty/',
  COORDINATOR: '/api/dashboards/coordinator/',
  ADMIN: '/api/dashboards/admin/',
  DEFENSE_PANEL: '/api/dashboards/defense-panel/',
}

export async function fetchRoleDashboard(
  role: UserRole,
): Promise<RoleDashboardResponse> {
  return apiRequest<RoleDashboardResponse>(ROLE_DASHBOARD_API[role])
}

export async function fetchFacultyDirectory(
  search?: string,
  department?: string,
  signal?: AbortSignal,
): Promise<FacultyDirectoryMember[]> {
  const params = new URLSearchParams()
  if (search && search.trim()) {
    params.set('search', search.trim())
  }
  if (department && department.trim()) {
    params.set('department', department.trim())
  }
  const query = params.toString()
  const path = query ? `/api/faculty/?${query}` : '/api/faculty/'
  const res = await apiRequest<FacultyListEnvelope>(path, { signal })
  return res.faculty
}

export async function fetchFacultyDetail(
  id: number,
  signal?: AbortSignal,
): Promise<FacultyDirectoryMember> {
  const res = await apiRequest<FacultyDetailEnvelope>(`/api/faculty/${id}/`, {
    signal,
  })
  return res.faculty
}

interface ManagedFacultyEnvelope {
  faculty: ManagedFacultyMember
}

export async function fetchManagedFaculty(
  filters: {
    search?: string
    department?: string
    status?: 'active' | 'inactive' | ''
  } = {},
  signal?: AbortSignal,
): Promise<FacultyManageListResponse> {
  const params = new URLSearchParams()
  if (filters.search?.trim()) params.set('search', filters.search.trim())
  if (filters.department?.trim()) params.set('department', filters.department.trim())
  if (filters.status) params.set('status', filters.status)
  const query = params.toString()
  const path = query ? `/api/faculty-management/?${query}` : '/api/faculty-management/'
  return apiRequest<FacultyManageListResponse>(path, { signal })
}

export async function createManagedFaculty(
  payload: FacultyCreatePayload,
): Promise<ManagedFacultyMember> {
  const res = await apiRequest<ManagedFacultyEnvelope>('/api/faculty-management/', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.faculty
}

export async function updateManagedFaculty(
  id: number,
  payload: FacultyManageUpdatePayload,
): Promise<ManagedFacultyMember> {
  const res = await apiRequest<ManagedFacultyEnvelope>(`/api/faculty-management/${id}/`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
  return res.faculty
}

export async function setManagedFacultyActive(
  id: number,
  isActive: boolean,
): Promise<ManagedFacultyMember> {
  const res = await apiRequest<ManagedFacultyEnvelope>(
    `/api/faculty-management/${id}/status/`,
    {
      method: 'PATCH',
      body: JSON.stringify({ is_active: isActive }),
    },
  )
  return res.faculty
}
