from decimal import Decimal, ROUND_HALF_UP

from django.db import transaction
from django.http import Http404
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.accounts.models import FacultyProfile, NotificationType, User, UserRole
from apps.teams.models import (
    TeamMembership,
    normalize_department_display,
    normalize_department_key,
)

from .models import (
    AcademicTerm,
    DefensePanelMember,
    DefenseSession,
    Evaluation,
    EvaluationScore,
    MilestoneFeedback,
    MilestoneTemplate,
    Project,
    ProjectMilestone,
    Rubric,
    RubricCriterion,
    SupervisionAssignment,
)
from .services import (
    _notify_users_on_commit,
    get_department_coordinators,
    require_coordinator_for_department,
    require_coordinator_or_admin_scope,
    transition_project,
)
from .submission_services import user_can_access_project_submissions

TWO_PLACES = Decimal('0.01')

LETTER_GRADE_SCALE: list[tuple[Decimal, str, Decimal]] = [
    (Decimal('80.00'), 'A+', Decimal('4.00')),
    (Decimal('75.00'), 'A', Decimal('3.75')),
    (Decimal('70.00'), 'A-', Decimal('3.50')),
    (Decimal('65.00'), 'B+', Decimal('3.25')),
    (Decimal('60.00'), 'B', Decimal('3.00')),
    (Decimal('55.00'), 'B-', Decimal('2.75')),
    (Decimal('50.00'), 'C+', Decimal('2.50')),
    (Decimal('45.00'), 'C', Decimal('2.25')),
    (Decimal('40.00'), 'D', Decimal('2.00')),
    (Decimal('0.00'), 'F', Decimal('0.00')),
]

DEFAULT_MILESTONE_RUBRIC_CRITERIA: list[dict] = [
    {
        'order': 1,
        'title': 'Problem Clarity & Scope',
        'description': 'Alignment with objectives, clearly articulated requirements, and feasibility.',
        'weight_percentage': Decimal('25.00'),
        'max_score': Decimal('10.00'),
        'scoring_scope': RubricCriterion.ScoringScope.TEAM,
    },
    {
        'order': 2,
        'title': 'Technical Methodology & Rigor',
        'description': 'Soundness of design decisions, analytical depth, and citation/benchmark quality.',
        'weight_percentage': Decimal('35.00'),
        'max_score': Decimal('10.00'),
        'scoring_scope': RubricCriterion.ScoringScope.TEAM,
    },
    {
        'order': 3,
        'title': 'Implementation & Documentation Quality',
        'description': 'Clarity, reproducibility, artifact completeness, and writing standards.',
        'weight_percentage': Decimal('25.00'),
        'max_score': Decimal('10.00'),
        'scoring_scope': RubricCriterion.ScoringScope.TEAM,
    },
    {
        'order': 4,
        'title': 'Individual Contribution & Ownership',
        'description': 'Demonstrated mastery and deliverable ownership by each student member.',
        'weight_percentage': Decimal('15.00'),
        'max_score': Decimal('10.00'),
        'scoring_scope': RubricCriterion.ScoringScope.INDIVIDUAL,
    },
]

DEFAULT_FINAL_DEFENSE_RUBRIC_CRITERIA: list[dict] = [
    {
        'order': 1,
        'title': 'Thesis / System Quality & Innovation',
        'description': 'Originality, architectural completeness, and final validation evidence.',
        'weight_percentage': Decimal('30.00'),
        'max_score': Decimal('10.00'),
        'scoring_scope': RubricCriterion.ScoringScope.TEAM,
    },
    {
        'order': 2,
        'title': 'Live Demonstration & Technical Depth',
        'description': 'Working prototype execution, reliability, and edge-case handling.',
        'weight_percentage': Decimal('30.00'),
        'max_score': Decimal('10.00'),
        'scoring_scope': RubricCriterion.ScoringScope.TEAM,
    },
    {
        'order': 3,
        'title': 'Presentation Clarity & Visual Aids',
        'description': 'Individual communication clarity, timing, and slide craftsmanship.',
        'weight_percentage': Decimal('15.00'),
        'max_score': Decimal('10.00'),
        'scoring_scope': RubricCriterion.ScoringScope.INDIVIDUAL,
    },
    {
        'order': 4,
        'title': 'Individual Q&A & Defense Mastery',
        'description': 'Direct responses to panelist questioning demonstrating personal expertise.',
        'weight_percentage': Decimal('25.00'),
        'max_score': Decimal('10.00'),
        'scoring_scope': RubricCriterion.ScoringScope.INDIVIDUAL,
    },
]


def _quantize(value: Decimal) -> Decimal:
    return value.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


def map_percentage_to_grade(percentage: Decimal) -> tuple[str, Decimal]:
    """Map a percentage score (0..100) to TPMS university letter grade & GPA."""
    rounded = _quantize(percentage)
    for threshold, letter, gpa in LETTER_GRADE_SCALE:
        if rounded >= threshold:
            return letter, gpa
    return 'F', Decimal('0.00')


@transaction.atomic
def reply_to_milestone_feedback(
    *,
    project_id: int,
    milestone_id: int,
    acting_user: User,
    comment: str,
    parent_id: int | None = None,
) -> tuple[MilestoneFeedback, ProjectMilestone, Project]:
    """
    Allow any authorized project participant (team member, assigned supervisor,
    department coordinator, or Admin) to post an inline REPLY in the feedback thread.
    Students can strictly post REPLY only.
    """
    if not acting_user or not acting_user.is_authenticated or not acting_user.is_active:
        raise PermissionDenied('Authentication required.')

    project = (
        Project.objects.select_related('team', 'academic_term')
        .filter(pk=project_id)
        .first()
    )
    if project is None:
        raise Http404('Project not found.')

    if not user_can_access_project_submissions(acting_user, project):
        raise PermissionDenied('You do not have permission to reply to this project thread.')

    cleaned_comment = (comment or '').strip()
    if not cleaned_comment:
        raise ValidationError({'comment': 'Reply message cannot be empty.'})

    milestone = ProjectMilestone.objects.filter(pk=milestone_id, project=project).first()
    if milestone is None:
        raise Http404('Project milestone not found.')

    parent_obj: MilestoneFeedback | None = None
    if parent_id is not None:
        parent_obj = MilestoneFeedback.objects.filter(
            pk=parent_id,
            milestone=milestone,
        ).first()
        if parent_obj is None:
            raise ValidationError(
                {'parent_id': 'Target feedback comment does not belong to this milestone.'}
            )

    reply = MilestoneFeedback.objects.create(
        milestone=milestone,
        parent=parent_obj,
        document_version=parent_obj.document_version if parent_obj else None,
        author=acting_user,
        action=MilestoneFeedback.Action.REPLY,
        comment=cleaned_comment,
    )

    assignment = (
        SupervisionAssignment.objects.select_related('faculty__user')
        .filter(project=project, is_active=True)
        .first()
    )
    team_users = [
        m.student.user
        for m in TeamMembership.objects.select_related('student__user').filter(
            team=project.team,
            is_active=True,
        )
    ]

    if acting_user.role == UserRole.STUDENT:
        if assignment is not None:
            _notify_users_on_commit(
                recipients=[assignment.faculty.user],
                actor=acting_user,
                notification_type=NotificationType.MILESTONE_FEEDBACK_REPLY,
                title=f'Student Reply: {milestone.title}',
                message=(
                    f'{acting_user.full_name} ({project.team.name}) replied on '
                    f'"{milestone.title}": {cleaned_comment}'
                ),
                link=f'/projects/{project.pk}/submissions',
            )
        teammates = [u for u in team_users if u.pk != acting_user.pk]
        if teammates:
            _notify_users_on_commit(
                recipients=teammates,
                actor=acting_user,
                notification_type=NotificationType.MILESTONE_FEEDBACK_REPLY,
                title=f'Team Reply: {milestone.title}',
                message=f'{acting_user.full_name} replied on "{milestone.title}": {cleaned_comment}',
                link='/submissions',
            )
    else:
        _notify_users_on_commit(
            recipients=team_users,
            actor=acting_user,
            notification_type=NotificationType.MILESTONE_FEEDBACK_REPLY,
            title=f'Feedback Reply: {milestone.title}',
            message=f'{acting_user.full_name} replied on "{milestone.title}": {cleaned_comment}',
            link='/submissions',
        )

    return reply, milestone, project


