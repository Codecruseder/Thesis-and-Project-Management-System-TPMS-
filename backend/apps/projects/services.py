from django.db import IntegrityError, transaction
from django.db.models import Count, IntegerField, OuterRef, Subquery, Value
from django.db.models.functions import Coalesce
from django.http import Http404
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.accounts.models import (
    FacultyProfile,
    NotificationType,
    StudentProfile,
    User,
    UserRole,
)
from apps.accounts.notifications import create_notification
from apps.accounts.permissions import get_coordinator_department
from apps.research.models import (
    ApplicationStatus,
    ApplicationType,
    MIN_THESIS_SEMESTER,
    OpportunityApplication,
    OpportunityStatus,
    PosterRole,
    ResearchOpportunity,
    extract_semester_number,
)
from apps.teams.models import (
    Team,
    TeamMembership,
    TeamStatus,
    normalize_department_key,
)

from .models import (
    AcademicTerm,
    Project,
    SupervisionAssignment,
    SupervisionRequest,
)

ALLOWED_TRANSITIONS: dict[str, set[str]] = {
    Project.Status.TOPIC_PROPOSED: {
        Project.Status.SUPERVISION_PENDING,
        Project.Status.WITHDRAWN,
    },
    Project.Status.SUPERVISION_PENDING: {
        Project.Status.SUPERVISOR_ASSIGNED,
        Project.Status.TOPIC_PROPOSED,
        Project.Status.WITHDRAWN,
    },
    Project.Status.SUPERVISOR_ASSIGNED: {
        Project.Status.PROPOSAL_SUBMITTED,
        Project.Status.ON_HOLD,
    },
    Project.Status.PROPOSAL_SUBMITTED: {
        Project.Status.IN_PROGRESS,
        Project.Status.PROPOSAL_REVISION,
    },
    Project.Status.PROPOSAL_REVISION: {
        Project.Status.PROPOSAL_SUBMITTED,
        Project.Status.WITHDRAWN,
    },
    Project.Status.IN_PROGRESS: {
        Project.Status.FINAL_SUBMITTED,
        Project.Status.ON_HOLD,
    },
    Project.Status.FINAL_SUBMITTED: {
        Project.Status.DEFENSE_SCHEDULED,
        Project.Status.IN_PROGRESS,
    },
    Project.Status.DEFENSE_SCHEDULED: {
        Project.Status.DEFENSE_EVALUATION,
    },
    Project.Status.DEFENSE_EVALUATION: {
        Project.Status.COMPLETED,
        Project.Status.IN_PROGRESS,
    },
    Project.Status.ON_HOLD: {
        Project.Status.IN_PROGRESS,
        Project.Status.WITHDRAWN,
    },
    Project.Status.COMPLETED: set(),
    Project.Status.WITHDRAWN: set(),
}


def transition_project(project: Project, target_status: str) -> Project:
    """Validate and execute a controlled Project lifecycle status transition."""
    current = project.status
    allowed = ALLOWED_TRANSITIONS.get(current, set())
    if target_status not in allowed:
        raise ValidationError(
            {
                'status': (
                    f'Invalid project transition from {current} to {target_status}.'
                )
            }
        )
    project.status = target_status
    project.save(update_fields=['status', 'updated_at'])
    return project


def get_faculty_confirmed_load(
    faculty: FacultyProfile,
    academic_term: AcademicTerm | None,
) -> int:
    """Count active non-completed, non-withdrawn official SupervisionAssignments in term."""
    if academic_term is None:
        return 0
    return (
        SupervisionAssignment.objects.filter(
            faculty=faculty,
            is_active=True,
            project__academic_term=academic_term,
        )
        .exclude(
            project__status__in=[
                Project.Status.COMPLETED,
                Project.Status.WITHDRAWN,
            ]
        )
        .count()
    )


def get_faculty_reserved_load(
    faculty: FacultyProfile,
    academic_term: AcademicTerm | None,
) -> int:
    """Count FACULTY_ACCEPTED supervision requests reserving slots prior to coordinator confirmation."""
    if academic_term is None:
        return 0
    return (
        SupervisionRequest.objects.filter(
            faculty=faculty,
            status=SupervisionRequest.Status.FACULTY_ACCEPTED,
            project__academic_term=academic_term,
        )
        .exclude(
            project__status__in=[
                Project.Status.COMPLETED,
                Project.Status.WITHDRAWN,
            ]
        )
        .exclude(project__assignments__is_active=True)
        .count()
    )


def get_faculty_quota_summary(
    faculty: FacultyProfile,
    academic_term: AcademicTerm | None,
) -> dict[str, int]:
    """Compute live confirmed, reserved, used, and available supervision slots."""
    quota = int(faculty.max_supervision_quota or 0)
    confirmed_annotated = getattr(faculty, 'confirmed_load_count', None)
    reserved_annotated = getattr(faculty, 'reserved_load_count', None)
    if confirmed_annotated is not None and reserved_annotated is not None:
        confirmed_load = int(confirmed_annotated)
        reserved_load = int(reserved_annotated)
    else:
        confirmed_load = get_faculty_confirmed_load(faculty, academic_term)
        reserved_load = get_faculty_reserved_load(faculty, academic_term)

    used_slots = confirmed_load + reserved_load
    available_slots = max(0, quota - used_slots)
    return {
        'max_supervision_quota': quota,
        'confirmed_load': confirmed_load,
        'reserved_load': reserved_load,
        'used_slots': used_slots,
        'active_load': used_slots,
        'available_slots': available_slots,
    }


def get_faculty_active_load(
    faculty: FacultyProfile,
    academic_term: AcademicTerm | None,
) -> int:
    """Return total used slots (confirmed + reserved) for faculty in the given term."""
    return get_faculty_quota_summary(faculty, academic_term)['used_slots']


def get_faculty_available_slots(
    faculty: FacultyProfile,
    academic_term: AcademicTerm | None,
) -> int:
    """Compute remaining available supervision quota dynamically (confirmed + reserved)."""
    return get_faculty_quota_summary(faculty, academic_term)['available_slots']


