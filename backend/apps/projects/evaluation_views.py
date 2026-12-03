from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import FacultyProfile, StudentProfile, User, UserRole
from apps.accounts.permissions import IsAdminOrCoordinator
from apps.teams.models import TeamMembership, normalize_department_key

from .evaluation_serializers import (
    DefenseEvaluationInputSerializer,
    DefenseSessionCreateSerializer,
    DefenseSessionPatchSerializer,
    DefenseSessionSerializer,
    EvaluationSerializer,
    MilestoneEvaluationInputSerializer,
    MilestoneFeedbackReplyInputSerializer,
    RubricSerializer,
    RubricWriteSerializer,
)
from .evaluation_services import (
    compute_project_grade_summary,
    create_or_update_rubric,
    ensure_default_rubrics_for_department,
    finalize_defense_and_complete_project,
    reply_to_milestone_feedback,
    schedule_defense_session,
    submit_defense_evaluation,
    submit_milestone_evaluation,
    update_defense_session,
)
from .models import (
    AcademicTerm,
    DefensePanelMember,
    DefenseSession,
    DocumentVersion,
    Evaluation,
    MilestoneTemplate,
    Project,
    ProjectMilestone,
    Rubric,
    SupervisionAssignment,
)
from .serializers import AcademicTermSerializer, ProjectSerializer
from .services import require_coordinator_for_department, require_coordinator_or_admin_scope
from .submission_serializers import (
    DocumentVersionSerializer,
    MilestoneFeedbackSerializer,
    MilestoneTemplateSerializer,
    ProjectMilestoneSerializer,
)
from .submission_services import (
    collect_known_departments,
    user_can_access_project_submissions,
)


def _fetch_hydrated_milestone(milestone_id: int) -> ProjectMilestone:
    return (
        ProjectMilestone.objects.select_related('project', 'template')
        .prefetch_related(
            'versions__uploaded_by',
            'feedback_entries__author',
            'feedback_entries__document_version',
            'evaluations',
        )
        .get(pk=milestone_id)
    )


def _hydrated_defense_queryset():
    return DefenseSession.objects.select_related(
        'project__team',
        'project__academic_term',
        'project__source_opportunity',
        'rubric__academic_term',
        'rubric__milestone_template',
        'rubric__created_by',
        'scheduled_by',
        'finalized_by',
    ).prefetch_related(
        'rubric__criteria',
        'project__assignments__faculty__user',
        'panel_members__evaluator',
        'evaluations__evaluator',
        'evaluations__scores__criterion',
        'evaluations__scores__student',
    )


class MilestoneFeedbackReplyView(APIView):
    """POST /api/projects/:id/milestones/:milestone_id/feedback/reply/"""

    permission_classes = [IsAuthenticated]

    def post(self, request, pk: int, milestone_id: int):
        serializer = MilestoneFeedbackReplyInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        reply, milestone, _project = reply_to_milestone_feedback(
            project_id=pk,
            milestone_id=milestone_id,
            acting_user=request.user,
            comment=serializer.validated_data['comment'],
            parent_id=serializer.validated_data.get('parent_id'),
        )
        hydrated_milestone = _fetch_hydrated_milestone(milestone.pk)
        return Response(
            {
                'reply': MilestoneFeedbackSerializer(reply).data,
                'milestone': ProjectMilestoneSerializer(hydrated_milestone).data,
            },
            status=status.HTTP_201_CREATED,
        )


