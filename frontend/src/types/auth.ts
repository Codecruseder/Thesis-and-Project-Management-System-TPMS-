export type UserRole =
  | 'STUDENT'
  | 'FACULTY'
  | 'COORDINATOR'
  | 'ADMIN'
  | 'DEFENSE_PANEL'

export interface SocialLinks {
  linkedin?: string
  github?: string
  facebook?: string
  instagram?: string
  youtube?: string
}

export interface StudentProfile {
  student_id: string
  department: string
  batch_or_semester: string
  research_interests: string[]
  whatsapp_number: string
  social_links: SocialLinks
  profile_picture: string | null
  created_at: string
  updated_at: string
}

export interface FacultyAchievement {
  title: string
  issuer: string
  year: string
  description: string
}

export interface FacultyEducation {
  degree: string
  institution: string
  field_of_study: string
  start_year: string
  end_year: string
}

export interface FacultyCertificate {
  name: string
  issuer: string
  issue_date: string
  credential_id: string
  credential_url: string
  is_verified: boolean
}

export interface FacultyProfile {
  department: string
  designation: string
  biography: string
  research_interests: string[]
  achievements: FacultyAchievement[]
  education: FacultyEducation[]
  verified_certificates: FacultyCertificate[]
  completed_theses_count: number
  supervised_students_count: number
  max_supervision_quota?: number
  confirmed_load?: number
  reserved_load?: number
  used_slots?: number
  active_load?: number
  available_slots?: number
  whatsapp_number: string
  social_links: SocialLinks
  profile_picture: string | null
  created_at: string
  updated_at: string
}

export interface CoordinatorProfile {
  department: string
  created_at: string
  updated_at: string
}

export interface User {
  id: number
  email: string
  recovery_email: string
  is_email_verified?: boolean
  pending_email_change?: string | null
  first_name: string
  last_name: string
  role: UserRole
  role_display: string
  is_active: boolean
  date_joined: string
  student_profile: StudentProfile | null
  faculty_profile: FacultyProfile | null
  coordinator_profile: CoordinatorProfile | null
}

export interface StudentRegisterResponse {
  verification_required: boolean
  email: string
  email_dispatched: boolean
  expires_in_minutes: number
  detail: string
}

export interface EmailVerifyResponse {
  verified: boolean
  purpose: 'REGISTER' | 'CHANGE_EMAIL'
  email: string
  user?: User | null
  detail: string
}

export interface StudentRegisterPayload {
  email: string
  recovery_email?: string
  password: string
  confirm_password: string
  first_name: string
  last_name: string
  student_id: string
  department: string
  batch_or_semester: string
}

export interface LoginPayload {
  identifier?: string
  email?: string
  password: string
}

export interface ProfileUpdatePayload {
  first_name?: string
  last_name?: string
  recovery_email?: string
  department?: string
  batch_or_semester?: string
  research_interests?: string[]
  whatsapp_number?: string
  social_links?: SocialLinks
}

export interface FacultyProfileUpdatePayload {
  department?: string
  designation?: string
  biography?: string
  research_interests?: string[]
  achievements?: FacultyAchievement[]
  education?: FacultyEducation[]
  verified_certificates?: FacultyCertificate[]
  whatsapp_number?: string
  social_links?: SocialLinks
}

export interface RoleDashboardResponse {
  dashboard: string
  role: UserRole
  user_name: string
  upcoming_modules: string[]
}

export interface FacultyOpenOpportunitySummary {
  id: number
  title: string
  research_area: string
  required_skills: string[]
  max_teams: number
  status: OpportunityStatus
  created_at: string
}

export interface FacultyDirectoryMember {
  id: number
  user_id: number
  first_name: string
  last_name: string
  full_name: string
  email: string
  department: string
  designation: string
  biography: string
  research_interests: string[]
  achievements: FacultyAchievement[]
  education: FacultyEducation[]
  verified_certificates: FacultyCertificate[]
  completed_theses_count: number
  supervised_students_count: number
  max_supervision_quota?: number
  confirmed_load?: number
  reserved_load?: number
  used_slots?: number
  active_load?: number
  available_slots?: number
  whatsapp_number: string
  social_links: SocialLinks
  profile_picture: string | null
  updated_at: string
  open_opportunities?: FacultyOpenOpportunitySummary[]
}