def with_faculty_quota_annotations(queryset, academic_term: AcademicTerm | None = None):
    """Annotate FacultyProfile queryset with confirmed and reserved supervision counts (no N+1)."""
    term = academic_term if academic_term is not None else AcademicTerm.get_active_term()
    if term is None:
        return queryset.annotate(
            confirmed_load_count=Value(0, output_field=IntegerField()),
            reserved_load_count=Value(0, output_field=IntegerField()),
            active_assignments_count=Value(0, output_field=IntegerField()),
        )
    confirmed_subquery = (
        SupervisionAssignment.objects.filter(
            faculty=OuterRef('pk'),
            is_active=True,
            project__academic_term=term,
        )
        .exclude(
            project__status__in=[
                Project.Status.COMPLETED,
                Project.Status.WITHDRAWN,
            ]
        )
        .values('faculty')
        .annotate(total=Count('id'))
        .values('total')
    )
    reserved_subquery = (
        SupervisionRequest.objects.filter(
            faculty=OuterRef('pk'),
            status=SupervisionRequest.Status.FACULTY_ACCEPTED,
            project__academic_term=term,
        )
        .exclude(
            project__status__in=[
                Project.Status.COMPLETED,
                Project.Status.WITHDRAWN,
            ]
        )
        .exclude(project__assignments__is_active=True)
        .values('faculty')
        .annotate(total=Count('id'))
        .values('total')
    )
    return queryset.annotate(
        confirmed_load_count=Coalesce(
            Subquery(confirmed_subquery, output_field=IntegerField()),
            Value(0),
        ),
        reserved_load_count=Coalesce(
            Subquery(reserved_subquery, output_field=IntegerField()),
            Value(0),
        ),
        active_assignments_count=Coalesce(
            Subquery(confirmed_subquery, output_field=IntegerField()),
            Value(0),
        ),
    )


def _clean_keywords(raw_keywords: list[str] | None) -> list[str]:
    if not raw_keywords:
        return []
    seen: set[str] = set()
    cleaned: list[str] = []
    for raw in raw_keywords:
        item = ' '.join((raw or '').strip().split())
        if not item:
            continue
        key = item.lower()
        if key in seen:
            continue
        seen.add(key)
        cleaned.append(item[:60])
        if len(cleaned) >= 12:
            break
    return cleaned


def get_team_ineligible_thesis_members(team: Team) -> list[dict]:
    """Return active team members below MIN_THESIS_SEMESTER (9th semester)."""
    memberships = (
        TeamMembership.objects.select_related('student__user')
        .filter(team=team, is_active=True)
        .order_by('role', 'joined_at', 'id')
    )
    ineligible: list[dict] = []
    for m in memberships:
        sem = extract_semester_number(m.student.batch_or_semester)
        if sem is None or sem < MIN_THESIS_SEMESTER:
            ineligible.append(
                {
                    'student_id': m.student.id,
                    'full_name': m.student.user.full_name,
                    'batch_or_semester': m.student.batch_or_semester or 'Unset',
                    'semester_number': sem,
                }
            )
    return ineligible


def get_active_admins() -> list[User]:
    """Return all active Administrator users across the university."""
    return list(
        User.objects.filter(
            is_active=True,
            role=UserRole.ADMIN,
        )
    )


def get_department_coordinators(normalized_department: str) -> list[User]:
    """Return active Coordinator users whose assigned department matches the project."""
    coordinators = User.objects.select_related('coordinator_profile').filter(
        is_active=True,
        role=UserRole.COORDINATOR,
    )
    matched: list[User] = []
    for coord in coordinators:
        dept = get_coordinator_department(coord)
        if dept and normalize_department_key(dept) == normalized_department:
            matched.append(coord)
    return matched


def require_coordinator_for_department(
    coordinator_user: User,
    project: Project | None = None,
) -> tuple[str, str]:
    """Validate coordinator role, non-empty assigned department, and project scope."""
    if (
        not coordinator_user
        or not coordinator_user.is_authenticated
        or not coordinator_user.is_active
        or coordinator_user.role != UserRole.COORDINATOR
    ):
        raise PermissionDenied('Coordinator access is required.')

    authorized_dept = get_coordinator_department(coordinator_user)
    if not authorized_dept:
        raise PermissionDenied(
            'Your coordinator account does not have an assigned department. '
            'Contact an administrator to assign your department.'
        )

    normalized_coord_dept = normalize_department_key(authorized_dept)
    if project is not None and project.normalized_department != normalized_coord_dept:
        raise PermissionDenied(
            f'Coordinators can only review supervision requests within their authorized department ({authorized_dept}).'
        )
    return authorized_dept, normalized_coord_dept


def require_coordinator_or_admin_scope(
    acting_user: User,
    project: Project | None = None,
) -> tuple[str | None, str | None]:
    """
    Validate Coordinator (strictly department-scoped) or Admin (university-wide).

    Returns `(authorized_department, normalized_department)` or `(None, None)` for Admin.
    """
    if (
        not acting_user
        or not acting_user.is_authenticated
        or not acting_user.is_active
    ):
        raise PermissionDenied('Administrator or Coordinator access is required.')

    if acting_user.role == UserRole.ADMIN:
        return None, None

    if acting_user.role == UserRole.COORDINATOR:
        return require_coordinator_for_department(acting_user, project=project)

    raise PermissionDenied('Administrator or Coordinator access is required.')


def _notify_approval_needed_on_commit(
    *,
    project: Project,
    faculty: FacultyProfile,
    actor: User,
    source_label: str = '',
) -> None:
    """Notify department coordinators AND all active admins when FACULTY_ACCEPTED."""
    title = f'Approval Needed: {project.title}'
    via_text = f' {source_label}' if source_label else ''
    message = (
        f'{faculty.user.full_name} accepted supervision for team "{project.team.name}" '
        f'("{project.title}"){via_text}. Review and confirm assignment.'
    )
    coordinators = get_department_coordinators(project.normalized_department)
    if coordinators:
        _notify_users_on_commit(
            recipients=coordinators,
            actor=actor,
            notification_type=NotificationType.SUPERVISION_FACULTY_ACCEPTED,
            title=title,
            message=message,
            link='/dashboard/coordinator',
        )
    admins = get_active_admins()
    if admins:
        _notify_users_on_commit(
            recipients=admins,
            actor=actor,
            notification_type=NotificationType.SUPERVISION_FACULTY_ACCEPTED,
            title=title,
            message=message,
            link='/dashboard/admin?tab=approvals',
        )


def _notify_users_on_commit(
    *,
    recipients: list[User],
    actor: User | None,
    notification_type: str,
    title: str,
    message: str,
    link: str,
) -> None:
    seen_ids: set[int] = set()
    payloads: list[tuple[int, str, str, str, str, int | None]] = []
    actor_id = actor.pk if actor is not None and actor.pk else None
    for user in recipients:
        if user is None or not user.pk or not user.is_active or user.pk in seen_ids:
            continue
        seen_ids.add(user.pk)
        payloads.append(
            (user.pk, notification_type, title, message, link, actor_id)
        )

    if not payloads:
        return

    def _emit():
        users_by_id = User.objects.in_bulk([item[0] for item in payloads])
        actor_obj = User.objects.filter(pk=actor_id).first() if actor_id else None
        for uid, ntype, ntitle, nmsg, nlink, _ in payloads:
            target = users_by_id.get(uid)
            if target is not None:
                create_notification(
                    recipient=target,
                    actor=actor_obj,
                    notification_type=ntype,
                    title=ntitle,
                    message=nmsg,
                    link=nlink,
                )

    transaction.on_commit(_emit)


