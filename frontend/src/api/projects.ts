import { notifyNotificationsChanged } from './auth'
import { API_BASE_URL, ApiError, apiRequest } from './client'
import type {
  CoordinatorPendingAssignmentsResponse,
  CreateProjectPayload,
  CreateSupervisionRequestPayload,
  DefenseDetailResponse,
  DefenseSchedulePayload,
  DefenseSession,
  DefenseEligibleProjectsResponse,
  DocumentVersion,
  Evaluation,
  EvaluationScoreInput,
  FacultyMySupervisionsResponse,
  FacultyPendingReviewItem,
  MilestoneFeedback,
  MilestoneFeedbackAction,
  MilestoneTemplate,
  MilestoneTemplateListResponse,
  MilestoneTemplateWritePayload,
  MyProjectResponse,
  ProjectDetail,
  ProjectGradesSummary,
  ProjectMilestone,
  ProjectMilestonesResponse,
  Rubric,
  RubricListResponse,
  RubricType,
  RubricWritePayload,
  SubmissionActivityResponse,
  SupervisionAssignment,
  SupervisionFacultySummary,
  SupervisionRequest,
  SupervisionRequestsListResponse,
  UpdateProjectPayload,
} from '../types/project'

export async function fetchMyProject(
  signal?: AbortSignal,
): Promise<MyProjectResponse> {
  return apiRequest<MyProjectResponse>('/api/projects/my/', {
    method: 'GET',
    signal,
  })
}

