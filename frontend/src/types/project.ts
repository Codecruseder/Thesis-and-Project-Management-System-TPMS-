import type { MembershipRole, TeamStatus, TeamStudentSummary } from './team'

export type ProjectType = 'THESIS' | 'CAPSTONE'

export type ProjectStatus =
  | 'TOPIC_PROPOSED'
  | 'SUPERVISION_PENDING'
  | 'SUPERVISOR_ASSIGNED'
  | 'PROPOSAL_SUBMITTED'
  | 'PROPOSAL_REVISION'
  | 'IN_PROGRESS'
  | 'FINAL_SUBMITTED'
  | 'DEFENSE_SCHEDULED'
  | 'DEFENSE_EVALUATION'
  | 'COMPLETED'
  | 'ON_HOLD'
  | 'WITHDRAWN'

export type SupervisionRequestStatus =
  | 'PENDING_FACULTY'
  | 'FACULTY_ACCEPTED'
  | 'FACULTY_DECLINED'
  | 'COORDINATOR_CONFIRMED'
  | 'COORDINATOR_REJECTED'
  | 'WITHDRAWN'
  | 'EXPIRED'

export interface AcademicTerm {
  id: number
  name: string
  is_active: boolean
  start_date: string | null
  end_date: string | null
}

export interface ProjectOpportunityBrief {
  id: number
  title: string
  research_area: string
  poster_role: 'FACULTY' | 'STUDENT'
}

export interface SupervisionFacultySummary {
  id: number
  user_id: number
  full_name: string
  email: string
  department: string
  designation: string
  profile_picture: string | null
  max_supervision_quota: number
  confirmed_load: number
  reserved_load: number
  used_slots: number
  active_load: number
  available_slots: number
}

export interface ProjectTeamMember {
  id: number
  role: MembershipRole
  role_display: string
  student: TeamStudentSummary
}

export interface ProjectTeamSummary {
  id: number
  name: string
  department: string
  status: TeamStatus
  leader_id?: number | null
  members: ProjectTeamMember[]
}

export interface SupervisionRequest {
  id: number
  project_id: number
  project_title: string
  project_type: ProjectType
  project_type_display: string
  project_status: ProjectStatus
  project_status_display: string
  project_summary: string
  project_keywords: string[]
  department: string
  academic_term_name: string
  team: ProjectTeamSummary
  faculty: SupervisionFacultySummary
  opportunity: ProjectOpportunityBrief | null
  requested_by_name: string
  pitch_message: string
  status: SupervisionRequestStatus
  status_display: string
  faculty_note: string
  coordinator_note: string
  created_at: string
  responded_at: string | null
}

export interface SupervisionAssignment {
  id: number
  project_id: number
  faculty: SupervisionFacultySummary
  source_request_id: number | null
  confirmed_by_name: string
  is_active: boolean
  assigned_at: string
  ended_at: string | null
  end_reason: string
}

export interface ProjectDetail {
  id: number
  title: string
  problem_summary: string
  keywords: string[]
  project_type: ProjectType
  project_type_display: string
  status: ProjectStatus
  status_display: string
  department: string
  academic_term: AcademicTerm
  source_opportunity: ProjectOpportunityBrief | null
  team: ProjectTeamSummary
  supervision_state: 'CONFIRMED' | 'PENDING_COORDINATOR' | 'PENDING_FACULTY' | 'NONE'
  supervisor: SupervisionFacultySummary | null
  active_assignment: SupervisionAssignment | null
  supervision_requests: SupervisionRequest[]
  created_at: string
  updated_at: string
}

export interface MilestoneSummary {
  total_count: number
  approved_count: number
  pending_review_count: number
  latest_submission_at: string | null
}

export interface DefenseSessionBrief {
  id: number
  scheduled_at: string
  location_or_link: string
  status: DefenseStatus
  status_display: string
  panel_count: number
  submitted_evaluations_count: number
}

export interface FacultyRunningSummary {
  total_count: number
  confirmed_count: number
  pending_coordinator_count: number
  needs_review_count: number
  final_submitted_count: number
  defense_scheduled_count: number
  completed_count: number
}