def _validate_project_proposal_fields(
    team: Team,
    *,
    title: str,
    problem_summary: str,
    project_type: str,
) -> tuple[str, str, str]:
    cleaned_title = ' '.join((title or '').strip().split())
    if not cleaned_title:
        raise ValidationError({'title': 'Project title is required.'})

    cleaned_summary = (problem_summary or '').strip()
    if not cleaned_summary:
        raise ValidationError({'problem_summary': 'Problem summary is required.'})

    if project_type not in (Project.Type.THESIS, Project.Type.CAPSTONE):
        raise ValidationError({'project_type': 'Project type must be THESIS or CAPSTONE.'})

    if project_type == Project.Type.THESIS:
        ineligible = get_team_ineligible_thesis_members(team)
        if ineligible:
            names = ', '.join(
                f'{entry["full_name"]} ({entry["batch_or_semester"]})'
                for entry in ineligible
            )
            raise ValidationError(
                {
                    'project_type': (
                        f'Only teams where every member is in the {MIN_THESIS_SEMESTER}th semester '
                        f'or above may initialize a Thesis. Ineligible member(s): {names}. '
                        'Your team can still initialize a Capstone project.'
                    )
                }
            )

    return cleaned_title, cleaned_summary, project_type


@transaction.atomic
def create_project(
    actor: StudentProfile,
    *,
    title: str,
    problem_summary: str,
    keywords: list[str] | None = None,
    project_type: str = Project.Type.CAPSTONE,
    source_opportunity_id: int | None = None,
) -> Project:
    """Initialize a Project for a FORMED team after verifying leadership, term, and thesis eligibility."""
    active_membership = (
        TeamMembership.objects.select_related('team')
        .filter(student=actor, is_active=True)
        .exclude(team__status=TeamStatus.DISBANDED)
        .first()
    )
    if active_membership is None:
        raise ValidationError(
            {'detail': 'You must belong to an active team before initializing a project.'}
        )

    team = Team.objects.select_for_update().get(pk=active_membership.team_id)
    if team.status == TeamStatus.DISBANDED:
        raise ValidationError({'detail': 'Disbanded teams cannot initialize projects.'})
    if team.leader_id != actor.pk:
        raise PermissionDenied('Only the team leader can initialize a project.')
    if team.status != TeamStatus.FORMED:
        raise ValidationError(
            {
                'detail': (
                    'Your team must reach FORMED status (meeting department size rules) '
                    'before initializing a project.'
                )
            }
        )

    term = AcademicTerm.get_active_term()
    if term is None:
        raise ValidationError(
            {'detail': 'No active academic term is currently open for project initialization.'}
        )

    if (
        Project.objects.filter(team=team, academic_term=term)
        .exclude(status=Project.Status.WITHDRAWN)
        .exists()
    ):
        raise ValidationError(
            {
                'detail': (
                    f'Team "{team.name}" already has an active project for {term.name}.'
                )
            }
        )

    cleaned_title, cleaned_summary, project_type = _validate_project_proposal_fields(
        team,
        title=title,
        problem_summary=problem_summary,
        project_type=project_type,
    )

    source_opportunity = None
    if source_opportunity_id is not None:
        source_opportunity = ResearchOpportunity.objects.select_related(
            'faculty__user'
        ).filter(pk=source_opportunity_id).first()
        if (
            source_opportunity is None
            or source_opportunity.poster_role != PosterRole.FACULTY
            or source_opportunity.status != OpportunityStatus.OPEN
            or not source_opportunity.faculty_id
            or not source_opportunity.faculty.user.is_active
        ):
            raise ValidationError(
                {
                    'source_opportunity_id': (
                        'Source opportunity must be an active OPEN faculty-posted topic.'
                    )
                }
            )

    try:
        project = Project.objects.create(
            team=team,
            department=team.department,
            academic_term=term,
            source_opportunity=source_opportunity,
            title=cleaned_title,
            problem_summary=cleaned_summary,
            keywords=_clean_keywords(keywords),
            project_type=project_type,
            status=Project.Status.TOPIC_PROPOSED,
        )
    except IntegrityError as exc:
        raise ValidationError(
            {
                'detail': (
                    f'Team "{team.name}" already has an active project for {term.name}.'
                )
            }
        ) from exc

    teammates = [
        m.student.user
        for m in TeamMembership.objects.select_related('student__user').filter(
            team=team,
            is_active=True,
        )
        if m.student_id != actor.pk
    ]
    _notify_users_on_commit(
        recipients=teammates,
        actor=actor.user,
        notification_type=NotificationType.PROJECT_CREATED,
        title=f'Project Initialized: {project.title}',
        message=(
            f'{actor.user.full_name} initialized {project.get_project_type_display()} '
            f'"{project.title}" for team "{team.name}".'
        ),
        link='/team',
    )
    return project


def _get_teammate_users(team: Team, *, exclude_student_id: int) -> list[User]:
    return [
        m.student.user
        for m in TeamMembership.objects.select_related('student__user').filter(
            team=team,
            is_active=True,
        )
        if m.student_id != exclude_student_id
    ]


@transaction.atomic
def update_proposed_project(
    *,
    actor: StudentProfile,
    project_id: int,
    data: dict,
) -> Project:
    """Allow team leader to update proposal metadata before supervisor assignment."""
    project = (
        Project.objects.select_for_update(of=('self',))
        .select_related('team', 'academic_term')
        .filter(pk=project_id)
        .first()
    )
    if project is None:
        raise Http404('Project not found.')

    team = Team.objects.select_for_update().filter(pk=project.team_id).first()
    if team is None or team.status == TeamStatus.DISBANDED:
        raise ValidationError({'detail': 'Disbanded teams cannot update projects.'})
    if team.leader_id != actor.pk:
        raise PermissionDenied('Only the team leader can update project proposal details.')

    if (
        project.status not in (Project.Status.TOPIC_PROPOSED, Project.Status.SUPERVISION_PENDING)
        or SupervisionAssignment.objects.filter(project=project, is_active=True).exists()
    ):
        raise ValidationError(
            {
                'detail': (
                    'Project proposal details can only be edited before a supervisor is assigned.'
                )
            }
        )

    next_title_raw = data.get('title', project.title)
    next_summary_raw = data.get('problem_summary', project.problem_summary)
    next_type_raw = data.get('project_type', project.project_type)
    next_keywords = (
        _clean_keywords(data['keywords'])
        if 'keywords' in data
        else list(project.keywords or [])
    )

    cleaned_title, cleaned_summary, validated_type = _validate_project_proposal_fields(
        team,
        title=next_title_raw,
        problem_summary=next_summary_raw,
        project_type=next_type_raw,
    )

    changed_fields: list[str] = []
    if project.title != cleaned_title:
        project.title = cleaned_title
        changed_fields.append('title')
    if project.problem_summary != cleaned_summary:
        project.problem_summary = cleaned_summary
        changed_fields.append('problem_summary')
    if list(project.keywords or []) != next_keywords:
        project.keywords = next_keywords
        changed_fields.append('keywords')
    if project.project_type != validated_type:
        project.project_type = validated_type
        changed_fields.append('project_type')

    if changed_fields:
        changed_fields.append('updated_at')
        project.save(update_fields=changed_fields)

        teammates = _get_teammate_users(team, exclude_student_id=actor.pk)
        _notify_users_on_commit(
            recipients=teammates,
            actor=actor.user,
            notification_type=NotificationType.PROJECT_STATUS_UPDATED,
            title=f'Project Proposal Updated: {project.title}',
            message=(
                f'{actor.user.full_name} updated the {project.get_project_type_display()} '
                f'proposal details for "{project.title}".'
            ),
            link='/team',
        )

        affected_faculty = [
            req.faculty.user
            for req in SupervisionRequest.objects.select_related('faculty__user').filter(
                project=project,
                status__in=SupervisionRequest.OPEN_STATUSES,
            )
            if req.faculty.user.is_active
        ]
        _notify_users_on_commit(
            recipients=affected_faculty,
            actor=actor.user,
            notification_type=NotificationType.PROJECT_STATUS_UPDATED,
            title=f'Proposal Updated: {project.title}',
            message=(
                f'Team "{team.name}" updated proposal details for "{project.title}".'
            ),
            link='/dashboard/faculty',
        )

    return project