export interface StudentOpenOpportunitySummary {
  id: number
  title: string
  research_area: string
  required_skills: string[]
  max_teams: number
  status: OpportunityStatus
  created_at: string
}

export interface StudentCurrentTeam {
  id: number
  name: string
  status: 'DRAFT' | 'FORMED' | 'DISBANDED'
  role: 'LEADER' | 'MEMBER'
  member_count: number
  max_members: number
}

export interface StudentPendingInvitationSummary {
  id: number
  team_id: number
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED'
  message: string
  created_at: string
}

export interface StudentDirectoryMember {
  id: number
  user_id: number
  first_name: string
  last_name: string
  full_name: string
  email: string
  student_id: string
  department: string
  batch_or_semester: string
  research_interests: string[]
  whatsapp_number: string
  social_links: SocialLinks
  profile_picture: string | null
  current_team: StudentCurrentTeam | null
  pending_invitation?: StudentPendingInvitationSummary | null
  updated_at: string
  open_opportunities?: StudentOpenOpportunitySummary[]
}

export interface StudentDirectoryListResponse {
  students: StudentDirectoryMember[]
  departments: string[]
}

export interface FacultyRankingMember {
  id: number
  rank: number
  first_name: string
  last_name: string
  full_name: string
  department: string
  designation: string
  profile_picture: string | null
  completed_theses_count: number
  supervised_students_count: number
  completed_projects_count?: number
  active_supervisions_count?: number
  max_supervision_quota?: number
  confirmed_load?: number
  reserved_load?: number
  used_slots?: number
  active_load?: number
  available_slots?: number
  open_opportunities_count: number
}

export type OpportunityStatus = 'OPEN' | 'CLOSED'
export type OpportunityPosterRole = 'FACULTY' | 'STUDENT'

export type ApplicationType = 'THESIS' | 'PROJECT'
export type ApplicationStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'WITHDRAWN'

export interface OpportunityMyApplicationSummary {
  id: number
  application_type: ApplicationType
  application_type_display: string
  status: ApplicationStatus
  status_display: string
  created_at: string
}

export interface OpportunityFacultySummary {
  id: number
  full_name: string
  designation: string
  department: string
  email: string
  whatsapp_number?: string
  social_links?: SocialLinks
  profile_picture: string | null
  max_supervision_quota?: number
  confirmed_load?: number
  reserved_load?: number
  used_slots?: number
  active_load?: number
  available_slots?: number
}

export interface OpportunityStudentSummary {
  id: number
  user_id: number
  full_name: string
  student_id: string
  department: string
  batch_or_semester: string
  email: string
  whatsapp_number?: string
  social_links?: SocialLinks
  profile_picture: string | null
  max_supervision_quota?: number
  confirmed_load?: number
  reserved_load?: number
  used_slots?: number
  active_load?: number
  available_slots?: number
}

export interface OpportunityPosterSummary {
  profile_id: number
  user_id: number
  role: OpportunityPosterRole
  full_name: string
  subtitle: string
  department: string
  email: string
  whatsapp_number?: string
  social_links?: SocialLinks
  profile_picture: string | null
  max_supervision_quota?: number
  confirmed_load?: number
  reserved_load?: number
  used_slots?: number
  active_load?: number
  available_slots?: number
}

export interface ResearchOpportunity {
  id: number
  poster_role: OpportunityPosterRole
  poster_role_display: string
  poster: OpportunityPosterSummary | null
  faculty: OpportunityFacultySummary | null
  student: OpportunityStudentSummary | null
  title: string
  description: string
  research_area: string
  required_skills: string[]
  max_teams: number
  status: OpportunityStatus
  status_display: string
  my_application?: OpportunityMyApplicationSummary | null
  created_at: string
  updated_at: string
}

export interface OpportunityApplication {
  id: number
  opportunity_id: number
  opportunity_title: string
  opportunity_research_area: string
  opportunity_poster_role: OpportunityPosterRole
  applicant: OpportunityStudentSummary
  team_name: string | null
  application_type: ApplicationType
  application_type_display: string
  semester_number: number | null
  cover_message: string
  status: ApplicationStatus
  status_display: string
  reviewer_note: string
  reviewed_by_name: string | null
  reviewed_at: string | null
  created_at: string
  updated_at: string
}

