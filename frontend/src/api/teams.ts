import { notifyNotificationsChanged } from './auth'
import { apiRequest } from './client'
import type {
  MyJoinRequestsResponse,
  MyTeamResponse,
  TeamDetail,
  TeamInvitation,
  TeamJoinRequest,
  TeamSearchResponse,
  TeamStudentSummary,
} from '../types/team'

interface TeamEnvelope {
  team: TeamDetail
}

interface InvitationEnvelope {
  invitation: TeamInvitation
}

interface AcceptInvitationResponse {
  invitation: TeamInvitation
  team: TeamDetail
}

interface LeaveTeamResponse {
  disbanded: boolean
  team: TeamDetail | null
}

export function fetchMyTeam(signal?: AbortSignal): Promise<MyTeamResponse> {
  return apiRequest<MyTeamResponse>('/api/teams/my-team/', { signal })
}

export async function createTeam(name: string): Promise<TeamDetail> {
  const res = await apiRequest<TeamEnvelope>('/api/teams/', {
    method: 'POST',
    body: JSON.stringify({ name }),
  })
  return res.team
}

export async function fetchTeamDetail(
  id: number,
  signal?: AbortSignal,
): Promise<TeamDetail> {
  const res = await apiRequest<TeamEnvelope>(`/api/teams/${id}/`, { signal })
  return res.team
}

export async function renameTeam(id: number, name: string): Promise<TeamDetail> {
  const res = await apiRequest<TeamEnvelope>(`/api/teams/${id}/`, {
    method: 'PATCH',
    body: JSON.stringify({ name }),
  })
  return res.team
}

export async function leaveMyTeam(
  newLeaderId?: number | null,
): Promise<LeaveTeamResponse> {
  const res = await apiRequest<LeaveTeamResponse>('/api/teams/my-team/leave/', {
    method: 'POST',
    body: JSON.stringify(
      newLeaderId != null ? { new_leader_id: newLeaderId } : {},
    ),
  })
  notifyNotificationsChanged()
  return res
}

export async function transferTeamLeadership(
  newLeaderId: number,
): Promise<TeamDetail> {
  const res = await apiRequest<TeamEnvelope>(
    '/api/teams/my-team/transfer-leadership/',
    {
      method: 'POST',
      body: JSON.stringify({ new_leader_id: newLeaderId }),
    },
  )
  notifyNotificationsChanged()
  return res.team
}

export async function removeTeamMember(
  membershipId: number,
): Promise<TeamDetail> {
  const res = await apiRequest<TeamEnvelope>(
    `/api/teams/my-team/members/${membershipId}/remove/`,
    {
      method: 'POST',
    },
  )
  notifyNotificationsChanged()
  return res.team
}

export async function searchEligibleStudents(
  search: string,
  signal?: AbortSignal,
): Promise<TeamStudentSummary[]> {
  const params = new URLSearchParams({ search: search.trim() })
  const res = await apiRequest<{ students: TeamStudentSummary[] }>(
    `/api/teams/eligible-students/?${params.toString()}`,
    { signal },
  )
  return res.students
}

export async function sendTeamInvitation(payload: {
  invitee_id?: number
  identifier?: string
  message?: string
}): Promise<TeamInvitation> {
  const res = await apiRequest<InvitationEnvelope>('/api/teams/invitations/', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  notifyNotificationsChanged()
  return res.invitation
}

export async function acceptTeamInvitation(
  invitationId: number,
): Promise<AcceptInvitationResponse> {
  const res = await apiRequest<AcceptInvitationResponse>(
    `/api/teams/invitations/${invitationId}/accept/`,
    {
      method: 'POST',
    },
  )
  notifyNotificationsChanged()
  return res
}

export async function declineTeamInvitation(
  invitationId: number,
): Promise<TeamInvitation> {
  const res = await apiRequest<InvitationEnvelope>(
    `/api/teams/invitations/${invitationId}/decline/`,
    {
      method: 'POST',
    },
  )
  notifyNotificationsChanged()
  return res.invitation
}

export async function cancelTeamInvitation(
  invitationId: number,
): Promise<TeamInvitation> {
  const res = await apiRequest<InvitationEnvelope>(
    `/api/teams/invitations/${invitationId}/cancel/`,
    {
      method: 'POST',
    },
  )
  notifyNotificationsChanged()
  return res.invitation
}

export async function searchTeams(
  query: string,
  signal?: AbortSignal,
): Promise<TeamSearchResponse> {
  const params = new URLSearchParams()
  if (query.trim()) {
    params.set('q', query.trim())
  }
  const suffix = params.toString() ? `?${params.toString()}` : ''
  return apiRequest<TeamSearchResponse>(`/api/teams/search/${suffix}`, {
    signal,
  })
}

export async function applyToJoinTeam(
  teamId: number,
  message = '',
): Promise<TeamJoinRequest> {
  const res = await apiRequest<{ join_request: TeamJoinRequest }>(
    `/api/teams/${teamId}/join-requests/`,
    {
      method: 'POST',
      body: JSON.stringify({ message }),
    },
  )
  notifyNotificationsChanged()
  return res.join_request
}

export function fetchMyJoinRequests(
  signal?: AbortSignal,
): Promise<MyJoinRequestsResponse> {
  return apiRequest<MyJoinRequestsResponse>('/api/teams/my/join-requests/', {
    signal,
  })
}

export async function respondToJoinRequest(
  requestId: number,
  action: 'accept' | 'decline',
): Promise<{ join_request: TeamJoinRequest; team: TeamDetail }> {
  const res = await apiRequest<{ join_request: TeamJoinRequest; team: TeamDetail }>(
    `/api/teams/join-requests/${requestId}/respond/`,
    {
      method: 'POST',
      body: JSON.stringify({ action }),
    },
  )
  notifyNotificationsChanged()
  return res
}