@transaction.atomic
def withdraw_proposed_project(
    *,
    actor: StudentProfile,
    project_id: int,
) -> Project:
    """
    Withdraw a pre-assignment project proposal, auto-withdrawing open requests
    and unlocking the team roster.
    """
    project = (
        Project.objects.select_for_update(of=('self',))
        .select_related('team', 'academic_term')
        .filter(pk=project_id)
        .first()
    )
    if project is None:
        raise Http404('Project not found.')

    team = Team.objects.select_for_update().filter(pk=project.team_id).first()
    if team is None or team.status == TeamStatus.DISBANDED:
        raise ValidationError({'detail': 'Disbanded teams cannot withdraw projects.'})
    if team.leader_id != actor.pk:
        raise PermissionDenied('Only the team leader can withdraw the project proposal.')

    if (
        project.status not in (Project.Status.TOPIC_PROPOSED, Project.Status.SUPERVISION_PENDING)
        or SupervisionAssignment.objects.filter(project=project, is_active=True).exists()
    ):
        raise ValidationError(
            {
                'detail': (
                    'Only pre-assignment project proposals can be withdrawn.'
                )
            }
        )

    open_requests = list(
        SupervisionRequest.objects.select_for_update(of=('self',))
        .select_related('faculty__user')
        .filter(project=project, status__in=SupervisionRequest.OPEN_STATUSES)
    )
    now = timezone.now()
    affected_faculty: list[User] = []
    for req in open_requests:
        req.status = SupervisionRequest.Status.WITHDRAWN
        req.responded_at = now
        req.save(update_fields=['status', 'responded_at'])
        if req.faculty.user.is_active:
            affected_faculty.append(req.faculty.user)

    transition_project(project, Project.Status.WITHDRAWN)

    teammates = _get_teammate_users(team, exclude_student_id=actor.pk)
    _notify_users_on_commit(
        recipients=teammates,
        actor=actor.user,
        notification_type=NotificationType.PROJECT_STATUS_UPDATED,
        title=f'Project Proposal Withdrawn: {project.title}',
        message=(
            f'{actor.user.full_name} withdrew the project proposal "{project.title}". '
            'Your team roster is now unlocked and you can propose a new topic anytime.'
        ),
        link='/team',
    )
    _notify_users_on_commit(
        recipients=affected_faculty,
        actor=actor.user,
        notification_type=NotificationType.PROJECT_STATUS_UPDATED,
        title=f'Supervision Request Closed: {project.title}',
        message=(
            f'Team "{team.name}" withdrew their project proposal "{project.title}". '
            'Pending or reserved supervision requests for this topic were closed automatically.'
        ),
        link='/dashboard/faculty',
    )
    return project


@transaction.atomic
def create_supervision_request(
    actor: StudentProfile,
    *,
    project_id: int | None = None,
    faculty_id: int,
    opportunity_id: int | None = None,
    pitch_message: str = '',
) -> SupervisionRequest:
    """Create a PENDING_FACULTY supervision request from a formed project's team leader."""
    if project_id is not None:
        project = (
            Project.objects.select_for_update()
            .select_related('team', 'academic_term')
            .filter(pk=project_id)
            .first()
        )
    else:
        term = AcademicTerm.get_active_term()
        project = (
            Project.objects.select_for_update()
            .select_related('team', 'academic_term')
            .filter(
                team__memberships__student=actor,
                team__memberships__is_active=True,
                academic_term=term,
            )
            .exclude(status=Project.Status.WITHDRAWN)
            .first()
            if term
            else None
        )

    if project is None:
        raise ValidationError(
            {'detail': 'Initialize an active project from My Team before requesting supervision.'}
        )

    team = Team.objects.select_for_update().get(pk=project.team_id)
    if team.status != TeamStatus.FORMED:
        raise ValidationError(
            {'detail': 'Your team must remain in FORMED status to request supervision.'}
        )
    if team.leader_id != actor.pk:
        raise PermissionDenied('Only the team leader can submit a supervision request.')

    if SupervisionAssignment.objects.filter(project=project, is_active=True).exists():
        raise ValidationError(
            {'detail': 'This project already has an officially assigned supervisor.'}
        )

    if project.status not in (
        Project.Status.TOPIC_PROPOSED,
        Project.Status.SUPERVISION_PENDING,
    ):
        raise ValidationError(
            {
                'detail': (
                    f'Supervision requests cannot be sent while project is {project.get_status_display()}.'
                )
            }
        )

    faculty = (
        FacultyProfile.objects.select_for_update()
        .select_related('user')
        .filter(
            pk=faculty_id,
            user__is_active=True,
            user__role=UserRole.FACULTY,
        )
        .first()
    )
    if faculty is None:
        raise ValidationError({'faculty_id': 'Active faculty supervisor not found.'})

    if get_faculty_available_slots(faculty, project.academic_term) <= 0:
        raise ValidationError(
            {
                'faculty_id': (
                    f'{faculty.user.full_name} has 0 available supervision slots '
                    f'for {project.academic_term.name}.'
                )
            }
        )

    opportunity = None
    if opportunity_id is not None:
        opportunity = ResearchOpportunity.objects.select_related('faculty').filter(
            pk=opportunity_id
        ).first()
        if opportunity is None:
            raise ValidationError({'opportunity_id': 'Research opportunity not found.'})
        if opportunity.poster_role != PosterRole.FACULTY:
            raise ValidationError(
                {
                    'opportunity_id': (
                        'Supervision requests can only link to faculty-posted opportunities. '
                        'Student-posted topics remain team-recruitment posts.'
                    )
                }
            )
        if opportunity.status != OpportunityStatus.OPEN:
            raise ValidationError(
                {'opportunity_id': 'This faculty opportunity is currently closed.'}
            )
        if opportunity.faculty_id != faculty.pk:
            raise ValidationError(
                {
                    'opportunity_id': (
                        'Selected opportunity does not belong to the requested faculty supervisor.'
                    )
                }
            )

    if SupervisionRequest.objects.filter(
        project=project,
        faculty=faculty,
        status__in=SupervisionRequest.OPEN_STATUSES,
    ).exists():
        raise ValidationError(
            {
                'faculty_id': (
                    f'Your project already has an open supervision request with {faculty.user.full_name}.'
                )
            }
        )

    cleaned_pitch = (pitch_message or '').strip()
    try:
        sup_request = SupervisionRequest.objects.create(
            project=project,
            faculty=faculty,
            opportunity=opportunity,
            requested_by=actor.user,
            pitch_message=cleaned_pitch,
            status=SupervisionRequest.Status.PENDING_FACULTY,
        )
    except IntegrityError as exc:
        raise ValidationError(
            {
                'faculty_id': (
                    f'Your project already has an open supervision request with {faculty.user.full_name}.'
                )
            }
        ) from exc

    if project.status == Project.Status.TOPIC_PROPOSED:
        transition_project(project, Project.Status.SUPERVISION_PENDING)

    _notify_users_on_commit(
        recipients=[faculty.user],
        actor=actor.user,
        notification_type=NotificationType.SUPERVISION_REQUEST_SENT,
        title=f'Supervision Request: {project.title}',
        message=(
            f'Team "{team.name}" ({project.get_project_type_display()}) requested '
            f'your supervision for "{project.title}".'
        ),
        link='/dashboard/faculty',
    )
    return sup_request