def _validate_and_clean_criteria(raw_criteria: list[dict]) -> list[dict]:
    if not raw_criteria:
        raise ValidationError({'criteria': 'At least one rubric criterion is required.'})

    cleaned_list: list[dict] = []
    total_weight = Decimal('0.00')
    for idx, item in enumerate(raw_criteria, start=1):
        title = ' '.join((item.get('title') or '').strip().split())
        if not title:
            raise ValidationError({'criteria': f'Criterion #{idx} title is required.'})

        try:
            weight = Decimal(str(item.get('weight_percentage')))
        except Exception as exc:
            raise ValidationError({'criteria': f'Criterion "{title}" has an invalid weight.'}) from exc
        if weight <= 0 or weight > Decimal('100.00'):
            raise ValidationError(
                {'criteria': f'Criterion "{title}" weight must be greater than 0 and at most 100.'}
            )

        try:
            max_score = Decimal(str(item.get('max_score', '10.00')))
        except Exception as exc:
            raise ValidationError({'criteria': f'Criterion "{title}" has an invalid max score.'}) from exc
        if max_score <= 0:
            raise ValidationError({'criteria': f'Criterion "{title}" max score must be greater than 0.'})

        scope = (item.get('scoring_scope') or RubricCriterion.ScoringScope.TEAM).strip().upper()
        if scope not in (RubricCriterion.ScoringScope.TEAM, RubricCriterion.ScoringScope.INDIVIDUAL):
            raise ValidationError({'criteria': f'Criterion "{title}" scoring scope must be TEAM or INDIVIDUAL.'})

        order = int(item.get('order') or idx)
        if order < 1:
            order = idx

        total_weight += weight
        cleaned_list.append(
            {
                'id': item.get('id'),
                'title': title[:160],
                'description': (item.get('description') or '').strip(),
                'weight_percentage': _quantize(weight),
                'max_score': _quantize(max_score),
                'scoring_scope': scope,
                'order': order,
            }
        )

    if _quantize(total_weight) != Decimal('100.00'):
        raise ValidationError(
            {
                'criteria': (
                    f'Rubric criteria weights must sum to exactly 100.00% (currently {_quantize(total_weight)}%).'
                )
            }
        )
    return cleaned_list


@transaction.atomic
def create_or_update_rubric(
    *,
    acting_user: User,
    rubric_id: int | None = None,
    data: dict,
    partial: bool = False,
) -> Rubric:
    """Create or update a Rubric with nested criteria summing to 100.00%."""
    authorized_dept, coord_dept_key = require_coordinator_or_admin_scope(acting_user)

    if rubric_id is None:
        raw_dept = normalize_department_display(data.get('department'))
        if coord_dept_key is not None:
            if raw_dept and normalize_department_key(raw_dept) != coord_dept_key:
                raise PermissionDenied(
                    f'Coordinators can only create rubrics for {authorized_dept}.'
                )
            target_dept = authorized_dept
        else:
            if not raw_dept:
                raise ValidationError({'department': 'Department is required.'})
            target_dept = raw_dept

        term_id = data.get('academic_term_id')
        term = (
            AcademicTerm.objects.filter(pk=term_id).first()
            if term_id is not None
            else AcademicTerm.get_active_term()
        )
        if term is None:
            raise ValidationError({'academic_term_id': 'Valid academic term is required.'})

        name = ' '.join((data.get('name') or '').strip().split())
        if not name:
            raise ValidationError({'name': 'Rubric name is required.'})

        rubric_type = (data.get('rubric_type') or Rubric.RubricType.MILESTONE).strip().upper()
        if rubric_type not in (Rubric.RubricType.MILESTONE, Rubric.RubricType.FINAL_DEFENSE):
            raise ValidationError({'rubric_type': 'Rubric type must be MILESTONE or FINAL_DEFENSE.'})

        milestone_tpl = None
        tpl_id = data.get('milestone_template_id')
        if tpl_id is not None:
            milestone_tpl = MilestoneTemplate.objects.filter(pk=tpl_id).first()
            if milestone_tpl is None:
                raise ValidationError({'milestone_template_id': 'Milestone template not found.'})

        cleaned_criteria = _validate_and_clean_criteria(data.get('criteria') or [])
        rubric = Rubric.objects.create(
            department=target_dept,
            academic_term=term,
            name=name[:160],
            description=(data.get('description') or '').strip(),
            rubric_type=rubric_type,
            milestone_template=milestone_tpl,
            is_active=bool(data.get('is_active', True)),
            created_by=acting_user,
        )
        for item in cleaned_criteria:
            RubricCriterion.objects.create(
                rubric=rubric,
                title=item['title'],
                description=item['description'],
                weight_percentage=item['weight_percentage'],
                max_score=item['max_score'],
                scoring_scope=item['scoring_scope'],
                order=item['order'],
            )
        return rubric

    rubric = Rubric.objects.select_for_update().filter(pk=rubric_id).first()
    if rubric is None:
        raise Http404('Rubric not found.')

    if coord_dept_key is not None and rubric.normalized_department != coord_dept_key:
        raise PermissionDenied(
            f'Coordinators can only modify rubrics within {authorized_dept}.'
        )

    if 'department' in data:
        new_dept = normalize_department_display(data.get('department'))
        if not new_dept:
            raise ValidationError({'department': 'Department cannot be empty.'})
        if coord_dept_key is not None and normalize_department_key(new_dept) != coord_dept_key:
            raise PermissionDenied(
                f'Coordinators can only assign rubrics to {authorized_dept}.'
            )
        rubric.department = new_dept

    if 'academic_term_id' in data and data['academic_term_id'] is not None:
        term = AcademicTerm.objects.filter(pk=data['academic_term_id']).first()
        if term is None:
            raise ValidationError({'academic_term_id': 'Academic term not found.'})
        rubric.academic_term = term

    if 'name' in data:
        cleaned_name = ' '.join((data.get('name') or '').strip().split())
        if not cleaned_name:
            raise ValidationError({'name': 'Rubric name is required.'})
        rubric.name = cleaned_name[:160]

    if 'description' in data:
        rubric.description = (data.get('description') or '').strip()

    if 'rubric_type' in data:
        rt = (data.get('rubric_type') or '').strip().upper()
        if rt not in (Rubric.RubricType.MILESTONE, Rubric.RubricType.FINAL_DEFENSE):
            raise ValidationError({'rubric_type': 'Rubric type must be MILESTONE or FINAL_DEFENSE.'})
        rubric.rubric_type = rt

    if 'milestone_template_id' in data:
        tpl_id = data.get('milestone_template_id')
        if tpl_id is None:
            rubric.milestone_template = None
        else:
            tpl = MilestoneTemplate.objects.filter(pk=tpl_id).first()
            if tpl is None:
                raise ValidationError({'milestone_template_id': 'Milestone template not found.'})
            rubric.milestone_template = tpl

    if 'is_active' in data:
        rubric.is_active = bool(data['is_active'])

    if 'criteria' in data or not partial:
        cleaned_criteria = _validate_and_clean_criteria(data.get('criteria') or [])
        existing_by_id = {c.pk: c for c in rubric.criteria.all()}
        kept_ids: set[int] = set()
        for item in cleaned_criteria:
            cid = item.get('id')
            if cid and cid in existing_by_id:
                crit = existing_by_id[cid]
                crit.title = item['title']
                crit.description = item['description']
                crit.weight_percentage = item['weight_percentage']
                crit.max_score = item['max_score']
                crit.scoring_scope = item['scoring_scope']
                crit.order = item['order']
                crit.save()
                kept_ids.add(crit.pk)
            else:
                crit = RubricCriterion.objects.create(
                    rubric=rubric,
                    title=item['title'],
                    description=item['description'],
                    weight_percentage=item['weight_percentage'],
                    max_score=item['max_score'],
                    scoring_scope=item['scoring_scope'],
                    order=item['order'],
                )
                kept_ids.add(crit.pk)

        to_delete = [c for cid, c in existing_by_id.items() if cid not in kept_ids]
        for old_crit in to_delete:
            if EvaluationScore.objects.filter(criterion=old_crit).exists():
                raise ValidationError(
                    {
                        'criteria': (
                            f'Criterion "{old_crit.title}" has existing submitted grades and cannot be deleted. '
                            'Create a new rubric version instead.'
                        )
                    }
                )
            old_crit.delete()

    rubric.save()
    return rubric


