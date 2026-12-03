export type TeamStatus = 'DRAFT' | 'FORMED' | 'DISBANDED'
export type MembershipRole = 'LEADER' | 'MEMBER'
export type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED'

export interface TeamStudentSummary {
  id: number
  user_id: number
  first_name: string
  last_name: string
  full_name: string
  email: string
  student_id: string
  department: string
  batch_or_semester: string
  profile_picture: string | null
}

export interface DepartmentPolicySummary {
  department: string
  min_team_size: number
  max_team_size: number
  require_same_department: boolean
  is_custom_policy: boolean
}

export interface TeamPolicyCompliance extends DepartmentPolicySummary {
  current_member_count: number
  missing_for_formation: number
  remaining_slots: number
  is_undersized: boolean
  is_oversized: boolean
  department_compliant: boolean
  is_compliant: boolean
  can_invite_more: boolean
  policy_warning: string | null
}

export interface TeamMembership {
  id: number
  role: MembershipRole
  role_display: string
  joined_at: string
  student: TeamStudentSummary
}

export interface TeamInvitation {
  id: number
  team_id: number
  team_name: string
  team_department: string
  team_status: TeamStatus
  status: InvitationStatus
  status_display: string
  message: string
  created_at: string
  responded_at: string | null
  invited_by: TeamStudentSummary
  invitee: TeamStudentSummary
  team_compliance: TeamPolicyCompliance
}

export interface TeamDetail {
  id: number
  name: string
  department: string
  status: TeamStatus
  status_display: string
  leader: TeamStudentSummary | null
  is_leader: boolean
  is_roster_locked?: boolean
  formed_at: string | null
  created_at: string
  updated_at: string
  department_policy: TeamPolicyCompliance
  members: TeamMembership[]
  pending_invitations: TeamInvitation[]
}

export interface MyTeamResponse {
  team: TeamDetail | null
  department_policy: DepartmentPolicySummary
  incoming_invitations: TeamInvitation[]
}

export type TeamJoinRequestStatus =
  | 'PENDING'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'CANCELLED'

export interface TeamJoinRequest {
  id: number
  team_id: number
  team_name: string
  team_department: string
  team_status: TeamStatus
  student: TeamStudentSummary
  message: string
  status: TeamJoinRequestStatus
  status_display: string
  created_at: string
  responded_at: string | null
}

export interface TeamSearchResult {
  id: number
  name: string
  department: string
  status: TeamStatus
  status_display: string
  leader_id: number | null
  leader_name: string
  member_count: number
  min_members: number
  max_members: number
  is_roster_locked: boolean
  my_pending_join_request_id: number | null
}

export interface TeamSearchResponse {
  teams: TeamSearchResult[]
  has_active_team: boolean
  active_team_id: number | null
  active_team_name: string | null
}

export interface MyJoinRequestsResponse {
  incoming_join_requests: TeamJoinRequest[]
  outgoing_join_requests: TeamJoinRequest[]
}