@transaction.atomic
def withdraw_supervision_request(
    request_id: int,
    actor: StudentProfile,
) -> SupervisionRequest:
    """Allow the team leader to withdraw a PENDING_FACULTY or FACULTY_ACCEPTED request."""
    req = (
        SupervisionRequest.objects.select_for_update()
        .select_related('project__team', 'faculty__user')
        .filter(pk=request_id)
        .first()
    )
    if req is None:
        raise ValidationError({'detail': 'Supervision request not found.'})

    project = Project.objects.select_for_update().select_related('team').get(pk=req.project_id)
    if project.team.leader_id != actor.pk:
        raise PermissionDenied('Only the team leader can withdraw this supervision request.')

    if req.status not in SupervisionRequest.OPEN_STATUSES:
        raise ValidationError(
            {
                'detail': (
                    f'Only pending or faculty-accepted requests can be withdrawn (currently {req.get_status_display()}).'
                )
            }
        )

    req.status = SupervisionRequest.Status.WITHDRAWN
    req.responded_at = timezone.now()
    req.save(update_fields=['status', 'responded_at'])

    if (
        project.status == Project.Status.SUPERVISION_PENDING
        and not SupervisionRequest.objects.filter(
            project=project,
            status__in=SupervisionRequest.OPEN_STATUSES,
        ).exists()
    ):
        transition_project(project, Project.Status.TOPIC_PROPOSED)

    _notify_users_on_commit(
        recipients=[req.faculty.user],
        actor=actor.user,
        notification_type=NotificationType.PROJECT_STATUS_UPDATED,
        title=f'Request Withdrawn: {project.title}',
        message=f'Team "{project.team.name}" withdrew their supervision request for "{project.title}".',
        link='/dashboard/faculty',
    )
    return req


@transaction.atomic
def respond_to_supervision_request(
    request_id: int,
    faculty_user: User,
    *,
    action: str,
    note: str = '',
    self_confirm: bool = False,
) -> SupervisionRequest:
    """
    Allow the target faculty member to accept, directly self-confirm, or decline a
    supervision request under transactional quota locks.
    """
    if (
        not faculty_user
        or not faculty_user.is_authenticated
        or not faculty_user.is_active
        or faculty_user.role != UserRole.FACULTY
    ):
        raise PermissionDenied('Faculty access is required.')

    cleaned_action = (action or '').strip().lower()
    if cleaned_action not in ('accept', 'decline', 'confirm'):
        raise ValidationError({'action': 'Action must be "accept", "confirm", or "decline".'})

    if cleaned_action == 'confirm':
        assignment = faculty_confirm_supervision_assignment(
            request_id,
            faculty_user,
            note=note,
        )
        return assignment.source_request

    req_meta = (
        SupervisionRequest.objects.filter(pk=request_id)
        .values('id', 'project_id', 'faculty_id')
        .first()
    )
    if req_meta is None:
        raise ValidationError({'detail': 'Supervision request not found.'})

    faculty = (
        FacultyProfile.objects.select_for_update()
        .select_related('user')
        .filter(user=faculty_user)
        .first()
    )
    if faculty is None or req_meta['faculty_id'] != faculty.pk:
        raise PermissionDenied('You can only respond to supervision requests addressed to you.')

    project = (
        Project.objects.select_for_update()
        .select_related('team', 'academic_term')
        .get(pk=req_meta['project_id'])
    )
    req = (
        SupervisionRequest.objects.select_for_update()
        .select_related('project__team', 'faculty__user')
        .get(pk=req_meta['id'])
    )

    if req.status != SupervisionRequest.Status.PENDING_FACULTY:
        raise ValidationError(
            {
                'detail': (
                    f'This supervision request has already been processed ({req.get_status_display()}).'
                )
            }
        )

    cleaned_note = (note or '').strip()
    now = timezone.now()

    team_users = [
        m.student.user
        for m in TeamMembership.objects.select_related('student__user').filter(
            team=project.team,
            is_active=True,
        )
    ]

    if cleaned_action == 'accept':
        quota_summary = get_faculty_quota_summary(faculty, project.academic_term)
        if quota_summary['available_slots'] <= 0:
            raise ValidationError(
                {
                    'detail': (
                        f'Your supervision quota ({quota_summary["used_slots"]}/{faculty.max_supervision_quota}: '
                        f'{quota_summary["confirmed_load"]} confirmed, {quota_summary["reserved_load"]} reserved) '
                        f'for {project.academic_term.name} is currently full.'
                    )
                }
            )
        if self_confirm:
            req.faculty_note = cleaned_note
            req.save(update_fields=['faculty_note'])
            _finalize_supervision_confirmation(
                project=project,
                faculty=faculty,
                req=req,
                confirming_user=faculty_user,
                note=cleaned_note,
                now=now,
            )
            return req

        req.status = SupervisionRequest.Status.FACULTY_ACCEPTED
        req.faculty_note = cleaned_note
        req.responded_at = now
        req.save(update_fields=['status', 'faculty_note', 'responded_at'])

        _notify_users_on_commit(
            recipients=team_users,
            actor=faculty.user,
            notification_type=NotificationType.SUPERVISION_FACULTY_ACCEPTED,
            title=f'Faculty Accepted: {project.title}',
            message=(
                f'{faculty.user.full_name} accepted your supervision request for "{project.title}". '
                'Awaiting coordinator/admin confirmation.'
            ),
            link='/team',
        )
        _notify_approval_needed_on_commit(
            project=project,
            faculty=faculty,
            actor=faculty.user,
        )
        return req

    # Decline path
    req.status = SupervisionRequest.Status.FACULTY_DECLINED
    req.faculty_note = cleaned_note
    req.responded_at = now
    req.save(update_fields=['status', 'faculty_note', 'responded_at'])

    if (
        project.status == Project.Status.SUPERVISION_PENDING
        and not SupervisionRequest.objects.filter(
            project=project,
            status__in=SupervisionRequest.OPEN_STATUSES,
        ).exists()
    ):
        transition_project(project, Project.Status.TOPIC_PROPOSED)

    _notify_users_on_commit(
        recipients=team_users,
        actor=faculty.user,
        notification_type=NotificationType.SUPERVISION_FACULTY_DECLINED,
        title=f'Supervision Declined: {project.title}',
        message=(
            f'{faculty.user.full_name} declined the supervision request for "{project.title}".'
        ),
        link='/team',
    )
    return req


