import mimetypes
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path

from django.db import transaction
from django.db.models import Max
from django.http import Http404
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.accounts.models import (
    CoordinatorProfile,
    FacultyProfile,
    NotificationType,
    StudentProfile,
    User,
    UserRole,
)
from apps.accounts.permissions import get_coordinator_department
from apps.teams.models import (
    DepartmentTeamPolicy,
    TeamMembership,
    normalize_department_display,
    normalize_department_key,
)
from apps.teams.services import get_student_profile_or_error

from .models import (
    AcademicTerm,
    DefensePanelMember,
    DefenseSession,
    DocumentVersion,
    MilestoneFeedback,
    MilestoneStageKind,
    MilestoneTemplate,
    Project,
    ProjectMilestone,
    SupervisionAssignment,
)
from .services import (
    _notify_users_on_commit,
    get_department_coordinators,
    require_coordinator_for_department,
    transition_project,
)

ALLOWED_SUBMISSION_EXTENSIONS: frozenset[str] = frozenset(
    {'.pdf', '.doc', '.docx', '.ppt', '.pptx', '.zip'}
)
MAX_SUBMISSION_FILE_BYTES = 20 * 1024 * 1024  # 20 MB

DEFAULT_MILESTONE_TEMPLATES: list[dict] = [
    {
        'order': 1,
        'title': 'Proposal & Methodology',
        'stage_kind': MilestoneStageKind.PROPOSAL,
        'weight_percentage': Decimal('20.00'),
        'description': (
            'Formal thesis/capstone proposal outlining problem statement, '
            'objectives, scope, and research or engineering methodology.'
        ),
    },
    {
        'order': 2,
        'title': 'Literature Review',
        'stage_kind': MilestoneStageKind.INTERIM,
        'weight_percentage': Decimal('15.00'),
        'description': (
            'Structured survey of related literature, comparative baselines, '
            'and architectural or theoretical gaps addressed.'
        ),
    },
    {
        'order': 3,
        'title': 'Implementation Progress',
        'stage_kind': MilestoneStageKind.INTERIM,
        'weight_percentage': Decimal('30.00'),
        'description': (
            'Working system prototype, interim test benchmarks, or experimental '
            'progress report submitted for advisor review.'
        ),
    },
    {
        'order': 4,
        'title': 'Final Report & Thesis Draft',
        'stage_kind': MilestoneStageKind.FINAL,
        'weight_percentage': Decimal('35.00'),
        'description': (
            'Complete final capstone report or thesis manuscript including full '
            'evaluation, deliverables archive, and references.'
        ),
    },
]


def collect_known_departments() -> list[str]:
    """Return sorted unique department display names known across TPMS records."""
    by_key: dict[str, str] = {}
    sources = [
        DepartmentTeamPolicy.objects.values_list('department', flat=True),
        CoordinatorProfile.objects.values_list('department', flat=True),
        FacultyProfile.objects.values_list('department', flat=True),
        StudentProfile.objects.values_list('department', flat=True),
        MilestoneTemplate.objects.values_list('department', flat=True),
        Project.objects.values_list('department', flat=True),
    ]
    for queryset in sources:
        for raw_dept in queryset:
            cleaned = normalize_department_display(raw_dept)
            if not cleaned:
                continue
            key = normalize_department_key(cleaned)
            by_key.setdefault(key, cleaned)
    return sorted(by_key.values(), key=lambda d: d.lower())


