import { apiRequest } from './client'
import type {
  AdminCreatePayload,
  AdminManageListResponse,
  AdminManageUpdatePayload,
  AdminPasswordActionPayload,
  AdminPasswordActionResponse,
  EmailVerifyResponse,
  FacultyCreatePayload,
  FacultyDirectoryMember,
  FacultyManageListResponse,
  FacultyManageUpdatePayload,
  FacultyProfile,
  FacultyProfileUpdatePayload,
  FacultyRankingMember,
  LoginPayload,
  ManagedAdminMember,
  ManagedFacultyMember,
  ManagedStudentMember,
  NotificationItem,
  NotificationsResponse,
  ProfileUpdatePayload,
  RoleDashboardResponse,
  StudentCreatePayload,
  StudentDirectoryListResponse,
  StudentDirectoryMember,
  StudentManageListResponse,
  StudentManageUpdatePayload,
  StudentRegisterPayload,
  StudentRegisterResponse,
  User,
  UserRole,
} from '../types/auth'

export const NOTIFICATIONS_REFRESH_EVENT = 'tpms:notifications-refresh'

export function notifyNotificationsChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NOTIFICATIONS_REFRESH_EVENT))
  }
}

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
): Promise<StudentRegisterResponse> {
  return apiRequest<StudentRegisterResponse>('/api/auth/register/', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function verifyEmail(
  payload: { email: string; code: string } | { token: string },
): Promise<EmailVerifyResponse> {
  return apiRequest<EmailVerifyResponse>('/api/auth/verify-email/', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function resendEmailVerification(email: string): Promise<string> {
  const res = await apiRequest<{ detail: string }>(
    '/api/auth/verify-email/resend/',
    {
      method: 'POST',
      body: JSON.stringify({ email }),
    },
  )
  return res.detail
}

export async function updatePendingRegistrationEmail(payload: {
  current_email: string
  password: string
  new_email: string
}): Promise<{ email: string; email_dispatched: boolean; detail: string }> {
  return apiRequest<{ email: string; email_dispatched: boolean; detail: string }>(
    '/api/auth/register/update-email/',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  )
}

export async function requestEmailChange(payload: {
  new_email: string
  password: string
}): Promise<{ pending_email_change: string; detail: string }> {
  return apiRequest<{ pending_email_change: string; detail: string }>(
    '/api/auth/email/change-request/',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  )
}

export async function cancelEmailChange(): Promise<{ detail: string }> {
  return apiRequest<{ detail: string }>('/api/auth/email/change-request/', {
    method: 'DELETE',
  })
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

export async function requestPasswordReset(email: string): Promise<string> {
  const res = await apiRequest<{ detail: string }>(
    '/api/auth/password-reset/request/',
    {
      method: 'POST',
      body: JSON.stringify({ email }),
    },
  )
  return res.detail
}

export async function confirmPasswordResetToken(
  uid: string,
  token: string,
  signal?: AbortSignal,
): Promise<boolean> {
  const res = await apiRequest<{ valid: boolean; detail: string }>(
    '/api/auth/password-reset/confirm/',
    {
      method: 'POST',
      body: JSON.stringify({ uid, token }),
      signal,
    },
  )
  return res.valid
}

export async function completePasswordReset(payload: {
  uid: string
  token: string
  new_password: string
  confirm_password: string
}): Promise<string> {
  const res = await apiRequest<{ detail: string }>(
    '/api/auth/password-reset/complete/',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  )
  return res.detail
}

export async function fetchSessionUser(): Promise<User | null> {
  const res = await apiRequest<{ authenticated: boolean; user: User | null }>(
    '/api/auth/session/',
    { method: 'GET' },
  )
  return res.authenticated ? res.user : null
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

async function uploadProfilePictureRequest(path: string, file: File): Promise<User> {
  const formData = new FormData()
  formData.append('profile_picture', file)
  const res = await apiRequest<UserEnvelope>(path, {
    method: 'POST',
    body: formData,
  })
  return res.user
}

async function deleteProfilePictureRequest(path: string): Promise<User> {
  const res = await apiRequest<UserEnvelope>(path, {
    method: 'DELETE',
  })
  return res.user
}

export function uploadStudentProfilePicture(file: File): Promise<User> {
  return uploadProfilePictureRequest('/api/auth/me/picture/', file)
}

export function removeStudentProfilePicture(): Promise<User> {
  return deleteProfilePictureRequest('/api/auth/me/picture/')
}

export function uploadFacultyProfilePicture(file: File): Promise<User> {
  return uploadProfilePictureRequest('/api/faculty/me/picture/', file)
}

export function removeFacultyProfilePicture(): Promise<User> {
  return deleteProfilePictureRequest('/api/faculty/me/picture/')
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

export async function fetchFacultyRankings(
  limit?: number,
  signal?: AbortSignal,
): Promise<FacultyRankingMember[]> {
  const query = limit ? `?limit=${limit}` : ''
  const res = await apiRequest<{ rankings: FacultyRankingMember[] }>(
    `/api/faculty/rankings/${query}`,
    { signal },
  )
  return res.rankings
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

interface ManagedStudentEnvelope {
  student: ManagedStudentMember
}

export async function fetchManagedStudents(
  filters: {
    search?: string
    department?: string
    status?: 'active' | 'inactive' | ''
  } = {},
  signal?: AbortSignal,
): Promise<StudentManageListResponse> {
  const params = new URLSearchParams()
  if (filters.search?.trim()) params.set('search', filters.search.trim())
  if (filters.department?.trim()) params.set('department', filters.department.trim())
  if (filters.status) params.set('status', filters.status)
  const query = params.toString()
  const path = query ? `/api/student-management/?${query}` : '/api/student-management/'
  return apiRequest<StudentManageListResponse>(path, { signal })
}

export async function createManagedStudent(
  payload: StudentCreatePayload,
): Promise<ManagedStudentMember> {
  const res = await apiRequest<ManagedStudentEnvelope>('/api/student-management/', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.student
}

export async function updateManagedStudent(
  id: number,
  payload: StudentManageUpdatePayload,
): Promise<ManagedStudentMember> {
  const res = await apiRequest<ManagedStudentEnvelope>(
    `/api/student-management/${id}/`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  )
  return res.student
}

export async function setManagedStudentActive(
  id: number,
  isActive: boolean,
): Promise<ManagedStudentMember> {
  const res = await apiRequest<ManagedStudentEnvelope>(
    `/api/student-management/${id}/status/`,
    {
      method: 'PATCH',
      body: JSON.stringify({ is_active: isActive }),
    },
  )
  return res.student
}

interface ManagedAdminEnvelope {
  admin: ManagedAdminMember
}

export async function fetchManagedAdmins(
  filters: {
    search?: string
    status?: 'active' | 'inactive' | ''
  } = {},
  signal?: AbortSignal,
): Promise<AdminManageListResponse> {
  const params = new URLSearchParams()
  if (filters.search?.trim()) params.set('search', filters.search.trim())
  if (filters.status) params.set('status', filters.status)
  const query = params.toString()
  const path = query ? `/api/admin-management/?${query}` : '/api/admin-management/'
  return apiRequest<AdminManageListResponse>(path, { signal })
}

export async function createManagedAdmin(
  payload: AdminCreatePayload,
): Promise<ManagedAdminMember> {
  const res = await apiRequest<ManagedAdminEnvelope>('/api/admin-management/', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.admin
}

export async function updateManagedAdmin(
  id: number,
  payload: AdminManageUpdatePayload,
): Promise<ManagedAdminMember> {
  const res = await apiRequest<ManagedAdminEnvelope>(`/api/admin-management/${id}/`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
  return res.admin
}

export async function setManagedAdminActive(
  id: number,
  isActive: boolean,
): Promise<ManagedAdminMember> {
  const res = await apiRequest<ManagedAdminEnvelope>(
    `/api/admin-management/${id}/status/`,
    {
      method: 'PATCH',
      body: JSON.stringify({ is_active: isActive }),
    },
  )
  return res.admin
}

export async function manageAdminUserPassword(
  userId: number,
  payload: AdminPasswordActionPayload,
): Promise<AdminPasswordActionResponse> {
  const res = await apiRequest<AdminPasswordActionResponse>(
    `/api/admin/users/${userId}/password/`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  )
  notifyNotificationsChanged()
  return res
}

export async function fetchStudentDirectory(
  search?: string,
  department?: string,
  teamStatus?: '' | 'available' | 'in_team',
  signal?: AbortSignal,
): Promise<StudentDirectoryListResponse> {
  const params = new URLSearchParams()
  if (search && search.trim()) {
    params.set('search', search.trim())
  }
  if (department && department.trim()) {
    params.set('department', department.trim())
  }
  if (teamStatus) {
    params.set('team_status', teamStatus)
  }
  const query = params.toString()
  const path = query ? `/api/students/?${query}` : '/api/students/'
  return apiRequest<StudentDirectoryListResponse>(path, { signal })
}

export async function fetchStudentDetail(
  id: number,
  signal?: AbortSignal,
): Promise<StudentDirectoryMember> {
  const res = await apiRequest<{ student: StudentDirectoryMember }>(
    `/api/students/${id}/`,
    { signal },
  )
  return res.student
}

export async function fetchNotifications(
  signal?: AbortSignal,
): Promise<NotificationsResponse> {
  return apiRequest<NotificationsResponse>('/api/notifications/', { signal })
}

export async function markNotificationRead(
  id: number,
): Promise<{ notification: NotificationItem; unread_count: number }> {
  const res = await apiRequest<{
    notification: NotificationItem
    unread_count: number
  }>(`/api/notifications/${id}/read/`, { method: 'POST' })
  notifyNotificationsChanged()
  return res
}

export async function markAllNotificationsRead(): Promise<{
  unread_count: number
}> {
  const res = await apiRequest<{ unread_count: number }>(
    '/api/notifications/read-all/',
    { method: 'POST' },
  )
  notifyNotificationsChanged()
  return res
}