def ensure_default_rubrics_for_department(
    department: str,
    academic_term: AcademicTerm,
    *,
    created_by: User | None = None,
) -> list[Rubric]:
    """Ensure default Milestone and Final Defense rubrics exist for (department, academic_term)."""
    dept_display = normalize_department_display(department)
    if not dept_display:
        return []
    dept_key = normalize_department_key(dept_display)
    created: list[Rubric] = []

    if not Rubric.objects.filter(
        normalized_department=dept_key,
        academic_term=academic_term,
        rubric_type=Rubric.RubricType.MILESTONE,
    ).exists():
        ms_rubric = Rubric.objects.create(
            department=dept_display,
            academic_term=academic_term,
            name=f'{dept_display} Standard Milestone Rubric',
            description='Weighted milestone evaluation criteria covering team artifacts and individual ownership.',
            rubric_type=Rubric.RubricType.MILESTONE,
            is_active=True,
            created_by=created_by,
        )
        for item in DEFAULT_MILESTONE_RUBRIC_CRITERIA:
            RubricCriterion.objects.create(rubric=ms_rubric, **item)
        created.append(ms_rubric)

    if not Rubric.objects.filter(
        normalized_department=dept_key,
        academic_term=academic_term,
        rubric_type=Rubric.RubricType.FINAL_DEFENSE,
    ).exists():
        def_rubric = Rubric.objects.create(
            department=dept_display,
            academic_term=academic_term,
            name=f'{dept_display} Final Defense Rubric',
            description='Final capstone/thesis panel rubric combining team demo quality and individual Q&A mastery.',
            rubric_type=Rubric.RubricType.FINAL_DEFENSE,
            is_active=True,
            created_by=created_by,
        )
        for item in DEFAULT_FINAL_DEFENSE_RUBRIC_CRITERIA:
            RubricCriterion.objects.create(rubric=def_rubric, **item)
        created.append(def_rubric)

    return created


def compute_evaluation_student_scores(
    evaluation: Evaluation,
    team_members: list[TeamMembership] | None = None,
) -> dict[int, Decimal]:
    """Return mapping `{student_user_id: percentage_out_of_100}` for a single Evaluation."""
    members = (
        team_members
        if team_members is not None
        else list(
            TeamMembership.objects.select_related('student__user')
            .filter(team=evaluation.project.team, is_active=True)
            .order_by('role', 'joined_at', 'id')
        )
    )
    criteria = list(evaluation.rubric.criteria.all().order_by('order', 'id'))
    scores = list(evaluation.scores.all())

    team_score_by_crit: dict[int, EvaluationScore] = {}
    indiv_score_by_key: dict[tuple[int, int], EvaluationScore] = {}
    for s in scores:
        if s.student_id is None:
            team_score_by_crit[s.criterion_id] = s
        else:
            indiv_score_by_key[(s.criterion_id, s.student_id)] = s

    results: dict[int, Decimal] = {}
    for m in members:
        student_uid = m.student.user_id
        total_pct = Decimal('0.00')
        for crit in criteria:
            score_obj = (
                team_score_by_crit.get(crit.pk)
                if crit.scoring_scope == RubricCriterion.ScoringScope.TEAM
                else indiv_score_by_key.get((crit.pk, student_uid))
            )
            if score_obj is not None and crit.max_score > 0:
                total_pct += (score_obj.score / crit.max_score) * crit.weight_percentage
        results[student_uid] = _quantize(total_pct)
    return results