def ensure_default_templates_for_department(
    department: str,
    academic_term: AcademicTerm,
    *,
    created_by: User | None = None,
) -> list[MilestoneTemplate]:
    """
    Return existing MilestoneTemplates for (department, academic_term), or seed
    the standard 4-stage TPMS defaults if the department has no templates yet.
    """
    dept_display = normalize_department_display(department)
    if not dept_display:
        return []
    dept_key = normalize_department_key(dept_display)
    existing = list(
        MilestoneTemplate.objects.filter(
            normalized_department=dept_key,
            academic_term=academic_term,
        ).order_by('order', 'id')
    )
    if existing:
        return existing

    created: list[MilestoneTemplate] = []
    for item in DEFAULT_MILESTONE_TEMPLATES:
        tpl = MilestoneTemplate.objects.create(
            department=dept_display,
            academic_term=academic_term,
            title=item['title'],
            description=item['description'],
            order=item['order'],
            stage_kind=item['stage_kind'],
            weight_percentage=item['weight_percentage'],
            is_active=True,
            created_by=created_by,
        )
        created.append(tpl)
    return created


def project_allows_submissions(project: Project) -> bool:
    """Return True once the project has an assigned supervisor (or reached that phase)."""
    if project.status in (
        Project.Status.TOPIC_PROPOSED,
        Project.Status.SUPERVISION_PENDING,
        Project.Status.WITHDRAWN,
    ):
        return False
    return SupervisionAssignment.objects.filter(project=project, is_active=True).exists() or (
        project.status
        in (
            Project.Status.SUPERVISOR_ASSIGNED,
            Project.Status.PROPOSAL_SUBMITTED,
            Project.Status.PROPOSAL_REVISION,
            Project.Status.IN_PROGRESS,
            Project.Status.FINAL_SUBMITTED,
            Project.Status.DEFENSE_SCHEDULED,
            Project.Status.DEFENSE_EVALUATION,
            Project.Status.COMPLETED,
        )
    )


@transaction.atomic
def ensure_project_milestones(project: Project) -> list[ProjectMilestone]:
    """
    Auto-seed ProjectMilestone rows from active MilestoneTemplates for
    (project.department, project.academic_term) if the project has none yet.
    """
    locked_project = (
        Project.objects.select_for_update()
        .select_related('academic_term')
        .get(pk=project.pk)
    )
    existing = list(locked_project.milestones.order_by('order', 'id'))
    if existing:
        return existing

    if not project_allows_submissions(locked_project):
        return []

    ensure_default_templates_for_department(
        locked_project.department,
        locked_project.academic_term,
    )
    active_templates = list(
        MilestoneTemplate.objects.filter(
            normalized_department=locked_project.normalized_department,
            academic_term=locked_project.academic_term,
            is_active=True,
        ).order_by('order', 'id')
    )
    created: list[ProjectMilestone] = []
    for tpl in active_templates:
        created.append(
            ProjectMilestone.objects.create(
                project=locked_project,
                template=tpl,
                title=tpl.title,
                description=tpl.description,
                order=tpl.order,
                stage_kind=tpl.stage_kind,
                due_date=tpl.due_date,
                weight_percentage=tpl.weight_percentage,
                status=ProjectMilestone.Status.NOT_STARTED,
            )
        )
    return created


def user_can_access_project_submissions(user: User, project: Project) -> bool:
    """
    Strictly authorize viewing/downloading submissions:
    team members, active assigned supervisor, assigned defense panel members,
    scoped department coordinator, or Admin.
    """
    if not user or not user.is_authenticated or not user.is_active:
        return False

    if user.role == UserRole.ADMIN:
        return True

    if user.role == UserRole.COORDINATOR:
        coord_dept = get_coordinator_department(user)
        return bool(coord_dept and normalize_department_key(coord_dept) == project.normalized_department)

    if user.role == UserRole.STUDENT:
        student = StudentProfile.objects.filter(user=user).first()
        if student is None:
            return False
        return TeamMembership.objects.filter(
            team=project.team,
            student=student,
            is_active=True,
        ).exists()

    is_panel_member = (
        DefensePanelMember.objects.filter(
            defense_session__project=project,
            evaluator=user,
        )
        .exclude(defense_session__status=DefenseSession.Status.CANCELLED)
        .exists()
    )
    if is_panel_member:
        return True

    if user.role == UserRole.FACULTY:
        faculty = FacultyProfile.objects.filter(user=user).first()
        if faculty is None:
            return False
        return SupervisionAssignment.objects.filter(
            project=project,
            faculty=faculty,
            is_active=True,
        ).exists()

    return False