export interface StudentApplicationsResponse {
  applications: OpportunityApplication[]
  semester_number: number | null
  eligible_for_thesis: boolean
}

export interface NotificationItem {
  id: number
  notification_type: string
  notification_type_display: string
  title: string
  message: string
  link: string
  is_read: boolean
  actor_name: string | null
  created_at: string
}

export interface NotificationsResponse {
  notifications: NotificationItem[]
  unread_count: number
}

export interface ResearchOpportunityCounts {
  all: number
  faculty: number
  student: number
}

export interface ResearchOpportunityListResponse {
  opportunities: ResearchOpportunity[]
  departments: string[]
  counts?: ResearchOpportunityCounts
}

export interface ResearchOpportunityPayload {
  title: string
  description: string
  research_area: string
  required_skills: string[]
  max_teams: number
  status?: OpportunityStatus
}

export interface ManagedFacultyMember extends FacultyDirectoryMember {
  is_active: boolean
  date_joined: string
  created_at: string
}

export interface FacultyManageListResponse {
  faculty: ManagedFacultyMember[]
  authorized_department: string | null
  departments: string[]
}

export interface FacultyCreatePayload {
  first_name: string
  last_name: string
  email: string
  department: string
  designation: string
  password: string
}

export interface FacultyManageUpdatePayload {
  first_name?: string
  last_name?: string
  department?: string
  designation?: string
  biography?: string
  research_interests?: string[]
  achievements?: FacultyAchievement[]
  education?: FacultyEducation[]
  verified_certificates?: FacultyCertificate[]
  whatsapp_number?: string
  social_links?: SocialLinks
}

export interface ManagedStudentMember {
  id: number
  user_id: number
  first_name: string
  last_name: string
  full_name: string
  email: string
  student_id: string
  department: string
  batch_or_semester: string
  research_interests?: string[]
  whatsapp_number?: string
  social_links?: SocialLinks
  profile_picture: string | null
  is_active: boolean
  date_joined: string
  created_at: string
  updated_at: string
}

export interface StudentManageListResponse {
  students: ManagedStudentMember[]
  departments: string[]
}

export interface StudentCreatePayload {
  first_name: string
  last_name: string
  email: string
  student_id: string
  department: string
  batch_or_semester: string
  password: string
}

export interface StudentManageUpdatePayload {
  first_name?: string
  last_name?: string
  student_id?: string
  department?: string
  batch_or_semester?: string
  research_interests?: string[]
  whatsapp_number?: string
  social_links?: SocialLinks
}

export interface ManagedAdminMember {
  id: number
  user_id: number
  first_name: string
  last_name: string
  full_name: string
  email: string
  is_active: boolean
  is_staff: boolean
  last_login: string | null
  date_joined: string
}

export interface AdminManageListResponse {
  admins: ManagedAdminMember[]
}

export interface AdminCreatePayload {
  first_name: string
  last_name: string
  email: string
  password: string
}

export interface AdminManageUpdatePayload {
  first_name?: string
  last_name?: string
}

export type AdminPasswordMode = 'set' | 'temporary' | 'reset_link'

export interface AdminPasswordActionPayload {
  mode: AdminPasswordMode
  new_password?: string
  confirm_password?: string
  send_email?: boolean
}

export interface AdminPasswordActionResponse {
  detail: string
  mode: AdminPasswordMode
  temporary_password?: string
  reset_url?: string | null
  email_sent?: boolean
  user_id: number
  email: string
  full_name: string
  role: UserRole
}

export const ROLE_DASHBOARD_PATHS: Record<UserRole, string> = {
  STUDENT: '/dashboard/student',
  FACULTY: '/dashboard/faculty',
  COORDINATOR: '/dashboard/coordinator',
  ADMIN: '/dashboard/admin',
  DEFENSE_PANEL: '/dashboard/defense-panel',
}

export const ROLE_LABELS: Record<UserRole, string> = {
  STUDENT: 'Student',
  FACULTY: 'Faculty',
  COORDINATOR: 'Coordinator',
  ADMIN: 'Administrator',
  DEFENSE_PANEL: 'Defense Panel',
}