def _finalize_supervision_confirmation(
    *,
    project: Project,
    faculty: FacultyProfile,
    req: SupervisionRequest,
    confirming_user: User,
    note: str = '',
    now=None,
) -> SupervisionAssignment:
    """
    Shared atomic helper (called under canonical locks FacultyProfile -> Project ->
    SupervisionRequest) to create SupervisionAssignment, expire competing requests,
    transition project to SUPERVISOR_ASSIGNED, and notify recipients.
    """
    if req.status not in (
        SupervisionRequest.Status.PENDING_FACULTY,
        SupervisionRequest.Status.FACULTY_ACCEPTED,
    ):
        raise ValidationError(
            {
                'detail': (
                    'Only pending or faculty-accepted supervision requests can be confirmed '
                    f'(currently {req.get_status_display()}).'
                )
            }
        )

    if SupervisionAssignment.objects.filter(project=project, is_active=True).exists():
        raise ValidationError(
            {'detail': 'This project already has an active supervisor assignment.'}
        )

    if req.status == SupervisionRequest.Status.PENDING_FACULTY:
        quota_summary = get_faculty_quota_summary(faculty, project.academic_term)
        if quota_summary['available_slots'] <= 0:
            raise ValidationError(
                {
                    'detail': (
                        f'{faculty.user.full_name} has reached their maximum supervision quota '
                        f'({quota_summary["used_slots"]}/{faculty.max_supervision_quota}) '
                        f'for {project.academic_term.name}.'
                    )
                }
            )
    else:
        confirmed_load = get_faculty_confirmed_load(faculty, project.academic_term)
        if confirmed_load >= faculty.max_supervision_quota:
            raise ValidationError(
                {
                    'detail': (
                        f'{faculty.user.full_name} has reached their maximum confirmed supervision quota '
                        f'({confirmed_load}/{faculty.max_supervision_quota}) for {project.academic_term.name}.'
                    )
                }
            )

    ts = now or timezone.now()
    cleaned_note = (note or '').strip()

    try:
        assignment = SupervisionAssignment.objects.create(
            project=project,
            faculty=faculty,
            source_request=req,
            confirmed_by=confirming_user,
            is_active=True,
        )
    except IntegrityError as exc:
        raise ValidationError(
            {'detail': 'An active supervision assignment already exists for this project.'}
        ) from exc

    req.status = SupervisionRequest.Status.COORDINATOR_CONFIRMED
    if cleaned_note:
        req.coordinator_note = cleaned_note
        if confirming_user.pk == faculty.user_id and not req.faculty_note:
            req.faculty_note = cleaned_note
    req.responded_at = ts
    req.save(update_fields=['status', 'faculty_note', 'coordinator_note', 'responded_at'])

    SupervisionRequest.objects.filter(
        project=project,
        status__in=SupervisionRequest.OPEN_STATUSES,
    ).exclude(pk=req.pk).update(
        status=SupervisionRequest.Status.EXPIRED,
        responded_at=ts,
    )

    if project.status == Project.Status.TOPIC_PROPOSED:
        transition_project(project, Project.Status.SUPERVISION_PENDING)
    transition_project(project, Project.Status.SUPERVISOR_ASSIGNED)

    from .submission_services import ensure_project_milestones

    ensure_project_milestones(project)

    team_users = [
        m.student.user
        for m in TeamMembership.objects.select_related('student__user').filter(
            team=project.team,
            is_active=True,
        )
    ]
    is_self_confirmed = confirming_user.pk == faculty.user_id
    team_msg = (
        f'{faculty.user.full_name} approved and confirmed official supervision for '
        f'"{project.title}" ({project.team.name}).'
        if is_self_confirmed
        else (
            f'{confirming_user.full_name} confirmed {faculty.user.full_name} as official '
            f'supervisor for "{project.title}" ({project.team.name}).'
        )
    )
    _notify_users_on_commit(
        recipients=team_users,
        actor=confirming_user,
        notification_type=NotificationType.SUPERVISION_CONFIRMED,
        title=f'Supervisor Confirmed: {project.title}',
        message=team_msg,
        link='/dashboard/student',
    )
    if not is_self_confirmed:
        approver_label = 'Administrator' if confirming_user.role == UserRole.ADMIN else 'Coordinator'
        _notify_users_on_commit(
            recipients=[faculty.user],
            actor=confirming_user,
            notification_type=NotificationType.SUPERVISION_CONFIRMED,
            title=f'Supervision Assignment Confirmed: {project.title}',
            message=(
                f'{approver_label} {confirming_user.full_name} confirmed your supervision of '
                f'"{project.title}" (Team {project.team.name}).'
            ),
            link='/dashboard/faculty',
        )
    return assignment


@transaction.atomic
def faculty_confirm_supervision_assignment(
    request_id: int,
    faculty_user: User,
    *,
    note: str = '',
) -> SupervisionAssignment:
    """Allow the requested faculty member to confirm their own FACULTY_ACCEPTED/PENDING_FACULTY request directly."""
    if (
        not faculty_user
        or not faculty_user.is_authenticated
        or not faculty_user.is_active
        or faculty_user.role != UserRole.FACULTY
    ):
        raise PermissionDenied('Faculty access is required.')

    req_meta = (
        SupervisionRequest.objects.filter(pk=request_id)
        .values('id', 'project_id', 'faculty_id')
        .first()
    )
    if req_meta is None:
        raise ValidationError({'detail': 'Supervision request not found.'})

    faculty = (
        FacultyProfile.objects.select_for_update()
        .select_related('user')
        .filter(user=faculty_user)
        .first()
    )
    if faculty is None or req_meta['faculty_id'] != faculty.pk:
        raise PermissionDenied('You can only confirm supervision requests assigned to you.')

    project = (
        Project.objects.select_for_update()
        .select_related('team', 'academic_term')
        .get(pk=req_meta['project_id'])
    )
    req = (
        SupervisionRequest.objects.select_for_update()
        .select_related('project__team', 'faculty__user')
        .get(pk=req_meta['id'])
    )
    return _finalize_supervision_confirmation(
        project=project,
        faculty=faculty,
        req=req,
        confirming_user=faculty_user,
        note=note,
    )