def _validate_uploaded_submission_file(uploaded_file) -> tuple[str, int, str]:
    if uploaded_file is None:
        raise ValidationError({'file': 'Please select a document file to upload.'})

    raw_name = getattr(uploaded_file, 'name', '') or ''
    original_filename = Path(raw_name).name.strip()[:255]
    if not original_filename:
        raise ValidationError({'file': 'Uploaded file must have a valid filename.'})

    ext = Path(original_filename).suffix.lower()
    if ext not in ALLOWED_SUBMISSION_EXTENSIONS:
        allowed_list = ', '.join(sorted(ALLOWED_SUBMISSION_EXTENSIONS))
        raise ValidationError(
            {'file': f'Unsupported file type "{ext or "none"}". Allowed formats: {allowed_list}.'}
        )

    file_size = int(getattr(uploaded_file, 'size', 0) or 0)
    if file_size <= 0:
        raise ValidationError({'file': 'Uploaded file cannot be empty.'})
    if file_size > MAX_SUBMISSION_FILE_BYTES:
        raise ValidationError({'file': 'File size must not exceed 20 MB.'})

    raw_mime = (getattr(uploaded_file, 'content_type', '') or '').strip()
    guessed_mime, _ = mimetypes.guess_type(original_filename)
    mime_type = (raw_mime or guessed_mime or 'application/octet-stream')[:120]
    return original_filename, file_size, mime_type


@transaction.atomic
def submit_milestone_document(
    *,
    project_id: int,
    milestone_id: int,
    acting_user: User,
    uploaded_file,
    change_notes: str = '',
) -> tuple[DocumentVersion, ProjectMilestone, Project]:
    """
    Create a brand-new immutable DocumentVersion row for a ProjectMilestone,
    update milestone status, sync Project lifecycle status, and notify reviewers.
    """
    student = get_student_profile_or_error(acting_user)

    project = (
        Project.objects.select_for_update()
        .select_related('team', 'academic_term')
        .filter(pk=project_id)
        .first()
    )
    if project is None:
        raise Http404('Project not found.')

    is_member = TeamMembership.objects.filter(
        team=project.team,
        student=student,
        is_active=True,
    ).exists()
    if not is_member:
        raise PermissionDenied('Only active members of this project team can submit deliverables.')

    assignment = (
        SupervisionAssignment.objects.select_related('faculty__user')
        .filter(project=project, is_active=True)
        .first()
    )
    if assignment is None or project.status in (
        Project.Status.TOPIC_PROPOSED,
        Project.Status.SUPERVISION_PENDING,
    ):
        raise ValidationError(
            {'detail': 'An officially assigned supervisor is required before submitting milestones.'}
        )

    if project.status in (
        Project.Status.COMPLETED,
        Project.Status.WITHDRAWN,
        Project.Status.ON_HOLD,
    ):
        raise ValidationError(
            {
                'detail': (
                    f'Cannot upload milestone submissions while the project is {project.get_status_display()}.'
                )
            }
        )

    milestone = (
        ProjectMilestone.objects.select_for_update()
        .filter(pk=milestone_id, project=project)
        .first()
    )
    if milestone is None:
        raise Http404('Project milestone not found.')

    original_filename, file_size, mime_type = _validate_uploaded_submission_file(uploaded_file)

    current_max = (
        DocumentVersion.objects.filter(milestone=milestone)
        .aggregate(max_v=Max('version_number'))
        .get('max_v')
        or 0
    )
    next_version = int(current_max) + 1
    cleaned_notes = (change_notes or '').strip()

    version = DocumentVersion.objects.create(
        project=project,
        milestone=milestone,
        version_number=next_version,
        file=uploaded_file,
        original_filename=original_filename,
        file_size=file_size,
        mime_type=mime_type,
        uploaded_by=acting_user,
        change_notes=cleaned_notes,
    )

    now = timezone.now()
    milestone.status = ProjectMilestone.Status.SUBMITTED
    milestone.submitted_at = now
    milestone.save(update_fields=['status', 'submitted_at', 'updated_at'])

    if (
        milestone.stage_kind == MilestoneStageKind.PROPOSAL
        and project.status
        in (Project.Status.SUPERVISOR_ASSIGNED, Project.Status.PROPOSAL_REVISION)
    ):
        transition_project(project, Project.Status.PROPOSAL_SUBMITTED)
    elif (
        milestone.stage_kind == MilestoneStageKind.FINAL
        and project.status == Project.Status.IN_PROGRESS
    ):
        transition_project(project, Project.Status.FINAL_SUBMITTED)

    recipients: list[User] = [assignment.faculty.user]
    if milestone.stage_kind in (MilestoneStageKind.PROPOSAL, MilestoneStageKind.FINAL):
        recipients.extend(get_department_coordinators(project.normalized_department))

    _notify_users_on_commit(
        recipients=recipients,
        actor=acting_user,
        notification_type=NotificationType.MILESTONE_SUBMITTED,
        title=f'{milestone.title} v{version.version_number} Submitted',
        message=(
            f'{acting_user.full_name} ({project.team.name}) uploaded '
            f'v{version.version_number} ({original_filename}) for "{milestone.title}" '
            f'in "{project.title}".'
        ),
        link=f'/projects/{project.pk}/submissions',
    )
    return version, milestone, project