class RubricListCreateView(APIView):
    """
    GET /api/rubrics/ — Lists rubrics scoped by role / optional project context.
    POST /api/rubrics/ — Coordinator (own dept) or Admin creates rubric with criteria summing to 100%.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        active_term = AcademicTerm.get_active_term()
        academic_terms = list(AcademicTerm.objects.all())
        qs = (
            Rubric.objects.select_related(
                'academic_term',
                'milestone_template',
                'created_by',
            )
            .prefetch_related('criteria')
            .all()
        )

        term_param = request.query_params.get('term_id', '').strip()
        if term_param:
            try:
                qs = qs.filter(academic_term_id=int(term_param))
            except ValueError as exc:
                raise ValidationError({'term_id': 'Invalid term_id parameter.'}) from exc

        rubric_type = request.query_params.get('rubric_type', '').strip().upper()
        if rubric_type:
            qs = qs.filter(rubric_type=rubric_type)

        dept_param = request.query_params.get('department', '').strip()
        project_id_param = request.query_params.get('project_id', '').strip()
        authorized_dept: str | None = None
        departments: list[str] = []
        templates_qs = MilestoneTemplate.objects.select_related('academic_term', 'created_by').all()

        if user.role == UserRole.ADMIN:
            if dept_param:
                qs = qs.filter(normalized_department=normalize_department_key(dept_param))
            departments = collect_known_departments()
        elif user.role == UserRole.COORDINATOR:
            authorized_dept, coord_dept_key = require_coordinator_or_admin_scope(user)
            qs = qs.filter(normalized_department=coord_dept_key)
            templates_qs = templates_qs.filter(normalized_department=coord_dept_key)
            departments = [authorized_dept] if authorized_dept else []
        else:
            qs = qs.filter(is_active=True)
            if project_id_param:
                try:
                    proj_obj = Project.objects.get(pk=int(project_id_param))
                except (ValueError, Project.DoesNotExist) as exc:
                    raise ValidationError({'project_id': 'Project not found.'}) from exc
                if not user_can_access_project_submissions(user, proj_obj):
                    raise PermissionDenied('You do not have permission to view rubrics for this project.')
                qs = qs.filter(
                    Q(normalized_department=proj_obj.normalized_department)
                    | Q(evaluations__project=proj_obj)
                    | Q(defense_sessions__project=proj_obj)
                ).distinct()
            elif dept_param:
                qs = qs.filter(normalized_department=normalize_department_key(dept_param))
            elif user.role == UserRole.STUDENT:
                student = StudentProfile.objects.filter(user=user).first()
                if student and student.department:
                    qs = qs.filter(
                        normalized_department=normalize_department_key(student.department)
                    )
                else:
                    qs = qs.none()
            elif user.role == UserRole.FACULTY:
                faculty = FacultyProfile.objects.filter(user=user).first()
                if faculty and faculty.department:
                    qs = qs.filter(
                        normalized_department=normalize_department_key(faculty.department)
                    )
                else:
                    qs = qs.none()
            elif user.role == UserRole.DEFENSE_PANEL:
                qs = qs.filter(
                    defense_sessions__panel_members__evaluator=user
                ).distinct()

        include_inactive = request.query_params.get('include_inactive', '').strip().lower()
        if user.role in (UserRole.ADMIN, UserRole.COORDINATOR) and include_inactive == 'false':
            qs = qs.filter(is_active=True)

        return Response(
            {
                'authorized_department': authorized_dept,
                'departments': departments,
                'active_term': (
                    AcademicTermSerializer(active_term).data
                    if active_term is not None
                    else None
                ),
                'academic_terms': AcademicTermSerializer(academic_terms, many=True).data,
                'milestone_templates': (
                    MilestoneTemplateSerializer(templates_qs.order_by('order', 'id'), many=True).data
                    if user.role in (UserRole.ADMIN, UserRole.COORDINATOR)
                    else []
                ),
                'rubrics': RubricSerializer(qs, many=True).data,
            },
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        if request.user.role not in (UserRole.ADMIN, UserRole.COORDINATOR):
            raise PermissionDenied('Administrator or Coordinator access is required.')

        serializer = RubricWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        rubric = create_or_update_rubric(
            acting_user=request.user,
            data=serializer.validated_data,
            partial=False,
        )
        hydrated = Rubric.objects.select_related(
            'academic_term',
            'milestone_template',
            'created_by',
        ).prefetch_related('criteria').get(pk=rubric.pk)
        return Response(
            {'rubric': RubricSerializer(hydrated).data},
            status=status.HTTP_201_CREATED,
        )


class RubricDetailView(APIView):
    """GET / PATCH / DELETE /api/rubrics/:id/"""

    permission_classes = [IsAuthenticated]

    def _get_rubric_or_404(self, pk: int) -> Rubric:
        return get_object_or_404(
            Rubric.objects.select_related(
                'academic_term',
                'milestone_template',
                'created_by',
            ).prefetch_related('criteria'),
            pk=pk,
        )

    def get(self, request, pk: int):
        rubric = self._get_rubric_or_404(pk)
        if request.user.role == UserRole.COORDINATOR:
            _, coord_dept_key = require_coordinator_for_department(request.user)
            if rubric.normalized_department != coord_dept_key:
                raise PermissionDenied('Coordinators can only view rubrics in their own department.')
        return Response({'rubric': RubricSerializer(rubric).data}, status=status.HTTP_200_OK)

    def patch(self, request, pk: int):
        if request.user.role not in (UserRole.ADMIN, UserRole.COORDINATOR, UserRole.FACULTY):
            raise PermissionDenied(
                'Administrator, Coordinator, or assigned supervisor access is required.'
            )
        serializer = RubricWriteSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        rubric = create_or_update_rubric(
            acting_user=request.user,
            rubric_id=pk,
            data=serializer.validated_data,
            partial=True,
        )
        hydrated = self._get_rubric_or_404(rubric.pk)
        return Response({'rubric': RubricSerializer(hydrated).data}, status=status.HTTP_200_OK)

    def delete(self, request, pk: int):
        if request.user.role not in (UserRole.ADMIN, UserRole.COORDINATOR):
            raise PermissionDenied('Administrator or Coordinator access is required.')
        rubric = self._get_rubric_or_404(pk)
        authorized_dept, coord_dept_key = require_coordinator_or_admin_scope(request.user)
        if coord_dept_key is not None and rubric.normalized_department != coord_dept_key:
            raise PermissionDenied(
                f'Coordinators can only delete rubrics within {authorized_dept}.'
            )
        if rubric.evaluations.exists() or rubric.defense_sessions.exists():
            raise ValidationError(
                {
                    'detail': (
                        'Cannot delete a rubric already linked to evaluations or defense sessions. '
                        'Deactivate it instead.'
                    )
                }
            )
        rubric.delete()
        return Response({'detail': 'Rubric deleted.'}, status=status.HTTP_200_OK)


class ProjectMilestoneEvaluateView(APIView):
    """POST /api/projects/:id/milestones/:milestone_id/evaluate/"""

    permission_classes = [IsAuthenticated]

    def post(self, request, pk: int, milestone_id: int):
        serializer = MilestoneEvaluationInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        evaluation, milestone, project = submit_milestone_evaluation(
            project_id=pk,
            milestone_id=milestone_id,
            acting_user=request.user,
            rubric_id=serializer.validated_data['rubric_id'],
            overall_comments=serializer.validated_data.get('overall_comments', ''),
            raw_scores=serializer.validated_data['scores'],
        )
        hydrated_ev = (
            Evaluation.objects.select_related('evaluator', 'rubric', 'project__team')
            .prefetch_related('scores__criterion', 'scores__student', 'rubric__criteria')
            .get(pk=evaluation.pk)
        )
        hydrated_ms = _fetch_hydrated_milestone(milestone.pk)
        return Response(
            {
                'evaluation': EvaluationSerializer(hydrated_ev).data,
                'milestone': ProjectMilestoneSerializer(hydrated_ms).data,
                'grades': compute_project_grade_summary(project),
            },
            status=status.HTTP_200_OK,
        )


class ProjectGradesSummaryView(APIView):
    """GET /api/projects/:id/grades/ — Full semester rubric grade distribution & breakdown."""

    permission_classes = [IsAuthenticated]

    def get(self, request, pk: int):
        project = get_object_or_404(
            Project.objects.select_related('team', 'academic_term'),
            pk=pk,
        )
        if not user_can_access_project_submissions(request.user, project):
            raise PermissionDenied('You do not have permission to view grades for this project.')
        return Response(
            {'grades': compute_project_grade_summary(project)},
            status=status.HTTP_200_OK,
        )


class DefenseEligibleProjectsView(APIView):
    """
    GET /api/defenses/eligible-projects/ & /api/defenses/scheduler-options/
    Returns FINAL_SUBMITTED projects eligible for defense scheduling + evaluators + rubrics,
    scoped to Admin, Coordinator (own department), or Faculty (actively supervised projects).
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        if user.role not in (UserRole.ADMIN, UserRole.COORDINATOR, UserRole.FACULTY):
            raise PermissionDenied(
                'Administrator, department coordinator, or faculty supervisor access is required.'
            )

        authorized_dept: str | None = None
        coord_dept_key: str | None = None
        if user.role == UserRole.COORDINATOR:
            authorized_dept, coord_dept_key = require_coordinator_for_department(user)

        projects_qs = (
            Project.objects.select_related('team', 'academic_term', 'source_opportunity')
            .filter(status=Project.Status.FINAL_SUBMITTED)
            .exclude(
                defense_sessions__status__in=[
                    DefenseSession.Status.SCHEDULED,
                    DefenseSession.Status.IN_EVALUATION,
                    DefenseSession.Status.COMPLETED,
                ]
            )
            .order_by('-updated_at', '-id')
        )
        if coord_dept_key is not None:
            projects_qs = projects_qs.filter(normalized_department=coord_dept_key)
        elif user.role == UserRole.FACULTY:
            projects_qs = projects_qs.filter(
                assignments__faculty__user=user,
                assignments__is_active=True,
            ).distinct()

        eligible_projects = list(projects_qs)

        # Auto-seed missing default rubrics so scheduling is never blocked by an empty rubric list
        seed_targets: dict[tuple[str, int], tuple[str, AcademicTerm]] = {}
        for proj in eligible_projects:
            if proj.academic_term_id:
                key = (proj.normalized_department, proj.academic_term_id)
                seed_targets.setdefault(key, (proj.department, proj.academic_term))

        active_term = AcademicTerm.get_active_term()
        faculty_profile = (
            FacultyProfile.objects.filter(user=user).first()
            if user.role == UserRole.FACULTY
            else None
        )
        if active_term is not None:
            if authorized_dept:
                seed_targets.setdefault(
                    (normalize_department_key(authorized_dept), active_term.pk),
                    (authorized_dept, active_term),
                )
            elif faculty_profile is not None and faculty_profile.department:
                seed_targets.setdefault(
                    (normalize_department_key(faculty_profile.department), active_term.pk),
                    (faculty_profile.department, active_term),
                )

        for dept_display, term_obj in seed_targets.values():
            ensure_default_rubrics_for_department(
                dept_display,
                term_obj,
                created_by=user,
            )

        rubrics_qs = (
            Rubric.objects.select_related('academic_term', 'created_by')
            .prefetch_related('criteria')
            .filter(rubric_type=Rubric.RubricType.FINAL_DEFENSE, is_active=True)
        )
        if coord_dept_key is not None:
            rubrics_qs = rubrics_qs.filter(normalized_department=coord_dept_key)
        elif user.role == UserRole.FACULTY:
            faculty_dept_keys = {proj.normalized_department for proj in eligible_projects}
            if faculty_profile is not None and faculty_profile.department:
                faculty_dept_keys.add(normalize_department_key(faculty_profile.department))
            if faculty_dept_keys:
                rubrics_qs = rubrics_qs.filter(normalized_department__in=faculty_dept_keys)

        evaluators = (
            User.objects.select_related('faculty_profile')
            .filter(
                is_active=True,
                role__in=[UserRole.DEFENSE_PANEL, UserRole.FACULTY],
            )
            .order_by('role', 'first_name', 'last_name', 'email')
        )
        evaluator_rows = []
        for u in evaluators:
            dept = None
            if u.role == UserRole.FACULTY:
                fp = getattr(u, 'faculty_profile', None)
                dept = fp.department if fp is not None else None
            evaluator_rows.append(
                {
                    'id': u.pk,
                    'full_name': u.full_name or u.email,
                    'email': u.email,
                    'role': u.role,
                    'role_display': u.get_role_display(),
                    'department': dept,
                }
            )

        serialized_projects = ProjectSerializer(eligible_projects, many=True).data
        serialized_rubrics = RubricSerializer(rubrics_qs, many=True).data

        return Response(
            {
                'authorized_department': authorized_dept,
                'eligible_projects': serialized_projects,
                'evaluators': evaluator_rows,
                'available_evaluators': evaluator_rows,
                'rubrics': serialized_rubrics,
                'defense_rubrics': serialized_rubrics,
            },
            status=status.HTTP_200_OK,
        )


