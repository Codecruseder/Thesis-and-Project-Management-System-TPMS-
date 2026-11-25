import { apiRequest } from './client'
import type {
  OpportunityStatus,
  ResearchOpportunity,
  ResearchOpportunityListResponse,
  ResearchOpportunityPayload,
} from '../types/auth'

interface OpportunityEnvelope {
  opportunity: ResearchOpportunity
}

interface OpportunitiesListEnvelope {
  opportunities: ResearchOpportunity[]
}

export async function fetchOpenOpportunities(
  filters: {
    search?: string
    department?: string
    faculty?: number
  } = {},
  signal?: AbortSignal,
): Promise<ResearchOpportunityListResponse> {
  const params = new URLSearchParams()
  if (filters.search?.trim()) params.set('search', filters.search.trim())
  if (filters.department?.trim()) params.set('department', filters.department.trim())
  if (filters.faculty) params.set('faculty', String(filters.faculty))
  const query = params.toString()
  const path = query
    ? `/api/research-opportunities/?${query}`
    : '/api/research-opportunities/'
  return apiRequest<ResearchOpportunityListResponse>(path, { signal })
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