def _upsert_evaluation_scores(
    *,
    evaluation: Evaluation,
    rubric: Rubric,
    project: Project,
    raw_scores: list[dict],
) -> None:
    criteria = list(rubric.criteria.all().order_by('order', 'id'))
    if not criteria:
        raise ValidationError({'rubric_id': 'Selected rubric has no grading criteria.'})

    active_memberships = list(
        TeamMembership.objects.select_related('student__user').filter(
            team=project.team,
            is_active=True,
        )
    )
    active_student_user_ids = {m.student.user_id for m in active_memberships}

    submitted_map: dict[tuple[int, int | None], dict] = {}
    for entry in raw_scores:
        crit_id = entry.get('criterion_id')
        raw_sid = entry.get('student_id')
        sid = int(raw_sid) if raw_sid is not None else None
        key = (int(crit_id), sid)
        if key in submitted_map:
            raise ValidationError({'scores': 'Duplicate score entry for the same criterion and student.'})
        submitted_map[key] = entry

    validated_rows: list[EvaluationScore] = []
    for crit in criteria:
        if crit.scoring_scope == RubricCriterion.ScoringScope.TEAM:
            entry = submitted_map.pop((crit.pk, None), None)
            if entry is None:
                raise ValidationError(
                    {'scores': f'Team score is required for criterion "{crit.title}".'}
                )
            score_val = Decimal(str(entry['score']))
            if score_val < 0 or score_val > crit.max_score:
                raise ValidationError(
                    {
                        'scores': (
                            f'Score for "{crit.title}" must be between 0 and {crit.max_score}.'
                        )
                    }
                )
            validated_rows.append(
                EvaluationScore(
                    evaluation=evaluation,
                    criterion=crit,
                    student=None,
                    score=_quantize(score_val),
                    comment=(entry.get('comment') or '').strip(),
                )
            )
        else:
            for uid in sorted(active_student_user_ids):
                entry = submitted_map.pop((crit.pk, uid), None)
                if entry is None:
                    raise ValidationError(
                        {
                            'scores': (
                                f'Individual score for each active team member is required for "{crit.title}".'
                            )
                        }
                    )
                score_val = Decimal(str(entry['score']))
                if score_val < 0 or score_val > crit.max_score:
                    raise ValidationError(
                        {
                            'scores': (
                                f'Individual score for "{crit.title}" must be between 0 and {crit.max_score}.'
                            )
                        }
                    )
                validated_rows.append(
                    EvaluationScore(
                        evaluation=evaluation,
                        criterion=crit,
                        student_id=uid,
                        score=_quantize(score_val),
                        comment=(entry.get('comment') or '').strip(),
                    )
                )

    if submitted_map:
        raise ValidationError(
            {'scores': 'Scores contain unknown criteria or non-team student references.'}
        )

    evaluation.scores.all().delete()
    EvaluationScore.objects.bulk_create(validated_rows)


@transaction.atomic
def submit_milestone_evaluation(
    *,
    project_id: int,
    milestone_id: int,
    acting_user: User,
    rubric_id: int,
    overall_comments: str = '',
    raw_scores: list[dict],
) -> tuple[Evaluation, ProjectMilestone, Project]:
    """Supervisor, scoped Coordinator, or Admin records rubric marks for a ProjectMilestone."""
    if not acting_user or not acting_user.is_authenticated or not acting_user.is_active:
        raise PermissionDenied('Authentication required.')

    project = (
        Project.objects.select_related('team', 'academic_term')
        .filter(pk=project_id)
        .first()
    )
    if project is None:
        raise Http404('Project not found.')

    allowed = False
    if acting_user.role == UserRole.ADMIN:
        allowed = True
    elif acting_user.role == UserRole.COORDINATOR:
        require_coordinator_for_department(acting_user, project=project)
        allowed = True
    elif acting_user.role == UserRole.FACULTY:
        faculty = FacultyProfile.objects.filter(user=acting_user).first()
        if faculty is not None:
            allowed = SupervisionAssignment.objects.filter(
                project=project,
                faculty=faculty,
                is_active=True,
            ).exists()

    if not allowed:
        raise PermissionDenied(
            'Only the assigned supervisor, department coordinator, or administrator can grade milestones.'
        )

    milestone = ProjectMilestone.objects.filter(pk=milestone_id, project=project).first()
    if milestone is None:
        raise Http404('Project milestone not found.')

    rubric = (
        Rubric.objects.prefetch_related('criteria')
        .filter(pk=rubric_id, rubric_type=Rubric.RubricType.MILESTONE)
        .first()
    )
    if rubric is None:
        raise ValidationError({'rubric_id': 'Valid MILESTONE rubric is required.'})

    evaluation, _created = Evaluation.objects.update_or_create(
        milestone=milestone,
        evaluator=acting_user,
        defaults={
            'project': project,
            'rubric': rubric,
            'overall_comments': (overall_comments or '').strip(),
            'is_finalized': True,
        },
    )
    _upsert_evaluation_scores(
        evaluation=evaluation,
        rubric=rubric,
        project=project,
        raw_scores=raw_scores,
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
        notification_type=NotificationType.MILESTONE_GRADED,
        title=f'Milestone Graded: {milestone.title}',
        message=(
            f'{acting_user.full_name} recorded rubric grades for "{milestone.title}" '
            f'({rubric.name}).'
        ),
        link='/submissions',
    )
    return evaluation, milestone, project


def _validate_panel_assignments(raw_members: list[dict]) -> list[tuple[User, str]]:
    if not raw_members:
        raise ValidationError({'panel_members': 'Assign at least one defense panel member.'})

    seen_ids: set[int] = set()
    user_ids = []
    for item in raw_members:
        uid = int(item['evaluator_id'])
        if uid in seen_ids:
            raise ValidationError({'panel_members': 'Duplicate evaluator assigned to panel.'})
        seen_ids.add(uid)
        user_ids.append(uid)

    users_by_id = User.objects.in_bulk(user_ids)
    validated: list[tuple[User, str]] = []
    for item in raw_members:
        uid = int(item['evaluator_id'])
        user_obj = users_by_id.get(uid)
        if user_obj is None or not user_obj.is_active:
            raise ValidationError({'panel_members': f'Evaluator user #{uid} is invalid or inactive.'})
        if user_obj.role not in (UserRole.DEFENSE_PANEL, UserRole.FACULTY):
            raise ValidationError(
                {
                    'panel_members': (
                        f'{user_obj.full_name or user_obj.email} must have FACULTY or DEFENSE_PANEL role.'
                    )
                }
            )
        role = (item.get('panel_role') or DefensePanelMember.PanelRole.MEMBER).strip().upper()
        if role not in (
            DefensePanelMember.PanelRole.CHAIR,
            DefensePanelMember.PanelRole.MEMBER,
            DefensePanelMember.PanelRole.EXTERNAL,
        ):
            raise ValidationError({'panel_members': f'Invalid panel role "{role}".'})
        validated.append((user_obj, role))
    return validated


def _require_defense_management_scope(acting_user: User, project: Project) -> None:
    """
    Ensure acting_user may schedule or modify a defense for `project`:
    - ADMIN (any department)
    - COORDINATOR (own department)
    - FACULTY with an active SupervisionAssignment on `project`
    """
    if not acting_user or not acting_user.is_authenticated or not acting_user.is_active:
        raise PermissionDenied('Authentication required.')

    if acting_user.role == UserRole.ADMIN:
        return

    if acting_user.role == UserRole.COORDINATOR:
        authorized_dept, coord_dept_key = require_coordinator_for_department(acting_user)
        if project.normalized_department != coord_dept_key:
            raise PermissionDenied(
                f'Coordinators can only manage defense sessions within {authorized_dept}.'
            )
        return

    if acting_user.role == UserRole.FACULTY:
        is_supervisor = SupervisionAssignment.objects.filter(
            project=project,
            faculty__user=acting_user,
            is_active=True,
        ).exists()
        if is_supervisor:
            return
        raise PermissionDenied(
            'Only the assigned supervisor, department coordinator, or administrator can schedule or modify defenses for this project.'
        )

    raise PermissionDenied(
        'Administrator, department coordinator, or assigned supervisor access is required.'
    )