class DefenseSessionListCreateView(APIView):
    """
    GET /api/defenses/ — Role-scoped defense sessions.
    POST /api/defenses/ — Coordinator (own dept) or Admin schedules a defense session.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        base_qs = _hydrated_defense_queryset().exclude(status=DefenseSession.Status.CANCELLED)

        if user.role == UserRole.ADMIN:
            qs = base_qs
        elif user.role == UserRole.COORDINATOR:
            _, coord_dept_key = require_coordinator_for_department(user)
            qs = base_qs.filter(project__normalized_department=coord_dept_key)
        elif user.role == UserRole.STUDENT:
            student = StudentProfile.objects.filter(user=user).first()
            if student is None:
                qs = base_qs.none()
            else:
                team_ids = TeamMembership.objects.filter(
                    student=student,
                    is_active=True,
                ).values_list('team_id', flat=True)
                qs = base_qs.filter(project__team_id__in=team_ids)
        elif user.role in (UserRole.FACULTY, UserRole.DEFENSE_PANEL):
            qs = base_qs.filter(
                Q(panel_members__evaluator=user)
                | Q(
                    project__assignments__faculty__user=user,
                    project__assignments__is_active=True,
                )
            ).distinct()
        else:
            qs = base_qs.none()

        sessions = list(qs.order_by('scheduled_at', 'id'))
        return Response(
            {
                'defenses': DefenseSessionSerializer(
                    sessions,
                    many=True,
                    context={'request': request},
                ).data,
            },
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        if request.user.role not in (UserRole.ADMIN, UserRole.COORDINATOR, UserRole.FACULTY):
            raise PermissionDenied(
                'Administrator, Coordinator, or assigned supervisor access is required.'
            )

        serializer = DefenseSessionCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        d = serializer.validated_data
        session = schedule_defense_session(
            acting_user=request.user,
            project_id=d['project_id'],
            rubric_id=d.get('rubric_id'),
            scheduled_at=d['scheduled_at'],
            location_or_link=d['location_or_link'],
            notes=d.get('notes', ''),
            defense_weight_percentage=d.get('defense_weight_percentage', 40),
            panel_members=d['panel_members'],
        )
        hydrated = _hydrated_defense_queryset().get(pk=session.pk)
        return Response(
            {
                'defense': DefenseSessionSerializer(
                    hydrated,
                    context={'request': request},
                ).data,
            },
            status=status.HTTP_201_CREATED,
        )


class DefenseSessionDetailView(APIView):
    """
    GET /api/defenses/:id/ — Detailed defense workspace payload (panel, evaluations, docs, grades).
    PATCH /api/defenses/:id/ — Coordinator/Admin updates schedule, rubric (if ungraded), or panelists.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request, pk: int):
        session = get_object_or_404(_hydrated_defense_queryset(), pk=pk)
        if not user_can_access_project_submissions(request.user, session.project):
            raise PermissionDenied('You do not have permission to view this defense session.')

        docs = (
            DocumentVersion.objects.select_related('uploaded_by', 'milestone')
            .filter(project=session.project)
            .order_by('-created_at', '-version_number', '-id')
        )
        all_evals = (
            session.evaluations.select_related('evaluator', 'rubric', 'project__team')
            .prefetch_related('scores__criterion', 'scores__student', 'rubric__criteria')
            .order_by('submitted_at', 'id')
        )
        grades = compute_project_grade_summary(session.project)

        is_chair = session.panel_members.filter(
            evaluator=request.user,
            panel_role=DefensePanelMember.PanelRole.CHAIR,
        ).exists()
        is_supervisor = (
            request.user.role == UserRole.FACULTY
            and SupervisionAssignment.objects.filter(
                project=session.project,
                faculty__user=request.user,
                is_active=True,
            ).exists()
        )
        can_finalize = (
            session.status != DefenseSession.Status.COMPLETED
            and session.status != DefenseSession.Status.CANCELLED
            and (
                request.user.role == UserRole.ADMIN
                or (
                    request.user.role == UserRole.COORDINATOR
                    and user_can_access_project_submissions(request.user, session.project)
                )
                or is_chair
                or is_supervisor
            )
        )
        return Response(
            {
                'defense': DefenseSessionSerializer(
                    session,
                    context={'request': request},
                ).data,
                'evaluations': EvaluationSerializer(all_evals, many=True).data,
                'document_versions': [
                    {
                        **DocumentVersionSerializer(dv).data,
                        'milestone_title': dv.milestone.title,
                    }
                    for dv in docs
                ],
                'grades': grades,
                'can_finalize': can_finalize,
            },
            status=status.HTTP_200_OK,
        )

    def patch(self, request, pk: int):
        if request.user.role not in (UserRole.ADMIN, UserRole.COORDINATOR, UserRole.FACULTY):
            raise PermissionDenied(
                'Administrator, Coordinator, or assigned supervisor access is required.'
            )
        serializer = DefenseSessionPatchSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        session = update_defense_session(
            acting_user=request.user,
            defense_id=pk,
            data=serializer.validated_data,
        )
        hydrated = _hydrated_defense_queryset().get(pk=session.pk)
        return Response(
            {
                'defense': DefenseSessionSerializer(
                    hydrated,
                    context={'request': request},
                ).data,
            },
            status=status.HTTP_200_OK,
        )