@transaction.atomic
def confirm_supervision_assignment(
    request_id: int,
    coordinator_user: User,
    *,
    note: str = '',
) -> SupervisionAssignment:
    """
    Atomically lock request, project, and faculty profile; verify Admin/Coordinator scope
    and faculty quota; create SupervisionAssignment; expire competing requests; transition project.
    """
    require_coordinator_or_admin_scope(coordinator_user)

    req_meta = (
        SupervisionRequest.objects.filter(pk=request_id)
        .values('id', 'project_id', 'faculty_id')
        .first()
    )
    if req_meta is None:
        raise ValidationError({'detail': 'Supervision request not found.'})

    # Canonical lock order: FacultyProfile -> Project -> SupervisionRequest
    faculty = (
        FacultyProfile.objects.select_for_update()
        .select_related('user')
        .get(pk=req_meta['faculty_id'])
    )
    project = (
        Project.objects.select_for_update()
        .select_related('team', 'academic_term')
        .get(pk=req_meta['project_id'])
    )
    req = (
        SupervisionRequest.objects.select_for_update()
        .select_related('project__team', 'faculty__user')
        .get(pk=req_meta['id'])
    )

    require_coordinator_or_admin_scope(coordinator_user, project=project)

    if req.status != SupervisionRequest.Status.FACULTY_ACCEPTED:
        raise ValidationError(
            {
                'detail': (
                    'Only faculty-accepted supervision requests can be confirmed '
                    f'(currently {req.get_status_display()}).'
                )
            }
        )

    return _finalize_supervision_confirmation(
        project=project,
        faculty=faculty,
        req=req,
        confirming_user=coordinator_user,
        note=note,
    )


@transaction.atomic
def reject_supervision_assignment(
    request_id: int,
    coordinator_user: User,
    *,
    note: str,
) -> SupervisionRequest:
    """Reject a FACULTY_ACCEPTED request with a mandatory reason (Coordinator dept-scoped or Admin university-wide)."""
    require_coordinator_or_admin_scope(coordinator_user)

    cleaned_note = (note or '').strip()
    if not cleaned_note:
        raise ValidationError({'note': 'A rejection reason is required.'})

    req_meta = (
        SupervisionRequest.objects.filter(pk=request_id)
        .values('id', 'project_id', 'faculty_id')
        .first()
    )
    if req_meta is None:
        raise ValidationError({'detail': 'Supervision request not found.'})

    faculty = (
        FacultyProfile.objects.select_for_update()
        .select_related('user')
        .get(pk=req_meta['faculty_id'])
    )
    project = (
        Project.objects.select_for_update()
        .select_related('team', 'academic_term')
        .get(pk=req_meta['project_id'])
    )
    req = (
        SupervisionRequest.objects.select_for_update()
        .select_related('project__team', 'faculty__user')
        .get(pk=req_meta['id'])
    )

    require_coordinator_or_admin_scope(coordinator_user, project=project)

    if req.status != SupervisionRequest.Status.FACULTY_ACCEPTED:
        raise ValidationError(
            {
                'detail': (
                    'Only faculty-accepted supervision requests can be rejected '
                    f'(currently {req.get_status_display()}).'
                )
            }
        )

    req.status = SupervisionRequest.Status.COORDINATOR_REJECTED
    req.coordinator_note = cleaned_note
    req.responded_at = timezone.now()
    req.save(update_fields=['status', 'coordinator_note', 'responded_at'])

    if (
        project.status == Project.Status.SUPERVISION_PENDING
        and not SupervisionRequest.objects.filter(
            project=project,
            status__in=SupervisionRequest.OPEN_STATUSES,
        ).exists()
    ):
        transition_project(project, Project.Status.TOPIC_PROPOSED)

    team_users = [
        m.student.user
        for m in TeamMembership.objects.select_related('student__user').filter(
            team=project.team,
            is_active=True,
        )
    ]
    approver_label = 'Administrator' if coordinator_user.role == UserRole.ADMIN else 'Department coordinator'
    _notify_users_on_commit(
        recipients=team_users,
        actor=coordinator_user,
        notification_type=NotificationType.SUPERVISION_REJECTED,
        title=f'Assignment Rejected: {project.title}',
        message=(
            f'{approver_label} rejected assignment of {faculty.user.full_name} for '
            f'"{project.title}". Reason: {cleaned_note}'
        ),
        link='/team',
    )
    _notify_users_on_commit(
        recipients=[faculty.user],
        actor=coordinator_user,
        notification_type=NotificationType.SUPERVISION_REJECTED,
        title=f'Assignment Not Confirmed: {project.title}',
        message=(
            f'{approver_label} did not confirm supervision of "{project.title}" '
            f'(Team {project.team.name}). Reason: {cleaned_note}'
        ),
        link='/dashboard/faculty',
    )
    return req