@transaction.atomic
def schedule_defense_session(
    *,
    acting_user: User,
    project_id: int,
    rubric_id: int | None = None,
    scheduled_at,
    location_or_link: str,
    notes: str = '',
    defense_weight_percentage: Decimal = Decimal('40.00'),
    panel_members: list[dict],
) -> DefenseSession:
    """
    Schedule final defense for a FINAL_SUBMITTED project.
    Allowed for Admin, scoped Coordinator, or active Faculty supervisor.
    """
    if not acting_user or not acting_user.is_authenticated or not acting_user.is_active:
        raise PermissionDenied('Authentication required.')
    if acting_user.role not in (UserRole.ADMIN, UserRole.COORDINATOR, UserRole.FACULTY):
        raise PermissionDenied(
            'Administrator, department coordinator, or assigned supervisor access is required.'
        )
    if acting_user.role == UserRole.COORDINATOR:
        require_coordinator_for_department(acting_user)

    project = (
        Project.objects.select_for_update()
        .select_related('team', 'academic_term')
        .filter(pk=project_id)
        .first()
    )
    if project is None:
        raise ValidationError({'project_id': 'Project not found.'})

    _require_defense_management_scope(acting_user, project)

    if project.status != Project.Status.FINAL_SUBMITTED:
        raise ValidationError(
            {
                'project_id': (
                    f'Project must be in Final Submitted status before scheduling a defense (currently {project.get_status_display()}).'
                )
            }
        )

    if (
        DefenseSession.objects.filter(project=project)
        .exclude(status=DefenseSession.Status.CANCELLED)
        .exists()
    ):
        raise ValidationError({'project_id': 'This project already has an active defense session.'})

    if rubric_id is None:
        ensure_default_rubrics_for_department(
            project.department,
            project.academic_term,
            created_by=acting_user,
        )
        rubric = (
            Rubric.objects.filter(
                normalized_department=project.normalized_department,
                academic_term=project.academic_term,
                rubric_type=Rubric.RubricType.FINAL_DEFENSE,
                is_active=True,
            )
            .order_by('id')
            .first()
        )
        if rubric is None:
            rubric = (
                Rubric.objects.filter(
                    normalized_department=project.normalized_department,
                    rubric_type=Rubric.RubricType.FINAL_DEFENSE,
                    is_active=True,
                )
                .order_by('-academic_term__is_active', 'id')
                .first()
            )
        if rubric is None:
            raise ValidationError({'rubric_id': 'Valid FINAL_DEFENSE rubric is required.'})
    else:
        rubric = Rubric.objects.filter(
            pk=rubric_id,
            rubric_type=Rubric.RubricType.FINAL_DEFENSE,
        ).first()
        if rubric is None:
            raise ValidationError({'rubric_id': 'Valid FINAL_DEFENSE rubric is required.'})
        if not rubric.is_active:
            raise ValidationError({'rubric_id': 'Selected rubric is currently inactive.'})

    cleaned_location = ' '.join((location_or_link or '').strip().split())
    if not cleaned_location:
        raise ValidationError({'location_or_link': 'Room number or online meeting link is required.'})

    weight = Decimal(str(defense_weight_percentage))
    if weight < 0 or weight > Decimal('100.00'):
        raise ValidationError({'defense_weight_percentage': 'Weight must be between 0 and 100.'})

    validated_panel = _validate_panel_assignments(panel_members)

    session = DefenseSession.objects.create(
        project=project,
        rubric=rubric,
        scheduled_at=scheduled_at,
        location_or_link=cleaned_location[:255],
        notes=(notes or '').strip(),
        defense_weight_percentage=_quantize(weight),
        status=DefenseSession.Status.SCHEDULED,
        scheduled_by=acting_user,
    )
    for eval_user, panel_role in validated_panel:
        DefensePanelMember.objects.create(
            defense_session=session,
            evaluator=eval_user,
            panel_role=panel_role,
        )

    transition_project(project, Project.Status.DEFENSE_SCHEDULED)

    team_users = [
        m.student.user
        for m in TeamMembership.objects.select_related('student__user').filter(
            team=project.team,
            is_active=True,
        )
    ]
    panel_users = [u for u, _ in validated_panel]
    panel_id_set = {u.pk for u in panel_users}

    when_label = timezone.localtime(session.scheduled_at).strftime('%b %d, %Y %I:%M %p')
    _notify_users_on_commit(
        recipients=team_users,
        actor=acting_user,
        notification_type=NotificationType.DEFENSE_SCHEDULED,
        title=f'Defense Scheduled: {project.title}',
        message=(
            f'Your final defense is scheduled for {when_label} at {session.location_or_link}.'
        ),
        link='/defense-schedule',
    )
    _notify_users_on_commit(
        recipients=panel_users,
        actor=acting_user,
        notification_type=NotificationType.DEFENSE_SCHEDULED,
        title=f'Panel Assignment: {project.title}',
        message=(
            f'You are assigned to evaluate Team "{project.team.name}" on {when_label} at {session.location_or_link}.'
        ),
        link=f'/defenses/{session.pk}/evaluate',
    )

    assignment = (
        SupervisionAssignment.objects.select_related('faculty__user')
        .filter(project=project, is_active=True)
        .first()
    )
    if (
        assignment is not None
        and assignment.faculty.user_id not in panel_id_set
        and assignment.faculty.user_id != acting_user.pk
    ):
        _notify_users_on_commit(
            recipients=[assignment.faculty.user],
            actor=acting_user,
            notification_type=NotificationType.DEFENSE_SCHEDULED,
            title=f'Supervised Team Defense Scheduled: {project.title}',
            message=(
                f'Defense for your supervised team "{project.team.name}" is scheduled for {when_label}.'
            ),
            link=f'/projects/{project.pk}/submissions',
        )

    coordinators = [
        c
        for c in get_department_coordinators(project.normalized_department)
        if c.pk != acting_user.pk
    ]
    if coordinators:
        _notify_users_on_commit(
            recipients=coordinators,
            actor=acting_user,
            notification_type=NotificationType.DEFENSE_SCHEDULED,
            title=f'Defense Scheduled ({project.department}): {project.title}',
            message=(
                f'{acting_user.full_name} scheduled final defense for Team "{project.team.name}" '
                f'on {when_label} at {session.location_or_link}.'
            ),
            link='/coordinator/defenses',
        )

    admins = list(
        User.objects.filter(is_active=True, role=UserRole.ADMIN).exclude(pk=acting_user.pk)
    )
    if admins:
        _notify_users_on_commit(
            recipients=admins,
            actor=acting_user,
            notification_type=NotificationType.DEFENSE_SCHEDULED,
            title=f'Defense Scheduled: {project.title}',
            message=(
                f'{acting_user.full_name} scheduled final defense for Team "{project.team.name}" '
                f'on {when_label} at {session.location_or_link}.'
            ),
            link='/admin/defenses',
        )

    return session


