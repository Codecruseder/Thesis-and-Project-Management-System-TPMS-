export type UserRole =
  | 'STUDENT'
  | 'FACULTY'
  | 'COORDINATOR'
  | 'ADMIN'
  | 'DEFENSE_PANEL'

export interface StudentProfile {
  student_id: string
  department: string
  batch_or_semester: string
  created_at: string
  updated_at: string
}

export interface FacultyProfile {
  department: string
  designation: string
  biography: string
  research_interests: string[]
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

export interface StudentRegisterPayload {
  email: string
  password: string
  confirm_password: string
  first_name: string
  last_name: string
  student_id: string
  department: string
  batch_or_semester: string
}

export interface LoginPayload {
  email: string
  password: string
}

export interface ProfileUpdatePayload {
  first_name?: string
  last_name?: string
  department?: string
  batch_or_semester?: string
}

export interface FacultyProfileUpdatePayload {
  department?: string
  designation?: string
  biography?: string
  research_interests?: string[]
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
  updated_at: string
  open_opportunities?: FacultyOpenOpportunitySummary[]
}

export type OpportunityStatus = 'OPEN' | 'CLOSED'

export interface OpportunityFacultySummary {
  id: number
  full_name: string
  designation: string
  department: string
  email: string
}

export interface ResearchOpportunity {
  id: number
  faculty: OpportunityFacultySummary
  title: string
  description: string
  research_area: string
  required_skills: string[]
  max_teams: number
  status: OpportunityStatus
  status_display: string
  created_at: string
  updated_at: string
}

export interface ResearchOpportunityListResponse {
  opportunities: ResearchOpportunity[]
  departments: string[]
}

export interface ResearchOpportunityPayload {
  title: string
  description: string
  research_area: string
  required_skills: string[]
  max_teams: number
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