class DefenseSessionEvaluateView(APIView):
    """POST /api/defenses/:id/evaluate/ — Assigned panelist submits rubric scores."""

    permission_classes = [IsAuthenticated]

    def post(self, request, pk: int):
        serializer = DefenseEvaluationInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        evaluation, session, project = submit_defense_evaluation(
            defense_id=pk,
            acting_user=request.user,
            overall_comments=serializer.validated_data.get('overall_comments', ''),
            raw_scores=serializer.validated_data['scores'],
        )
        hydrated_ev = (
            Evaluation.objects.select_related('evaluator', 'rubric', 'project__team')
            .prefetch_related('scores__criterion', 'scores__student', 'rubric__criteria')
            .get(pk=evaluation.pk)
        )
        hydrated_session = _hydrated_defense_queryset().get(pk=session.pk)
        return Response(
            {
                'evaluation': EvaluationSerializer(hydrated_ev).data,
                'defense': DefenseSessionSerializer(
                    hydrated_session,
                    context={'request': request},
                ).data,
                'grades': compute_project_grade_summary(project),
            },
            status=status.HTTP_200_OK,
        )


class DefenseSessionFinalizeView(APIView):
    """POST /api/defenses/:id/finalize/ — Finalize defense and complete project."""

    permission_classes = [IsAuthenticated]

    def post(self, request, pk: int):
        session, project = finalize_defense_and_complete_project(
            defense_id=pk,
            acting_user=request.user,
        )
        hydrated_session = _hydrated_defense_queryset().get(pk=session.pk)
        return Response(
            {
                'defense': DefenseSessionSerializer(
                    hydrated_session,
                    context={'request': request},
                ).data,
                'project': ProjectSerializer(project).data,
                'grades': compute_project_grade_summary(project),
            },
            status=status.HTTP_200_OK,
        )