@transaction.atomic
def update_defense_session(
    *,
    acting_user: User,
    defense_id: int,
    data: dict,
) -> DefenseSession:
    """Admin, scoped Coordinator, or active supervisor updates an active defense session."""
    if not acting_user or not acting_user.is_authenticated or not acting_user.is_active:
        raise PermissionDenied('Authentication required.')
    if acting_user.role not in (UserRole.ADMIN, UserRole.COORDINATOR, UserRole.FACULTY):
        raise PermissionDenied(
            'Administrator, department coordinator, or assigned supervisor access is required.'
        )
    if acting_user.role == UserRole.COORDINATOR:
        require_coordinator_for_department(acting_user)

    session = (
        DefenseSession.objects.select_for_update()
        .select_related('project__team', 'rubric')
        .filter(pk=defense_id)
        .first()
    )
    if session is None:
        raise Http404('Defense session not found.')

    _require_defense_management_scope(acting_user, session.project)

    if session.status in (DefenseSession.Status.COMPLETED, DefenseSession.Status.CANCELLED):
        raise ValidationError(
            {'detail': f'Cannot edit a {session.get_status_display().lower()} defense session.'}
        )

    has_evals = session.evaluations.exists()

    if 'scheduled_at' in data:
        session.scheduled_at = data['scheduled_at']

    if 'location_or_link' in data:
        cleaned = ' '.join((data['location_or_link'] or '').strip().split())
        if not cleaned:
            raise ValidationError({'location_or_link': 'Room or link cannot be empty.'})
        session.location_or_link = cleaned[:255]

    if 'notes' in data:
        session.notes = (data.get('notes') or '').strip()

    if 'defense_weight_percentage' in data:
        weight = Decimal(str(data['defense_weight_percentage']))
        if weight < 0 or weight > Decimal('100.00'):
            raise ValidationError({'defense_weight_percentage': 'Weight must be between 0 and 100.'})
        session.defense_weight_percentage = _quantize(weight)

    if 'rubric_id' in data and data['rubric_id'] != session.rubric_id:
        if has_evals:
            raise ValidationError(
                {'rubric_id': 'Cannot switch rubric after panelists have already submitted evaluations.'}
            )
        rubric = Rubric.objects.filter(
            pk=data['rubric_id'],
            rubric_type=Rubric.RubricType.FINAL_DEFENSE,
        ).first()
        if rubric is None:
            raise ValidationError({'rubric_id': 'Valid FINAL_DEFENSE rubric is required.'})
        session.rubric = rubric

    if 'panel_members' in data:
        validated_panel = _validate_panel_assignments(data['panel_members'])
        new_ids = {u.pk for u, _ in validated_panel}
        existing_eval_author_ids = set(
            session.evaluations.values_list('evaluator_id', flat=True)
        )
        missing_evals = existing_eval_author_ids - new_ids
        if missing_evals:
            raise ValidationError(
                {
                    'panel_members': (
                        'Cannot remove a panelist who has already submitted an evaluation for this defense.'
                    )
                }
            )
        session.panel_members.all().delete()
        for eval_user, panel_role in validated_panel:
            DefensePanelMember.objects.create(
                defense_session=session,
                evaluator=eval_user,
                panel_role=panel_role,
            )

    session.save()
    return session


@transaction.atomic
def submit_defense_evaluation(
    *,
    defense_id: int,
    acting_user: User,
    overall_comments: str = '',
    raw_scores: list[dict],
) -> tuple[Evaluation, DefenseSession, Project]:
    """Assigned panel member records defense scores (TEAM + per-student INDIVIDUAL)."""
    if not acting_user or not acting_user.is_authenticated or not acting_user.is_active:
        raise PermissionDenied('Authentication required.')

    session = (
        DefenseSession.objects.select_for_update()
        .select_related('project__team', 'rubric')
        .filter(pk=defense_id)
        .first()
    )
    if session is None:
        raise Http404('Defense session not found.')

    if session.status in (DefenseSession.Status.COMPLETED, DefenseSession.Status.CANCELLED):
        raise ValidationError(
            {
                'detail': (
                    f'Defense evaluations are closed ({session.get_status_display()}).'
                )
            }
        )

    panel_entry = DefensePanelMember.objects.filter(
        defense_session=session,
        evaluator=acting_user,
    ).first()
    if panel_entry is None:
        raise PermissionDenied('Only assigned defense panel members can evaluate this defense.')

    project = (
        Project.objects.select_for_update()
        .select_related('team', 'academic_term')
        .get(pk=session.project_id)
    )
    rubric = Rubric.objects.prefetch_related('criteria').get(pk=session.rubric_id)

    evaluation, _created = Evaluation.objects.update_or_create(
        defense_session=session,
        evaluator=acting_user,
        defaults={
            'project': project,
            'rubric': rubric,
            'overall_comments': (overall_comments or '').strip(),
            'is_finalized': True,
        },
    )
    _upsert_evaluation_scores(
        evaluation=evaluation,
        rubric=rubric,
        project=project,
        raw_scores=raw_scores,
    )

    if session.status == DefenseSession.Status.SCHEDULED:
        session.status = DefenseSession.Status.IN_EVALUATION
        session.save(update_fields=['status', 'updated_at'])
        if project.status == Project.Status.DEFENSE_SCHEDULED:
            transition_project(project, Project.Status.DEFENSE_EVALUATION)

    panel_total = session.panel_members.count()
    submitted_total = session.evaluations.count()
    if panel_total > 0 and submitted_total >= panel_total:
        coordinators = get_department_coordinators(project.normalized_department)
        admins = list(User.objects.filter(is_active=True, role=UserRole.ADMIN))
        chairs = [
            pm.evaluator
            for pm in session.panel_members.select_related('evaluator').filter(
                panel_role=DefensePanelMember.PanelRole.CHAIR
            )
        ]
        for target_list, target_link in [
            (coordinators, '/dashboard/coordinator'),
            (admins, '/dashboard/admin'),
            (chairs, f'/defenses/{session.pk}/evaluate'),
        ]:
            _notify_users_on_commit(
                recipients=target_list,
                actor=acting_user,
                notification_type=NotificationType.DEFENSE_EVALUATED,
                title=f'All Defense Evaluations Submitted: {project.title}',
                message=(
                    f'All {panel_total} assigned panelists have submitted rubric grades for '
                    f'"{project.title}". Ready to finalize.'
                ),
                link=target_link,
            )

    return evaluation, session, project


