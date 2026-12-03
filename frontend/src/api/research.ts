import { notifyNotificationsChanged } from './auth'
import { apiRequest } from './client'
import type {
  ApplicationType,
  OpportunityApplication,
  OpportunityPosterRole,
  OpportunityStatus,
  ResearchOpportunity,
  ResearchOpportunityListResponse,
  ResearchOpportunityPayload,
  StudentApplicationsResponse,
} from '../types/auth'
import type { SupervisionRequest } from '../types/project'

interface OpportunityEnvelope {
  opportunity: ResearchOpportunity
}

interface OpportunitiesListEnvelope {
  opportunities: ResearchOpportunity[]
}

export interface RespondToApplicationResult {
  application: OpportunityApplication
  supervision_request?: SupervisionRequest
  team_invite?: unknown
  team_invite_status?: 'sent' | 'already_invited' | 'skipped' | 'none'
  team_invite_note?: string
}

export async function fetchOpenOpportunities(
  filters: {
    search?: string
    department?: string
    faculty?: number
    poster_role?: OpportunityPosterRole | 'ALL' | ''
    status?: OpportunityStatus | 'ALL'
    include_closed?: boolean
  } = {},
  signal?: AbortSignal,
): Promise<ResearchOpportunityListResponse> {
  const params = new URLSearchParams()
  if (filters.search?.trim()) params.set('search', filters.search.trim())
  if (filters.department?.trim()) params.set('department', filters.department.trim())
  if (filters.faculty) params.set('faculty', String(filters.faculty))
  if (filters.poster_role && filters.poster_role !== 'ALL') {
    params.set('poster_role', filters.poster_role)
  }
  if (filters.status) {
    params.set('status', filters.status)
  }
  if (filters.include_closed) {
    params.set('include_closed', 'true')
  }
  const query = params.toString()
  const path = query
    ? `/api/research-opportunities/?${query}`
    : '/api/research-opportunities/'
  return apiRequest<ResearchOpportunityListResponse>(path, { signal })
}

export async function updateAnyOpportunity(
  id: number,
  payload: Partial<ResearchOpportunityPayload>,
): Promise<ResearchOpportunity> {
  const res = await apiRequest<OpportunityEnvelope>(
    `/api/research-opportunities/${id}/`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  )
  return res.opportunity
}

export async function deleteAnyOpportunity(id: number): Promise<void> {
  await apiRequest<void>(`/api/research-opportunities/${id}/`, {
    method: 'DELETE',
  })
}

export async function fetchOpportunityDetail(
  id: number,
  signal?: AbortSignal,
): Promise<ResearchOpportunity> {
  const res = await apiRequest<OpportunityEnvelope>(
    `/api/research-opportunities/${id}/`,
    { signal },
  )
  return res.opportunity
}

export async function fetchMyOpportunities(
  signal?: AbortSignal,
): Promise<ResearchOpportunity[]> {
  const res = await apiRequest<OpportunitiesListEnvelope>(
    '/api/faculty/opportunities/',
    { signal },
  )
  return res.opportunities
}

export async function createOpportunity(
  payload: ResearchOpportunityPayload,
): Promise<ResearchOpportunity> {
  const res = await apiRequest<OpportunityEnvelope>(
    '/api/faculty/opportunities/',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  )
  return res.opportunity
}

export async function updateOpportunity(
  id: number,
  payload: Partial<ResearchOpportunityPayload>,
): Promise<ResearchOpportunity> {
  const res = await apiRequest<OpportunityEnvelope>(
    `/api/faculty/opportunities/${id}/`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  )
  return res.opportunity
}

export async function setOpportunityStatus(
  id: number,
  status: OpportunityStatus,
): Promise<ResearchOpportunity> {
  const res = await apiRequest<OpportunityEnvelope>(
    `/api/faculty/opportunities/${id}/status/`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    },
  )
  return res.opportunity
}

export async function fetchStudentOpportunities(
  signal?: AbortSignal,
): Promise<ResearchOpportunity[]> {
  const res = await apiRequest<OpportunitiesListEnvelope>(
    '/api/student/opportunities/',
    { signal },
  )
  return res.opportunities
}

export async function createStudentOpportunity(
  payload: ResearchOpportunityPayload,
): Promise<ResearchOpportunity> {
  const res = await apiRequest<OpportunityEnvelope>(
    '/api/student/opportunities/',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  )
  return res.opportunity
}

export async function updateStudentOpportunity(
  id: number,
  payload: Partial<ResearchOpportunityPayload>,
): Promise<ResearchOpportunity> {
  const res = await apiRequest<OpportunityEnvelope>(
    `/api/student/opportunities/${id}/`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  )
  return res.opportunity
}

export async function setStudentOpportunityStatus(
  id: number,
  status: OpportunityStatus,
): Promise<ResearchOpportunity> {
  const res = await apiRequest<OpportunityEnvelope>(
    `/api/student/opportunities/${id}/status/`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    },
  )
  return res.opportunity
}

export async function deleteStudentOpportunity(id: number): Promise<void> {
  await apiRequest<void>(`/api/student/opportunities/${id}/`, {
    method: 'DELETE',
  })
}

export async function applyToOpportunity(
  id: number,
  payload: {
    application_type: ApplicationType
    cover_message: string
  },
): Promise<OpportunityApplication> {
  const res = await apiRequest<{ application: OpportunityApplication }>(
    `/api/research-opportunities/${id}/apply/`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  )
  notifyNotificationsChanged()
  return res.application
}

export async function fetchMyApplications(
  signal?: AbortSignal,
): Promise<StudentApplicationsResponse> {
  return apiRequest<StudentApplicationsResponse>('/api/applications/my/', {
    signal,
  })
}

export async function withdrawApplication(
  id: number,
): Promise<OpportunityApplication> {
  const res = await apiRequest<{ application: OpportunityApplication }>(
    `/api/applications/${id}/withdraw/`,
    { method: 'POST' },
  )
  notifyNotificationsChanged()
  return res.application
}

export async function fetchReceivedApplications(
  opportunityId?: number,
  signal?: AbortSignal,
): Promise<OpportunityApplication[]> {
  const query = opportunityId ? `?opportunity=${opportunityId}` : ''
  const res = await apiRequest<{ applications: OpportunityApplication[] }>(
    `/api/applications/received/${query}`,
    { signal },
  )
  return res.applications
}

export async function respondToApplication(
  id: number,
  action: 'ACCEPT' | 'REJECT',
  reviewerNote = '',
  selfConfirm = false,
): Promise<RespondToApplicationResult> {
  const res = await apiRequest<RespondToApplicationResult>(
    `/api/applications/${id}/respond/`,
    {
      method: 'POST',
      body: JSON.stringify({
        action,
        reviewer_note: reviewerNote,
        self_confirm: selfConfirm,
      }),
    },
  )
  notifyNotificationsChanged()
  return res
}