export interface SupervisedProjectItem {
  id: string
  supervision_request_id?: number | null
  supervision_state: 'CONFIRMED' | 'PENDING_COORDINATOR'
  project: {
    id: number
    title: string
    problem_summary: string
    keywords: string[]
    project_type: ProjectType
    project_type_display: string
    status: ProjectStatus
    status_display: string
    department: string
    academic_term_name: string
    source_opportunity: ProjectOpportunityBrief | null
  }
  team: ProjectTeamSummary
  milestone_summary?: MilestoneSummary
  defense_session?: DefenseSessionBrief | null
  can_schedule_defense?: boolean
  confirmed_by_name: string | null
  assigned_at: string | null
  accepted_at: string | null
  faculty_note: string
}

export interface FacultyMySupervisionsResponse {
  active_term: AcademicTerm | null
  quota: SupervisionFacultySummary
  summary?: FacultyRunningSummary
  supervised_projects: SupervisedProjectItem[]
}

export interface IneligibleThesisMember {
  student_id: number
  full_name: string
  batch_or_semester: string
  semester_number: number | null
}

export interface MyProjectResponse {
  project: ProjectDetail | null
  active_term: AcademicTerm | null
  can_initialize: boolean
  thesis_eligibility: {
    eligible: boolean
    ineligible_members: IneligibleThesisMember[]
  }
}

export interface SupervisionRequestsListResponse {
  supervision_requests: SupervisionRequest[]
  quota?: SupervisionFacultySummary | null
}

export interface CoordinatorPendingAssignmentsResponse {
  authorized_department: string | null
  active_term: AcademicTerm | null
  pending_assignments: SupervisionRequest[]
}

export interface CreateProjectPayload {
  title: string
  problem_summary: string
  keywords: string[]
  project_type: ProjectType
  source_opportunity_id?: number | null
}

export interface UpdateProjectPayload {
  title?: string
  problem_summary?: string
  keywords?: string[]
  project_type?: ProjectType
}

export interface CreateSupervisionRequestPayload {
  project_id?: number
  faculty_id: number
  opportunity_id?: number | null
  pitch_message: string
}

export type MilestoneStageKind = 'PROPOSAL' | 'INTERIM' | 'FINAL'

export type ProjectMilestoneStatus =
  | 'NOT_STARTED'
  | 'SUBMITTED'
  | 'REVISION_REQUIRED'
  | 'APPROVED'

export type MilestoneFeedbackAction =
  | 'COMMENT'
  | 'REQUEST_REVISION'
  | 'APPROVE'
  | 'REPLY'

export interface MilestoneTemplate {
  id: number
  department: string
  academic_term_id: number
  academic_term_name: string
  title: string
  description: string
  order: number
  due_date: string | null
  stage_kind: MilestoneStageKind
  stage_kind_display: string
  weight_percentage: string
  is_active: boolean
  created_by_name: string | null
  created_at: string
  updated_at: string
}

export interface DocumentVersion {
  id: number
  project_id: number
  milestone_id: number
  version_number: number
  version_label: string
  original_filename: string
  file_size: number
  mime_type: string
  uploaded_by_id: number
  uploaded_by_name: string
  uploaded_by_role: string
  change_notes: string
  download_url: string
  created_at: string
}

export interface MilestoneFeedback {
  id: number
  milestone_id: number
  parent_id: number | null
  document_version_id: number | null
  document_version_number: number | null
  author_id: number
  author_name: string
  author_role: string
  action: MilestoneFeedbackAction
  action_display: string
  comment: string
  created_at: string
  replies?: MilestoneFeedback[]
}

export interface ProjectMilestone {
  id: number
  project_id: number
  template_id: number | null
  title: string
  description: string
  order: number
  stage_kind: MilestoneStageKind
  stage_kind_display: string
  due_date: string | null
  weight_percentage?: string
  status: ProjectMilestoneStatus
  status_display: string
  submitted_at: string | null
  approved_at: string | null
  created_at: string
  updated_at: string
  evaluations_count?: number
  versions: DocumentVersion[]
  feedback_entries: MilestoneFeedback[]
}