@transaction.atomic
def finalize_defense_and_complete_project(
    *,
    defense_id: int,
    acting_user: User,
) -> tuple[DefenseSession, Project]:
    """
    Finalize defense session and transition project DEFENSE_EVALUATION -> COMPLETED.
    Permitted for scoped Coordinator, Admin, or assigned Panel Chair.
    """
    if not acting_user or not acting_user.is_authenticated or not acting_user.is_active:
        raise PermissionDenied('Authentication required.')

    session = (
        DefenseSession.objects.select_for_update()
        .select_related('project__team', 'rubric')
        .filter(pk=defense_id)
        .first()
    )
    if session is None:
        raise Http404('Defense session not found.')

    allowed = False
    if acting_user.role == UserRole.ADMIN:
        allowed = True
    elif acting_user.role == UserRole.COORDINATOR:
        require_coordinator_for_department(acting_user, project=session.project)
        allowed = True
    elif acting_user.role == UserRole.FACULTY:
        is_chair = DefensePanelMember.objects.filter(
            defense_session=session,
            evaluator=acting_user,
            panel_role=DefensePanelMember.PanelRole.CHAIR,
        ).exists()
        is_supervisor = SupervisionAssignment.objects.filter(
            project=session.project,
            faculty__user=acting_user,
            is_active=True,
        ).exists()
        allowed = is_chair or is_supervisor
    else:
        allowed = DefensePanelMember.objects.filter(
            defense_session=session,
            evaluator=acting_user,
            panel_role=DefensePanelMember.PanelRole.CHAIR,
        ).exists()

    if not allowed:
        raise PermissionDenied(
            'Only the Panel Chair, assigned supervisor, department Coordinator, or Admin can finalize this defense.'
        )

    if session.status in (DefenseSession.Status.COMPLETED, DefenseSession.Status.CANCELLED):
        raise ValidationError(
            {'detail': f'Defense session is already {session.get_status_display().lower()}.'}
        )

    if not session.evaluations.exists():
        raise ValidationError(
            {'detail': 'At least one panelist evaluation is required before finalizing.'}
        )

    project = (
        Project.objects.select_for_update()
        .select_related('team', 'academic_term')
        .get(pk=session.project_id)
    )

    if project.status == Project.Status.DEFENSE_SCHEDULED:
        transition_project(project, Project.Status.DEFENSE_EVALUATION)
    if project.status == Project.Status.DEFENSE_EVALUATION:
        transition_project(project, Project.Status.COMPLETED)
    elif project.status != Project.Status.COMPLETED:
        raise ValidationError(
            {
                'detail': (
                    f'Project status "{project.get_status_display()}" cannot be finalized cleanly.'
                )
            }
        )

    session.status = DefenseSession.Status.COMPLETED
    session.finalized_by = acting_user
    session.finalized_at = timezone.now()
    session.save(update_fields=['status', 'finalized_by', 'finalized_at', 'updated_at'])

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
        notification_type=NotificationType.DEFENSE_COMPLETED,
        title=f'Grades Published & Project Completed: {project.title}',
        message=(
            f'Your final defense has been finalized by {acting_user.full_name}. '
            'View your full rubric breakdown and semester letter grades.'
        ),
        link='/defense-schedule',
    )

    assignment = (
        SupervisionAssignment.objects.select_related('faculty__user')
        .filter(project=project, is_active=True)
        .first()
    )
    if assignment is not None:
        _notify_users_on_commit(
            recipients=[assignment.faculty.user],
            actor=acting_user,
            notification_type=NotificationType.DEFENSE_COMPLETED,
            title=f'Supervised Project Completed: {project.title}',
            message=(
                f'Team "{project.team.name}" completed their defense and final grades are published.'
            ),
            link=f'/projects/{project.pk}/submissions',
        )

    return session, project


def _serialize_criterion_breakdown(
    rubric: Rubric,
    evaluations: list[Evaluation],
    members: list[TeamMembership],
) -> list[dict]:
    criteria = list(rubric.criteria.all().order_by('order', 'id'))
    rows: list[dict] = []
    for crit in criteria:
        if crit.scoring_scope == RubricCriterion.ScoringScope.TEAM:
            vals = []
            comments = []
            for ev in evaluations:
                match = next(
                    (s for s in ev.scores.all() if s.criterion_id == crit.pk and s.student_id is None),
                    None,
                )
                if match is not None:
                    vals.append(match.score)
                    if match.comment:
                        comments.append(
                            {
                                'evaluator_name': ev.evaluator.full_name or ev.evaluator.email,
                                'comment': match.comment,
                            }
                        )
            avg_score = _quantize(sum(vals, Decimal('0.00')) / Decimal(len(vals))) if vals else None
            rows.append(
                {
                    'criterion_id': crit.pk,
                    'title': crit.title,
                    'scoring_scope': crit.scoring_scope,
                    'weight_percentage': f'{crit.weight_percentage:.2f}',
                    'max_score': f'{crit.max_score:.2f}',
                    'average_team_score': f'{avg_score:.2f}' if avg_score is not None else None,
                    'comments': comments,
                    'student_scores': [],
                }
            )
        else:
            student_rows = []
            for m in members:
                uid = m.student.user_id
                vals = []
                comments = []
                for ev in evaluations:
                    match = next(
                        (s for s in ev.scores.all() if s.criterion_id == crit.pk and s.student_id == uid),
                        None,
                    )
                    if match is not None:
                        vals.append(match.score)
                        if match.comment:
                            comments.append(
                                {
                                    'evaluator_name': ev.evaluator.full_name or ev.evaluator.email,
                                    'comment': match.comment,
                                }
                            )
                avg_score = (
                    _quantize(sum(vals, Decimal('0.00')) / Decimal(len(vals))) if vals else None
                )
                student_rows.append(
                    {
                        'student_user_id': uid,
                        'full_name': m.student.user.full_name or m.student.user.email,
                        'student_id': m.student.student_id,
                        'average_score': f'{avg_score:.2f}' if avg_score is not None else None,
                        'comments': comments,
                    }
                )
            rows.append(
                {
                    'criterion_id': crit.pk,
                    'title': crit.title,
                    'scoring_scope': crit.scoring_scope,
                    'weight_percentage': f'{crit.weight_percentage:.2f}',
                    'max_score': f'{crit.max_score:.2f}',
                    'average_team_score': None,
                    'comments': [],
                    'student_scores': student_rows,
                }
            )
    return rows