export async function createProject(
  payload: CreateProjectPayload,
): Promise<{ project: ProjectDetail }> {
  const data = await apiRequest<{ project: ProjectDetail }>('/api/projects/', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  notifyNotificationsChanged()
  return data
}

export async function fetchProjectDetail(
  id: number,
  signal?: AbortSignal,
): Promise<ProjectDetail> {
  const data = await apiRequest<{ project: ProjectDetail }>(
    `/api/projects/${id}/`,
    {
      method: 'GET',
      signal,
    },
  )
  return data.project
}

export async function updateProject(
  id: number,
  payload: UpdateProjectPayload,
): Promise<{ project: ProjectDetail }> {
  const data = await apiRequest<{ project: ProjectDetail }>(
    `/api/projects/${id}/`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  )
  notifyNotificationsChanged()
  return data
}

export async function withdrawProject(
  id: number,
): Promise<{ project: ProjectDetail; message: string }> {
  const data = await apiRequest<{ project: ProjectDetail; message: string }>(
    `/api/projects/${id}/withdraw/`,
    {
      method: 'POST',
    },
  )
  notifyNotificationsChanged()
  return data
}

export async function fetchSupervisionRequests(
  signal?: AbortSignal,
): Promise<SupervisionRequestsListResponse> {
  return apiRequest<SupervisionRequestsListResponse>(
    '/api/supervision-requests/',
    {
      method: 'GET',
      signal,
    },
  )
}

export async function createSupervisionRequest(
  payload: CreateSupervisionRequestPayload,
): Promise<{ supervision_request: SupervisionRequest; project: ProjectDetail }> {
  const data = await apiRequest<{
    supervision_request: SupervisionRequest
    project: ProjectDetail
  }>('/api/supervision-requests/', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  notifyNotificationsChanged()
  return data
}

export async function withdrawSupervisionRequest(
  requestId: number,
): Promise<{ supervision_request: SupervisionRequest; project: ProjectDetail }> {
  const data = await apiRequest<{
    supervision_request: SupervisionRequest
    project: ProjectDetail
  }>(`/api/supervision-requests/${requestId}/withdraw/`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
  notifyNotificationsChanged()
  return data
}

export async function respondToSupervisionRequest(
  requestId: number,
  action: 'accept' | 'confirm' | 'decline',
  note: string,
  selfConfirm = false,
): Promise<{
  supervision_request: SupervisionRequest
  project?: ProjectDetail
  quota: SupervisionFacultySummary | null
}> {
  const data = await apiRequest<{
    supervision_request: SupervisionRequest
    project?: ProjectDetail
    quota: SupervisionFacultySummary | null
  }>(`/api/supervision-requests/${requestId}/respond/`, {
    method: 'POST',
    body: JSON.stringify({ action, note, self_confirm: selfConfirm }),
  })
  notifyNotificationsChanged()
  return data
}

export async function facultyConfirmSupervisionAssignment(
  requestId: number,
  note = '',
): Promise<{
  assignment: SupervisionAssignment
  supervision_request: SupervisionRequest
  project: ProjectDetail
  quota: SupervisionFacultySummary | null
}> {
  const data = await apiRequest<{
    assignment: SupervisionAssignment
    supervision_request: SupervisionRequest
    project: ProjectDetail
    quota: SupervisionFacultySummary | null
  }>(`/api/faculty/supervision-requests/${requestId}/confirm/`, {
    method: 'POST',
    body: JSON.stringify({ note }),
  })
  notifyNotificationsChanged()
  return data
}

export async function fetchCoordinatorPendingAssignments(
  signal?: AbortSignal,
): Promise<CoordinatorPendingAssignmentsResponse> {
  return apiRequest<CoordinatorPendingAssignmentsResponse>(
    '/api/coordinator/pending-assignments/',
    {
      method: 'GET',
      signal,
    },
  )
}

export async function confirmSupervisionAssignment(
  requestId: number,
  note: string,
): Promise<{
  assignment: SupervisionAssignment
  supervision_request: SupervisionRequest
  project: ProjectDetail
}> {
  const data = await apiRequest<{
    assignment: SupervisionAssignment
    supervision_request: SupervisionRequest
    project: ProjectDetail
  }>(`/api/coordinator/supervision-requests/${requestId}/confirm/`, {
    method: 'POST',
    body: JSON.stringify({ note }),
  })
  notifyNotificationsChanged()
  return data
}

export async function rejectSupervisionAssignment(
  requestId: number,
  note: string,
): Promise<{
  supervision_request: SupervisionRequest
  project: ProjectDetail
}> {
  const data = await apiRequest<{
    supervision_request: SupervisionRequest
    project: ProjectDetail
  }>(`/api/coordinator/supervision-requests/${requestId}/reject/`, {
    method: 'POST',
    body: JSON.stringify({ note }),
  })
  notifyNotificationsChanged()
  return data
}

export async function fetchFacultyMySupervisions(
  signal?: AbortSignal,
): Promise<FacultyMySupervisionsResponse> {
  return apiRequest<FacultyMySupervisionsResponse>(
    '/api/faculty/my-supervisions/',
    {
      method: 'GET',
      signal,
    },
  )
}

export async function fetchFacultyRunningProjects(
  filters: { status?: string; q?: string } = {},
  signal?: AbortSignal,
): Promise<FacultyMySupervisionsResponse> {
  const params = new URLSearchParams()
  if (filters.status && filters.status !== 'ALL') {
    params.set('status', filters.status)
  }
  if (filters.q?.trim()) {
    params.set('q', filters.q.trim())
  }
  const qs = params.toString()
  return apiRequest<FacultyMySupervisionsResponse>(
    `/api/faculty/running-projects/${qs ? `?${qs}` : ''}`,
    {
      method: 'GET',
      signal,
    },
  )
}

export async function fetchMilestoneTemplates(
  filters: {
    department?: string
    term_id?: number | null
    include_inactive?: boolean
  } = {},
  signal?: AbortSignal,
): Promise<MilestoneTemplateListResponse> {
  const params = new URLSearchParams()
  if (filters.department?.trim()) {
    params.set('department', filters.department.trim())
  }
  if (filters.term_id) {
    params.set('term_id', String(filters.term_id))
  }
  if (filters.include_inactive === false) {
    params.set('include_inactive', 'false')
  }
  const query = params.toString()
  const path = query
    ? `/api/milestone-templates/?${query}`
    : '/api/milestone-templates/'
  return apiRequest<MilestoneTemplateListResponse>(path, {
    method: 'GET',
    signal,
  })
}

export async function createMilestoneTemplate(
  payload: MilestoneTemplateWritePayload,
): Promise<{ template: MilestoneTemplate }> {
  return apiRequest<{ template: MilestoneTemplate }>('/api/milestone-templates/', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function updateMilestoneTemplate(
  templateId: number,
  payload: Partial<MilestoneTemplateWritePayload>,
): Promise<{ template: MilestoneTemplate }> {
  return apiRequest<{ template: MilestoneTemplate }>(
    `/api/milestone-templates/${templateId}/`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  )
}

export async function deleteMilestoneTemplate(
  templateId: number,
): Promise<{ detail: string }> {
  return apiRequest<{ detail: string }>(
    `/api/milestone-templates/${templateId}/`,
    {
      method: 'DELETE',
    },
  )
}

export async function fetchProjectMilestones(
  projectId: number,
  signal?: AbortSignal,
): Promise<ProjectMilestonesResponse> {
  return apiRequest<ProjectMilestonesResponse>(
    `/api/projects/${projectId}/milestones/`,
    {
      method: 'GET',
      signal,
    },
  )
}

export async function submitMilestoneDocument(
  projectId: number,
  milestoneId: number,
  file: File,
  changeNotes = '',
): Promise<{
  version: DocumentVersion
  milestone: ProjectMilestone
  project: ProjectDetail
}> {
  const formData = new FormData()
  formData.append('file', file)
  if (changeNotes.trim()) {
    formData.append('change_notes', changeNotes.trim())
  }
  const data = await apiRequest<{
    version: DocumentVersion
    milestone: ProjectMilestone
    project: ProjectDetail
  }>(`/api/projects/${projectId}/milestones/${milestoneId}/submit/`, {
    method: 'POST',
    body: formData,
  })
  notifyNotificationsChanged()
  return data
}

export async function reviewMilestone(
  projectId: number,
  milestoneId: number,
  payload: {
    action: MilestoneFeedbackAction
    comment?: string
    document_version_id?: number | null
  },
): Promise<{
  feedback: MilestoneFeedback
  milestone: ProjectMilestone
  project: ProjectDetail
}> {
  const data = await apiRequest<{
    feedback: MilestoneFeedback
    milestone: ProjectMilestone
    project: ProjectDetail
  }>(`/api/projects/${projectId}/milestones/${milestoneId}/review/`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  notifyNotificationsChanged()
  return data
}

export async function downloadDocumentVersion(
  versionId: number,
  fallbackFilename: string,
): Promise<void> {
  const response = await fetch(
    `${API_BASE_URL}/api/document-versions/${versionId}/download/`,
    {
      method: 'GET',
      credentials: 'include',
    },
  )
  if (!response.ok) {
    let message = `Unable to download file (${response.status}).`
    try {
      const payload = (await response.json()) as { detail?: string }
      if (payload?.detail) message = payload.detail
    } catch {
      // ignore non-JSON error body
    }
    throw new ApiError(message, response.status)
  }

  const blob = await response.blob()
  const objectUrl = window.URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = objectUrl
  anchor.download = fallbackFilename || `document-v${versionId}`
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.URL.revokeObjectURL(objectUrl)
}

export async function fetchMySubmissionActivity(
  range: '12w' | '6m' = '12w',
  signal?: AbortSignal,
): Promise<SubmissionActivityResponse> {
  return apiRequest<SubmissionActivityResponse>(
    `/api/projects/my/activity/?range=${range}`,
    {
      method: 'GET',
      signal,
    },
  )
}

export async function fetchFacultyPendingReviews(
  signal?: AbortSignal,
): Promise<{ pending_reviews: FacultyPendingReviewItem[] }> {
  return apiRequest<{ pending_reviews: FacultyPendingReviewItem[] }>(
    '/api/faculty/pending-reviews/',
    {
      method: 'GET',
      signal,
    },
  )
}

export async function replyToMilestoneFeedback(
  projectId: number,
  milestoneId: number,
  comment: string,
  parentId?: number | null,
): Promise<{
  reply: MilestoneFeedback
  milestone: ProjectMilestone
}> {
  const data = await apiRequest<{
    reply: MilestoneFeedback
    milestone: ProjectMilestone
  }>(
    `/api/projects/${projectId}/milestones/${milestoneId}/feedback/reply/`,
    {
      method: 'POST',
      body: JSON.stringify({
        comment,
        parent_id: parentId ?? null,
      }),
    },
  )
  notifyNotificationsChanged()
  return data
}

export async function fetchRubrics(
  filters: {
    department?: string
    term_id?: number | null
    rubric_type?: RubricType
    project_id?: number
    include_inactive?: boolean
  } = {},
  signal?: AbortSignal,
): Promise<RubricListResponse> {
  const params = new URLSearchParams()
  if (filters.department?.trim()) params.set('department', filters.department.trim())
  if (filters.term_id) params.set('term_id', String(filters.term_id))
  if (filters.rubric_type) params.set('rubric_type', filters.rubric_type)
  if (filters.project_id) params.set('project_id', String(filters.project_id))
  if (filters.include_inactive === false) params.set('include_inactive', 'false')
  const query = params.toString()
  const path = query ? `/api/rubrics/?${query}` : '/api/rubrics/'
  return apiRequest<RubricListResponse>(path, { method: 'GET', signal })
}

export async function createRubric(
  payload: RubricWritePayload,
): Promise<{ rubric: Rubric }> {
  return apiRequest<{ rubric: Rubric }>('/api/rubrics/', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function updateRubric(
  rubricId: number,
  payload: Partial<RubricWritePayload>,
): Promise<{ rubric: Rubric }> {
  return apiRequest<{ rubric: Rubric }>(`/api/rubrics/${rubricId}/`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export async function deleteRubric(rubricId: number): Promise<{ detail: string }> {
  return apiRequest<{ detail: string }>(`/api/rubrics/${rubricId}/`, {
    method: 'DELETE',
  })
}

export async function evaluateMilestone(
  projectId: number,
  milestoneId: number,
  payload: {
    rubric_id: number
    overall_comments?: string
    scores: EvaluationScoreInput[]
  },
): Promise<{
  evaluation: Evaluation
  milestone: ProjectMilestone
  grades: ProjectGradesSummary
}> {
  const data = await apiRequest<{
    evaluation: Evaluation
    milestone: ProjectMilestone
    grades: ProjectGradesSummary
  }>(`/api/projects/${projectId}/milestones/${milestoneId}/evaluate/`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  notifyNotificationsChanged()
  return data
}

export async function fetchProjectGrades(
  projectId: number,
  signal?: AbortSignal,
): Promise<ProjectGradesSummary> {
  const res = await apiRequest<{ grades: ProjectGradesSummary }>(
    `/api/projects/${projectId}/grades/`,
    { method: 'GET', signal },
  )
  return res.grades
}

export async function fetchDefenseEligibleProjects(
  signal?: AbortSignal,
): Promise<DefenseEligibleProjectsResponse> {
  return apiRequest<DefenseEligibleProjectsResponse>(
    '/api/defenses/eligible-projects/',
    { method: 'GET', signal },
  )
}

export async function fetchDefenseSchedulerOptions(
  signal?: AbortSignal,
): Promise<DefenseEligibleProjectsResponse> {
  return apiRequest<DefenseEligibleProjectsResponse>(
    '/api/defenses/scheduler-options/',
    { method: 'GET', signal },
  )
}

export async function fetchDefenses(
  signal?: AbortSignal,
): Promise<{ defenses: DefenseSession[] }> {
  return apiRequest<{ defenses: DefenseSession[] }>('/api/defenses/', {
    method: 'GET',
    signal,
  })
}

export async function fetchDefenseDetail(
  defenseId: number,
  signal?: AbortSignal,
): Promise<DefenseDetailResponse> {
  return apiRequest<DefenseDetailResponse>(`/api/defenses/${defenseId}/`, {
    method: 'GET',
    signal,
  })
}

export async function createDefenseSession(
  payload: DefenseSchedulePayload,
): Promise<{ defense: DefenseSession }> {
  const data = await apiRequest<{ defense: DefenseSession }>('/api/defenses/', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  notifyNotificationsChanged()
  return data
}

export async function updateDefenseSession(
  defenseId: number,
  payload: Partial<DefenseSchedulePayload>,
): Promise<{ defense: DefenseSession }> {
  const data = await apiRequest<{ defense: DefenseSession }>(
    `/api/defenses/${defenseId}/`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  )
  notifyNotificationsChanged()
  return data
}

export async function evaluateDefenseSession(
  defenseId: number,
  payload: {
    overall_comments?: string
    scores: EvaluationScoreInput[]
  },
): Promise<{
  evaluation: Evaluation
  defense: DefenseSession
  grades: ProjectGradesSummary
}> {
  const data = await apiRequest<{
    evaluation: Evaluation
    defense: DefenseSession
    grades: ProjectGradesSummary
  }>(`/api/defenses/${defenseId}/evaluate/`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  notifyNotificationsChanged()
  return data
}

export async function finalizeDefenseSession(
  defenseId: number,
): Promise<{
  defense: DefenseSession
  project: ProjectDetail
  grades: ProjectGradesSummary
}> {
  const data = await apiRequest<{
    defense: DefenseSession
    project: ProjectDetail
    grades: ProjectGradesSummary
  }>(`/api/defenses/${defenseId}/finalize/`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
  notifyNotificationsChanged()
  return data
}