@transaction.atomic
def review_milestone(
    *,
    project_id: int,
    milestone_id: int,
    acting_user: User,
    action: str,
    comment: str = '',
    document_version_id: int | None = None,
) -> tuple[MilestoneFeedback, ProjectMilestone, Project]:
    """
    Allow assigned supervisor, department coordinator, or Admin to post feedback,
    request revisions, or approve a milestone and sync Project lifecycle state.
    """
    if not acting_user or not acting_user.is_authenticated or not acting_user.is_active:
        raise PermissionDenied('Authentication required.')

    project = (
        Project.objects.select_for_update()
        .select_related('team', 'academic_term')
        .filter(pk=project_id)
        .first()
    )
    if project is None:
        raise Http404('Project not found.')

    allowed_reviewer = False
    if acting_user.role == UserRole.ADMIN:
        allowed_reviewer = True
    elif acting_user.role == UserRole.COORDINATOR:
        require_coordinator_for_department(acting_user, project=project)
        allowed_reviewer = True
    elif acting_user.role == UserRole.FACULTY:
        faculty = FacultyProfile.objects.filter(user=acting_user).first()
        if faculty is not None:
            allowed_reviewer = SupervisionAssignment.objects.filter(
                project=project,
                faculty=faculty,
                is_active=True,
            ).exists()

    if not allowed_reviewer:
        raise PermissionDenied(
            'Only the assigned supervisor, department coordinator, or administrator can review milestones.'
        )

    cleaned_action = (action or '').strip().upper()
    if cleaned_action not in (
        MilestoneFeedback.Action.COMMENT,
        MilestoneFeedback.Action.REQUEST_REVISION,
        MilestoneFeedback.Action.APPROVE,
    ):
        raise ValidationError(
            {'action': 'Action must be COMMENT, REQUEST_REVISION, or APPROVE.'}
        )

    cleaned_comment = (comment or '').strip()
    if (
        cleaned_action
        in (MilestoneFeedback.Action.COMMENT, MilestoneFeedback.Action.REQUEST_REVISION)
        and not cleaned_comment
    ):
        raise ValidationError(
            {'comment': 'A review comment is required for comments and revision requests.'}
        )

    milestone = (
        ProjectMilestone.objects.select_for_update()
        .filter(pk=milestone_id, project=project)
        .first()
    )
    if milestone is None:
        raise Http404('Project milestone not found.')

    latest_version = milestone.versions.order_by('-version_number', '-id').first()
    if (
        cleaned_action
        in (MilestoneFeedback.Action.REQUEST_REVISION, MilestoneFeedback.Action.APPROVE)
        and latest_version is None
    ):
        raise ValidationError(
            {
                'detail': (
                    'Cannot request revisions or approve a milestone before any document version has been uploaded.'
                )
            }
        )

    target_version = latest_version
    if document_version_id is not None:
        target_version = milestone.versions.filter(pk=document_version_id).first()
        if target_version is None:
            raise ValidationError(
                {'document_version_id': 'Selected document version does not belong to this milestone.'}
            )

    feedback = MilestoneFeedback.objects.create(
        milestone=milestone,
        document_version=target_version,
        author=acting_user,
        action=cleaned_action,
        comment=cleaned_comment,
    )

    now = timezone.now()
    if cleaned_action == MilestoneFeedback.Action.REQUEST_REVISION:
        milestone.status = ProjectMilestone.Status.REVISION_REQUIRED
        milestone.approved_at = None
        milestone.save(update_fields=['status', 'approved_at', 'updated_at'])

        if (
            milestone.stage_kind == MilestoneStageKind.PROPOSAL
            and project.status == Project.Status.PROPOSAL_SUBMITTED
        ):
            transition_project(project, Project.Status.PROPOSAL_REVISION)
        elif (
            milestone.stage_kind == MilestoneStageKind.FINAL
            and project.status == Project.Status.FINAL_SUBMITTED
        ):
            transition_project(project, Project.Status.IN_PROGRESS)

        notif_type = NotificationType.MILESTONE_REVISION_REQUIRED
        notif_title = f'Revision Required: {milestone.title}'
        notif_message = (
            f'{acting_user.full_name} requested revisions on "{milestone.title}" '
            f'for "{project.title}": {cleaned_comment}'
        )
    elif cleaned_action == MilestoneFeedback.Action.APPROVE:
        milestone.status = ProjectMilestone.Status.APPROVED
        milestone.approved_at = now
        milestone.save(update_fields=['status', 'approved_at', 'updated_at'])

        if (
            milestone.stage_kind == MilestoneStageKind.PROPOSAL
            and project.status == Project.Status.PROPOSAL_SUBMITTED
        ):
            transition_project(project, Project.Status.IN_PROGRESS)

        notif_type = NotificationType.MILESTONE_APPROVED
        notif_title = f'Milestone Approved: {milestone.title}'
        note_suffix = f' Note: {cleaned_comment}' if cleaned_comment else ''
        notif_message = (
            f'{acting_user.full_name} approved "{milestone.title}" for "{project.title}".'
            f'{note_suffix}'
        )
    else:
        notif_type = NotificationType.MILESTONE_COMMENT
        notif_title = f'Review Comment: {milestone.title}'
        notif_message = (
            f'{acting_user.full_name} commented on "{milestone.title}" '
            f'for "{project.title}": {cleaned_comment}'
        )

    team_users = [
        m.student.user
        for m in TeamMembership.objects.select_related('student__user').filter(
            team=project.team,
            is_active=True,
        )
    ]
    _notify_users_on_commit(
        recipients=team_users,
        actor=acting_user,
        notification_type=notif_type,
        title=notif_title,
        message=notif_message,
        link='/submissions',
    )
    return feedback, milestone, project