export interface MilestoneTemplateListResponse {
  authorized_department: string | null
  departments: string[]
  active_term: AcademicTerm | null
  academic_terms: AcademicTerm[]
  templates: MilestoneTemplate[]
}

export interface MilestoneTemplateWritePayload {
  department?: string
  academic_term_id?: number | null
  title: string
  description?: string
  order?: number
  due_date?: string | null
  stage_kind?: MilestoneStageKind
  weight_percentage?: number | string
  is_active?: boolean
}

export interface ProjectMilestonesResponse {
  project: ProjectDetail
  milestones: ProjectMilestone[]
}

export interface SubmissionActivityPoint {
  label: string
  range_label: string
  submissions: number
}

export interface SubmissionActivityResponse {
  range: '12w' | '6m'
  total_submits: number
  all_time_submits?: number
  current_streak_weeks: number
  current_streak?: number
  peak_week: number
  series: SubmissionActivityPoint[]
}

export interface FacultyPendingReviewItem {
  id: number
  title: string
  order: number
  stage_kind: MilestoneStageKind
  stage_kind_display: string
  status: ProjectMilestoneStatus
  status_display: string
  due_date: string | null
  submitted_at: string | null
  versions_count: number
  project: {
    id: number
    title: string
    project_type: ProjectType
    project_type_display: string
    status: ProjectStatus
    status_display: string
    department: string
    academic_term_name: string
  }
  team_name: string
  latest_version: DocumentVersion | null
}

export type RubricType = 'MILESTONE' | 'FINAL_DEFENSE'

export type ScoringScope = 'TEAM' | 'INDIVIDUAL'

export interface RubricCriterion {
  id: number
  title: string
  description: string
  weight_percentage: string
  max_score: string
  scoring_scope: ScoringScope
  scoring_scope_display: string
  order: number
}

export interface Rubric {
  id: number
  department: string
  academic_term_id: number
  academic_term_name: string
  name: string
  description: string
  rubric_type: RubricType
  rubric_type_display: string
  milestone_template_id: number | null
  milestone_template_title: string | null
  is_active: boolean
  created_by_name: string | null
  created_at: string
  updated_at: string
  criteria: RubricCriterion[]
}

export interface RubricListResponse {
  authorized_department: string | null
  departments: string[]
  active_term: AcademicTerm | null
  academic_terms: AcademicTerm[]
  milestone_templates: MilestoneTemplate[]
  rubrics: Rubric[]
}

export interface RubricCriterionInput {
  id?: number
  title: string
  description?: string
  weight_percentage: number | string
  max_score: number | string
  scoring_scope: ScoringScope
  order?: number
}

export interface RubricWritePayload {
  department?: string
  academic_term_id?: number | null
  name: string
  description?: string
  rubric_type: RubricType
  milestone_template_id?: number | null
  is_active?: boolean
  criteria: RubricCriterionInput[]
}

export interface EvaluationScoreInput {
  criterion_id: number
  student_id: number | null
  score: number | string
  comment?: string
}

export interface EvaluationScore {
  id: number
  criterion_id: number
  criterion_title: string
  scoring_scope: ScoringScope
  max_score: string
  weight_percentage: string
  student_id: number | null
  student_name: string | null
  score: string
  comment: string
}

export interface Evaluation {
  id: number
  project_id: number
  rubric_id: number
  rubric_name: string
  milestone_id: number | null
  defense_session_id: number | null
  evaluator_id: number
  evaluator_name: string
  evaluator_role: string
  overall_comments: string
  is_finalized: boolean
  submitted_at: string
  updated_at: string
  scores: EvaluationScore[]
  student_percentages: Record<string, string>
}

export interface CriterionBreakdownStudentScore {
  student_user_id: number
  full_name: string
  student_id: string
  average_score: string | null
  comments: { evaluator_name: string; comment: string }[]
}

export interface CriterionBreakdownRow {
  criterion_id: number
  title: string
  scoring_scope: ScoringScope
  weight_percentage: string
  max_score: string
  average_team_score: string | null
  comments: { evaluator_name: string; comment: string }[]
  student_scores: CriterionBreakdownStudentScore[]
}