def compute_project_grade_summary(project: Project) -> dict:
    """
    Compute full milestone evaluations, averaged multi-panel defense evaluations,
    weighted semester grade distribution, and per-student letter grades/GPA.
    """
    members = list(
        TeamMembership.objects.select_related('student__user')
        .filter(team=project.team, is_active=True)
        .order_by('role', 'joined_at', 'id')
    )
    milestones = list(
        project.milestones.select_related('template')
        .prefetch_related(
            'evaluations__evaluator',
            'evaluations__rubric__criteria',
            'evaluations__scores',
        )
        .order_by('order', 'id')
    )
    defense_session = (
        DefenseSession.objects.select_related('rubric', 'scheduled_by', 'finalized_by')
        .prefetch_related(
            'rubric__criteria',
            'panel_members__evaluator',
            'evaluations__evaluator',
            'evaluations__rubric__criteria',
            'evaluations__scores',
        )
        .filter(project=project)
        .exclude(status=DefenseSession.Status.CANCELLED)
        .first()
    )

    milestone_components: list[dict] = []
    # student_uid -> list of (milestone_id, title, stage_kind, weight, avg_pct)
    student_ms_map: dict[int, list[dict]] = {m.student.user_id: [] for m in members}
    total_milestone_weight = Decimal('0.00')

    for ms in milestones:
        weight = ms.weight_percentage
        if (weight is None or weight == 0) and ms.template_id and ms.template is not None:
            weight = ms.template.weight_percentage
        weight = weight or Decimal('0.00')
        total_milestone_weight += weight

        evals = list(ms.evaluations.all())
        evaluator_entries: list[dict] = []
        per_student_eval_totals: dict[int, list[Decimal]] = {
            m.student.user_id: [] for m in members
        }

        for ev in evals:
            stud_pcts = compute_evaluation_student_scores(ev, members)
            for uid, pct in stud_pcts.items():
                per_student_eval_totals[uid].append(pct)
            evaluator_entries.append(
                {
                    'evaluation_id': ev.pk,
                    'evaluator_id': ev.evaluator_id,
                    'evaluator_name': ev.evaluator.full_name or ev.evaluator.email,
                    'evaluator_role': ev.evaluator.role,
                    'rubric_id': ev.rubric_id,
                    'rubric_name': ev.rubric.name,
                    'overall_comments': ev.overall_comments,
                    'submitted_at': ev.submitted_at,
                    'student_percentages': {
                        str(uid): f'{pct:.2f}' for uid, pct in stud_pcts.items()
                    },
                }
            )

        criterion_breakdown = (
            _serialize_criterion_breakdown(evals[0].rubric, evals, members)
            if evals
            else []
        )
        for uid, pcts in per_student_eval_totals.items():
            avg_pct = _quantize(sum(pcts, Decimal('0.00')) / Decimal(len(pcts))) if pcts else None
            student_ms_map[uid].append(
                {
                    'milestone_id': ms.pk,
                    'title': ms.title,
                    'stage_kind': ms.stage_kind,
                    'weight_percentage': weight,
                    'average_percentage': avg_pct,
                }
            )

        milestone_components.append(
            {
                'milestone_id': ms.pk,
                'order': ms.order,
                'title': ms.title,
                'stage_kind': ms.stage_kind,
                'stage_kind_display': ms.get_stage_kind_display(),
                'status': ms.status,
                'status_display': ms.get_status_display(),
                'weight_percentage': f'{weight:.2f}',
                'is_graded': len(evals) > 0,
                'evaluations': evaluator_entries,
                'criteria_breakdown': criterion_breakdown,
            }
        )

    defense_component: dict | None = None
    student_defense_avg: dict[int, Decimal | None] = {m.student.user_id: None for m in members}
    defense_weight = Decimal('0.00')

    if defense_session is not None:
        defense_weight = defense_session.defense_weight_percentage or Decimal('0.00')
        def_evals = list(defense_session.evaluations.all())
        panel_entries = []
        per_student_def_totals: dict[int, list[Decimal]] = {
            m.student.user_id: [] for m in members
        }
        for ev in def_evals:
            stud_pcts = compute_evaluation_student_scores(ev, members)
            for uid, pct in stud_pcts.items():
                per_student_def_totals[uid].append(pct)
            panel_entries.append(
                {
                    'evaluation_id': ev.pk,
                    'evaluator_id': ev.evaluator_id,
                    'evaluator_name': ev.evaluator.full_name or ev.evaluator.email,
                    'evaluator_role': ev.evaluator.role,
                    'overall_comments': ev.overall_comments,
                    'submitted_at': ev.submitted_at,
                    'student_percentages': {
                        str(uid): f'{pct:.2f}' for uid, pct in stud_pcts.items()
                    },
                }
            )

        for uid, pcts in per_student_def_totals.items():
            if pcts:
                student_defense_avg[uid] = _quantize(
                    sum(pcts, Decimal('0.00')) / Decimal(len(pcts))
                )

        defense_component = {
            'defense_session_id': defense_session.pk,
            'status': defense_session.status,
            'status_display': defense_session.get_status_display(),
            'scheduled_at': defense_session.scheduled_at,
            'location_or_link': defense_session.location_or_link,
            'rubric_id': defense_session.rubric_id,
            'rubric_name': defense_session.rubric.name,
            'defense_weight_percentage': f'{defense_weight:.2f}',
            'panel_assigned_count': defense_session.panel_members.count(),
            'panel_submitted_count': len(def_evals),
            'is_graded': len(def_evals) > 0,
            'evaluations': panel_entries,
            'criteria_breakdown': _serialize_criterion_breakdown(
                defense_session.rubric,
                def_evals,
                members,
            ),
        }

    total_configured_weight = total_milestone_weight + defense_weight
    student_grades: list[dict] = []

    for m in members:
        uid = m.student.user_id
        ms_entries = student_ms_map[uid]
        def_avg = student_defense_avg[uid]

        # Milestone weighted average (among graded milestones)
        graded_ms_weighted_sum = Decimal('0.00')
        graded_ms_weight_sum = Decimal('0.00')
        graded_ms_unweighted_vals: list[Decimal] = []
        for entry in ms_entries:
            if entry['average_percentage'] is not None:
                graded_ms_unweighted_vals.append(entry['average_percentage'])
                if entry['weight_percentage'] > 0:
                    graded_ms_weighted_sum += (
                        entry['average_percentage'] * entry['weight_percentage']
                    )
                    graded_ms_weight_sum += entry['weight_percentage']

        milestone_avg: Decimal | None = None
        if graded_ms_weight_sum > 0:
            milestone_avg = _quantize(graded_ms_weighted_sum / graded_ms_weight_sum)
        elif graded_ms_unweighted_vals:
            milestone_avg = _quantize(
                sum(graded_ms_unweighted_vals, Decimal('0.00'))
                / Decimal(len(graded_ms_unweighted_vals))
            )

        # Combined semester weighted grade across graded milestones + defense
        total_numerator = graded_ms_weighted_sum
        total_denominator = graded_ms_weight_sum
        if def_avg is not None and defense_weight > 0:
            total_numerator += def_avg * defense_weight
            total_denominator += defense_weight

        final_pct: Decimal | None = None
        if total_denominator > 0:
            final_pct = _quantize(total_numerator / total_denominator)
        elif milestone_avg is not None and def_avg is not None:
            final_pct = _quantize((milestone_avg + def_avg) / Decimal('2.00'))
        elif milestone_avg is not None:
            final_pct = milestone_avg
        elif def_avg is not None:
            final_pct = def_avg

        letter_grade = None
        gpa_points = None
        if final_pct is not None:
            letter_grade, gpa = map_percentage_to_grade(final_pct)
            gpa_points = f'{gpa:.2f}'

        student_grades.append(
            {
                'student_user_id': uid,
                'student_profile_id': m.student.pk,
                'student_id': m.student.student_id,
                'full_name': m.student.user.full_name or m.student.user.email,
                'role': m.role,
                'role_display': m.get_role_display(),
                'milestone_scores': [
                    {
                        'milestone_id': e['milestone_id'],
                        'title': e['title'],
                        'stage_kind': e['stage_kind'],
                        'weight_percentage': f'{e["weight_percentage"]:.2f}',
                        'percentage': (
                            f'{e["average_percentage"]:.2f}'
                            if e['average_percentage'] is not None
                            else None
                        ),
                    }
                    for e in ms_entries
                ],
                'milestone_weighted_average': (
                    f'{milestone_avg:.2f}' if milestone_avg is not None else None
                ),
                'defense_average': f'{def_avg:.2f}' if def_avg is not None else None,
                'final_percentage': f'{final_pct:.2f}' if final_pct is not None else None,
                'letter_grade': letter_grade,
                'gpa_points': gpa_points,
                'graded_weight': f'{total_denominator:.2f}',
                'total_configured_weight': f'{total_configured_weight:.2f}',
            }
        )

    return {
        'project_id': project.pk,
        'project_title': project.title,
        'project_status': project.status,
        'project_status_display': project.get_status_display(),
        'total_milestone_weight': f'{total_milestone_weight:.2f}',
        'defense_weight': f'{defense_weight:.2f}',
        'total_configured_weight': f'{total_configured_weight:.2f}',
        'milestone_components': milestone_components,
        'defense_component': defense_component,
        'student_grades': student_grades,
    }