def _add_months(year: int, month: int, delta: int) -> tuple[int, int]:
    idx = (year * 12 + (month - 1)) + delta
    return idx // 12, (idx % 12) + 1


def get_student_submission_activity(
    student: StudentProfile,
    *,
    range_key: str = '12w',
) -> dict:
    """
    Compute live submission cadence series, total_submits, current_streak_weeks,
    and peak_week strictly from real DocumentVersion rows on the student's project(s).
    """
    normalized_range = '6m' if (range_key or '').strip().lower() == '6m' else '12w'
    now_local = timezone.localtime(timezone.now())
    today = now_local.date()

    # All DocumentVersions across projects where the student is an active team member.
    timestamps = list(
        DocumentVersion.objects.filter(
            project__team__memberships__student=student,
            project__team__memberships__is_active=True,
        )
        .distinct()
        .values_list('created_at', flat=True)
    )
    local_dates = [timezone.localtime(ts).date() for ts in timestamps]

    # Always compute 12-week buckets so weekly streak & peak metrics stay consistent.
    current_week_start = today - timedelta(days=today.weekday())
    week_starts = [current_week_start - timedelta(weeks=11 - i) for i in range(12)]
    week_counts = [0] * 12
    for d in local_dates:
        for i, ws in enumerate(week_starts):
            if ws <= d <= ws + timedelta(days=6):
                week_counts[i] += 1
                break

    weekly_streak = 0
    for count in reversed(week_counts):
        if count > 0:
            weekly_streak += 1
        else:
            break

    peak_week = max(week_counts) if week_counts else 0

    if normalized_range == '12w':
        series = []
        for i, ws in enumerate(week_starts):
            we = ws + timedelta(days=6)
            if ws.month == we.month:
                range_label = f'{ws.strftime("%b")} {ws.day}–{we.day}'
            else:
                range_label = f'{ws.strftime("%b")} {ws.day}–{we.strftime("%b")} {we.day}'
            series.append(
                {
                    'label': f'W{i + 1}',
                    'range_label': range_label,
                    'submissions': week_counts[i],
                }
            )
        return {
            'range': '12w',
            'total_submits': sum(week_counts),
            'all_time_submits': len(local_dates),
            'current_streak_weeks': weekly_streak,
            'peak_week': peak_week,
            'series': series,
        }

    # 6M range: last 6 calendar months ending on today's month
    months = [_add_months(today.year, today.month, -5 + i) for i in range(6)]
    month_counts = [0] * 6
    for d in local_dates:
        ym = (d.year, d.month)
        if ym in months:
            month_counts[months.index(ym)] += 1

    monthly_streak = 0
    for count in reversed(month_counts):
        if count > 0:
            monthly_streak += 1
        else:
            break

    series = []
    for i, (y, m) in enumerate(months):
        anchor = date(y, m, 1)
        series.append(
            {
                'label': anchor.strftime('%b'),
                'range_label': anchor.strftime('%B %Y'),
                'submissions': month_counts[i],
            }
        )

    return {
        'range': '6m',
        'total_submits': sum(month_counts),
        'all_time_submits': len(local_dates),
        'current_streak_weeks': weekly_streak,
        'current_streak': monthly_streak,
        'peak_week': max(month_counts) if month_counts else 0,
        'series': series,
    }


def get_faculty_pending_reviews(faculty_user: User) -> list[ProjectMilestone]:
    """Return SUBMITTED milestones across projects actively supervised by faculty_user."""
    faculty = FacultyProfile.objects.filter(user=faculty_user).first()
    if faculty is None:
        return []
    active_project_ids = SupervisionAssignment.objects.filter(
        faculty=faculty,
        is_active=True,
    ).exclude(
        project__status__in=[
            Project.Status.COMPLETED,
            Project.Status.WITHDRAWN,
        ]
    ).values_list('project_id', flat=True)

    return list(
        ProjectMilestone.objects.select_related('project__team', 'project__academic_term')
        .prefetch_related('versions__uploaded_by', 'feedback_entries__author')
        .filter(
            project_id__in=active_project_ids,
            status=ProjectMilestone.Status.SUBMITTED,
        )
        .order_by('submitted_at', 'order', 'id')
    )