export interface GradeMilestoneComponent {
  milestone_id: number
  order: number
  title: string
  stage_kind: MilestoneStageKind
  stage_kind_display: string
  status: ProjectMilestoneStatus
  status_display: string
  weight_percentage: string
  is_graded: boolean
  evaluations: {
    evaluation_id: number
    evaluator_id: number
    evaluator_name: string
    evaluator_role: string
    rubric_id: number
    rubric_name: string
    overall_comments: string
    submitted_at: string
    student_percentages: Record<string, string>
  }[]
  criteria_breakdown: CriterionBreakdownRow[]
}

export interface GradeDefenseComponent {
  defense_session_id: number
  status: DefenseStatus
  status_display: string
  scheduled_at: string
  location_or_link: string
  rubric_id: number
  rubric_name: string
  defense_weight_percentage: string
  panel_assigned_count: number
  panel_submitted_count: number
  is_graded: boolean
  evaluations: {
    evaluation_id: number
    evaluator_id: number
    evaluator_name: string
    evaluator_role: string
    overall_comments: string
    submitted_at: string
    student_percentages: Record<string, string>
  }[]
  criteria_breakdown: CriterionBreakdownRow[]
}

export interface StudentGradeSummary {
  student_user_id: number
  student_profile_id: number
  student_id: string
  full_name: string
  role: string
  role_display: string
  milestone_scores: {
    milestone_id: number
    title: string
    stage_kind: MilestoneStageKind
    weight_percentage: string
    percentage: string | null
  }[]
  milestone_weighted_average: string | null
  defense_average: string | null
  final_percentage: string | null
  letter_grade: string | null
  gpa_points: string | null
  graded_weight: string
  total_configured_weight: string
}

export interface ProjectGradesSummary {
  project_id: number
  project_title: string
  project_status: ProjectStatus
  project_status_display: string
  total_milestone_weight: string
  defense_weight: string
  total_configured_weight: string
  milestone_components: GradeMilestoneComponent[]
  defense_component: GradeDefenseComponent | null
  student_grades: StudentGradeSummary[]
}

export type DefenseStatus =
  | 'SCHEDULED'
  | 'IN_EVALUATION'
  | 'COMPLETED'
  | 'CANCELLED'

export type PanelRole = 'CHAIR' | 'MEMBER' | 'EXTERNAL'

export interface DefensePanelMember {
  id: number
  evaluator_id: number
  full_name: string
  email: string
  evaluator_role: string
  evaluator_role_display: string
  panel_role: PanelRole
  panel_role_display: string
  assigned_at: string
  has_submitted: boolean
}

export interface DefenseSession {
  id: number
  status: DefenseStatus
  status_display: string
  scheduled_at: string
  location_or_link: string
  notes: string
  defense_weight_percentage: string
  scheduled_by_name: string
  finalized_by_name: string | null
  finalized_at: string | null
  created_at: string
  updated_at: string
  project: ProjectDetail
  rubric: Rubric
  panel_members: DefensePanelMember[]
  evaluations_submitted_count: number
  panel_members_count: number
  my_panel_role: PanelRole | null
  my_evaluation: Evaluation | null
  is_supervisor?: boolean
  is_panel_member?: boolean
}

export interface EligibleEvaluator {
  id: number
  full_name: string
  email: string
  role: string
  role_display: string
  department: string | null
}

export interface DefenseEligibleProjectsResponse {
  authorized_department: string | null
  eligible_projects: ProjectDetail[]
  evaluators: EligibleEvaluator[]
  available_evaluators?: EligibleEvaluator[]
  rubrics: Rubric[]
  defense_rubrics?: Rubric[]
}

export interface DefenseDocumentVersion extends DocumentVersion {
  milestone_title: string
}

export interface DefenseDetailResponse {
  defense: DefenseSession
  evaluations: Evaluation[]
  document_versions: DefenseDocumentVersion[]
  grades: ProjectGradesSummary
  can_finalize: boolean
}

export interface DefenseSchedulePayload {
  project_id: number
  rubric_id?: number | null
  scheduled_at: string
  location_or_link: string
  notes?: string
  defense_weight_percentage?: number | string
  panel_members: { evaluator_id: number; panel_role: PanelRole }[]
}