@transaction.atomic
def accept_faculty_opportunity_application(
    *,
    application_id: int,
    acting_user: User,
    reviewer_note: str = '',
    self_confirm: bool = False,
) -> tuple[OpportunityApplication, Project, SupervisionRequest]:
    """
    Accept a faculty-posted OpportunityApplication inside the unified Project &
    Supervision workflow: check faculty quota under lock, require a FORMED team,
    enforce team-wide 9th-semester THESIS rules, auto-create Project if absent,
    reserve the faculty supervision slot (FACULTY_ACCEPTED), and notify both team
    members and department coordinator(s) on commit.
    """
    app_stub = (
        OpportunityApplication.objects.select_related('opportunity__faculty')
        .filter(pk=application_id)
        .first()
    )
    if app_stub is None:
        raise ValidationError({'detail': 'Opportunity application not found.'})

    opportunity = app_stub.opportunity
    if opportunity.poster_role != PosterRole.FACULTY or not opportunity.faculty_id:
        raise ValidationError(
            {'detail': 'Only faculty-posted opportunity applications route through supervision assignment.'}
        )

    faculty = (
        FacultyProfile.objects.select_for_update()
        .select_related('user')
        .filter(pk=opportunity.faculty_id)
        .first()
    )
    if faculty is None or faculty.user_id != acting_user.pk:
        raise PermissionDenied(
            'Only the faculty author of this research opportunity can accept this application.'
        )

    application = (
        OpportunityApplication.objects.select_for_update(of=('self',))
        .select_related('opportunity', 'applicant_student__user', 'team', 'reviewed_by')
        .get(pk=application_id)
    )
    if application.status != ApplicationStatus.PENDING:
        raise ValidationError(
            {
                'detail': (
                    f'This application has already been {application.get_status_display().lower()}.'
                )
            }
        )

    active_term = AcademicTerm.get_active_term()
    if active_term is None:
        raise ValidationError(
            {'detail': 'No active academic term is configured. Contact an administrator.'}
        )

    quota_summary = get_faculty_quota_summary(faculty, active_term)
    if quota_summary['available_slots'] <= 0:
        raise ValidationError(
            {
                'detail': (
                    f'Your supervision quota ({quota_summary["used_slots"]}/{faculty.max_supervision_quota}: '
                    f'{quota_summary["confirmed_load"]} confirmed, {quota_summary["reserved_load"]} reserved) '
                    f'for {active_term.name} is currently full.'
                )
            }
        )

    active_membership = (
        TeamMembership.objects.select_related('team')
        .filter(student=application.applicant_student, is_active=True)
        .exclude(team__status=TeamStatus.DISBANDED)
        .first()
    )
    if active_membership is None:
        raise ValidationError(
            {
                'detail': (
                    f'{application.applicant_student.user.full_name} does not belong to a FORMED team yet. '
                    'A FORMED team is required before faculty supervision can be granted.'
                )
            }
        )

    team = Team.objects.select_for_update().get(pk=active_membership.team_id)
    if team.status != TeamStatus.FORMED:
        raise ValidationError(
            {
                'detail': (
                    f'Team "{team.name}" is currently in {team.get_status_display()} status. '
                    'A FORMED team meeting department rules is required before supervision can be granted.'
                )
            }
        )

    project = (
        Project.objects.select_for_update()
        .select_related('team', 'academic_term')
        .filter(team=team, academic_term=active_term)
        .exclude(status=Project.Status.WITHDRAWN)
        .first()
    )
    desired_project_type = (
        Project.Type.THESIS
        if application.application_type == ApplicationType.THESIS
        else Project.Type.CAPSTONE
    )

    if project is not None:
        if SupervisionAssignment.objects.filter(project=project, is_active=True).exists():
            raise ValidationError(
                {
                    'detail': (
                        f'Team "{team.name}" already has an official active supervisor assigned '
                        f'for {active_term.name}.'
                    )
                }
            )
        if project.status not in (
            Project.Status.TOPIC_PROPOSED,
            Project.Status.SUPERVISION_PENDING,
        ):
            raise ValidationError(
                {
                    'detail': (
                        f'Team "{team.name}" project is already in {project.get_status_display()} status '
                        'and cannot accept new supervision reservations.'
                    )
                }
            )
    else:
        if desired_project_type == Project.Type.THESIS:
            ineligible = get_team_ineligible_thesis_members(team)
            if ineligible:
                names = ', '.join(
                    f'{entry["full_name"]} ({entry["batch_or_semester"]})'
                    for entry in ineligible
                )
                raise ValidationError(
                    {
                        'detail': (
                            f'Cannot initialize a Thesis project because some members of "{team.name}" '
                            f'are below the {MIN_THESIS_SEMESTER}th semester: {names}.'
                        )
                    }
                )

        raw_keywords = [
            opportunity.research_area,
            *(opportunity.required_skills or []),
        ]
        project = Project.objects.create(
            team=team,
            department=team.department,
            academic_term=active_term,
            source_opportunity=opportunity,
            title=opportunity.title[:255],
            problem_summary=opportunity.description,
            keywords=_clean_keywords(raw_keywords),
            project_type=desired_project_type,
            status=Project.Status.TOPIC_PROPOSED,
        )

    if project.status == Project.Status.TOPIC_PROPOSED:
        transition_project(project, Project.Status.SUPERVISION_PENDING)

    cleaned_note = (reviewer_note or '').strip()
    now = timezone.now()

    existing_req = (
        SupervisionRequest.objects.select_for_update()
        .filter(
            project=project,
            faculty=faculty,
            status__in=SupervisionRequest.OPEN_STATUSES,
        )
        .first()
    )
    if existing_req is not None:
        if existing_req.status == SupervisionRequest.Status.FACULTY_ACCEPTED:
            if not self_confirm:
                raise ValidationError(
                    {
                        'detail': (
                            f'You have already accepted supervision for team "{team.name}" '
                            'and reserved a slot awaiting coordinator confirmation.'
                        )
                    }
                )
            existing_req.opportunity = opportunity
            existing_req.faculty_note = cleaned_note or existing_req.faculty_note
            existing_req.save(update_fields=['opportunity', 'faculty_note'])
            sup_request = existing_req
        else:
            existing_req.opportunity = opportunity
            existing_req.status = (
                SupervisionRequest.Status.PENDING_FACULTY
                if self_confirm
                else SupervisionRequest.Status.FACULTY_ACCEPTED
            )
            existing_req.faculty_note = cleaned_note or existing_req.faculty_note
            existing_req.responded_at = now
            existing_req.save(
                update_fields=['opportunity', 'status', 'faculty_note', 'responded_at']
            )
            sup_request = existing_req
    else:
        sup_request = SupervisionRequest.objects.create(
            project=project,
            faculty=faculty,
            opportunity=opportunity,
            requested_by=application.applicant_student.user,
            pitch_message=application.cover_message,
            status=(
                SupervisionRequest.Status.PENDING_FACULTY
                if self_confirm
                else SupervisionRequest.Status.FACULTY_ACCEPTED
            ),
            faculty_note=cleaned_note,
            responded_at=now,
        )

    application.team = team
    application.status = ApplicationStatus.ACCEPTED
    application.reviewer_note = cleaned_note
    application.reviewed_by = acting_user
    application.reviewed_at = now
    application.save(
        update_fields=[
            'team',
            'status',
            'reviewer_note',
            'reviewed_by',
            'reviewed_at',
            'updated_at',
        ]
    )

    if self_confirm:
        _finalize_supervision_confirmation(
            project=project,
            faculty=faculty,
            req=sup_request,
            confirming_user=acting_user,
            note=cleaned_note,
            now=now,
        )
        return application, project, sup_request

    team_users = [
        m.student.user
        for m in TeamMembership.objects.select_related('student__user').filter(
            team=team,
            is_active=True,
        )
    ]
    _notify_users_on_commit(
        recipients=team_users,
        actor=acting_user,
        notification_type=NotificationType.APPLICATION_ACCEPTED,
        title=f'Supervision Accepted: {project.title}',
        message=(
            f'{acting_user.full_name} accepted {application.applicant_student.user.full_name}\'s '
            f'application for "{opportunity.title}". Your team project is reserved and awaiting '
            'coordinator/admin confirmation.'
        ),
        link='/dashboard/student',
    )
    _notify_approval_needed_on_commit(
        project=project,
        faculty=faculty,
        actor=acting_user,
        source_label='via research opportunity application',
    )
    return application, project, sup_request
