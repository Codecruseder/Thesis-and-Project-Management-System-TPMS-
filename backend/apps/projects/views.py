from django.db.models import Count, IntegerField, Max, OuterRef, Q, Subquery, Value
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import FacultyProfile, UserRole
from apps.accounts.permissions import (
    IsAdminOrCoordinator,
    IsCoordinator,
    IsFaculty,
    IsStudent,
)
from apps.teams.models import TeamMembership, TeamStatus, normalize_department_key
from apps.teams.services import get_active_membership, get_student_profile_or_error

from .models import (
    AcademicTerm,
    DefenseSession,
    DocumentVersion,
    Project,
    ProjectMilestone,
    SupervisionAssignment,
    SupervisionRequest,
)
from .serializers import (
    AcademicTermSerializer,
    CoordinatorConfirmSerializer,
    CoordinatorRejectSerializer,
    ProjectCreateSerializer,
    ProjectOpportunityBriefSerializer,
    ProjectSerializer,
    ProjectUpdateSerializer,
    SupervisionAssignmentSerializer,
    SupervisionFacultySummarySerializer,
    SupervisionRequestCreateSerializer,
    SupervisionRequestRespondSerializer,
    SupervisionRequestSerializer,
)
from .services import (
    confirm_supervision_assignment,
    create_project,
    create_supervision_request,
    faculty_confirm_supervision_assignment,
    get_team_ineligible_thesis_members,
    reject_supervision_assignment,
    require_coordinator_for_department,
    require_coordinator_or_admin_scope,
    respond_to_supervision_request,
    update_proposed_project,
    with_faculty_quota_annotations,
    withdraw_proposed_project,
    withdraw_supervision_request,
)


def _annotated_supervision_requests(queryset, academic_term: AcademicTerm | None = None):
    term = academic_term if academic_term is not None else AcademicTerm.get_active_term()
    if term is not None:
        confirmed_subquery = (
            SupervisionAssignment.objects.filter(
                faculty=OuterRef('faculty_id'),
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
                faculty=OuterRef('faculty_id'),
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
        queryset = queryset.annotate(
            faculty_confirmed_load=Coalesce(
                Subquery(confirmed_subquery, output_field=IntegerField()),
                Value(0),
            ),
            faculty_reserved_load=Coalesce(
                Subquery(reserved_subquery, output_field=IntegerField()),
                Value(0),
            ),
        )
    return queryset.select_related(
        'project__team',
        'project__academic_term',
        'faculty__user',
        'opportunity',
        'requested_by',
    )


def _serialize_requests_with_faculty_load(
    requests: list[SupervisionRequest],
) -> list[dict]:
    data = SupervisionRequestSerializer(requests, many=True).data
    for req_obj, item in zip(requests, data):
        confirmed = getattr(req_obj, 'faculty_confirmed_load', None)
        reserved = getattr(req_obj, 'faculty_reserved_load', None)
        if confirmed is not None and reserved is not None and 'faculty' in item:
            quota = int(item['faculty'].get('max_supervision_quota', 5))
            c_load = int(confirmed)
            r_load = int(reserved)
            used = c_load + r_load
            item['faculty']['confirmed_load'] = c_load
            item['faculty']['reserved_load'] = r_load
            item['faculty']['used_slots'] = used
            item['faculty']['active_load'] = used
            item['faculty']['available_slots'] = max(0, quota - used)
    return data


class ProjectCreateView(APIView):
    """POST /api/projects/ — Team leader initializes a project for a FORMED team."""

    permission_classes = [IsAuthenticated, IsStudent]

    def post(self, request):
        student = get_student_profile_or_error(request.user)
        serializer = ProjectCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        project = create_project(
            student,
            title=serializer.validated_data['title'],
            problem_summary=serializer.validated_data['problem_summary'],
            keywords=serializer.validated_data.get('keywords', []),
            project_type=serializer.validated_data['project_type'],
            source_opportunity_id=serializer.validated_data.get('source_opportunity_id'),
        )
        return Response(
            {'project': ProjectSerializer(project).data},
            status=status.HTTP_201_CREATED,
        )


class MyProjectView(APIView):
    """GET /api/projects/my/ — Returns active project, team readiness, and thesis eligibility."""

    permission_classes = [IsAuthenticated, IsStudent]

    def get(self, request):
        student = get_student_profile_or_error(request.user)
        active_term = AcademicTerm.get_active_term()
        membership = get_active_membership(student)

        project = None
        ineligible_members: list[dict] = []
        can_initialize = False

        if membership is not None:
            team = membership.team
            if team.status == TeamStatus.FORMED:
                ineligible_members = get_team_ineligible_thesis_members(team)
            if active_term is not None:
                project = (
                    Project.objects.select_related(
                        'team',
                        'academic_term',
                        'source_opportunity',
                    )
                    .filter(team=team, academic_term=active_term)
                    .exclude(status=Project.Status.WITHDRAWN)
                    .first()
                )
            can_initialize = (
                project is None
                and active_term is not None
                and team.status == TeamStatus.FORMED
                and team.leader_id == student.pk
            )

        return Response(
            {
                'project': ProjectSerializer(project).data if project is not None else None,
                'active_term': (
                    AcademicTermSerializer(active_term).data
                    if active_term is not None
                    else None
                ),
                'can_initialize': can_initialize,
                'thesis_eligibility': {
                    'eligible': len(ineligible_members) == 0,
                    'ineligible_members': ineligible_members,
                },
            },
            status=status.HTTP_200_OK,
        )


class ProjectDetailView(APIView):
    """GET /api/projects/:id/ — Role- and relation-scoped project detail."""

    permission_classes = [IsAuthenticated]

    def get(self, request, pk: int):
        project = get_object_or_404(
            Project.objects.select_related('team', 'academic_term', 'source_opportunity'),
            pk=pk,
        )
        user = request.user
        allowed = False

        if user.role == UserRole.ADMIN:
            allowed = True
        elif user.role == UserRole.COORDINATOR:
            _, coord_dept_key = require_coordinator_for_department(user)
            allowed = project.normalized_department == coord_dept_key
        elif user.role == UserRole.STUDENT:
            student = get_student_profile_or_error(user)
            allowed = TeamMembership.objects.filter(
                team=project.team,
                student=student,
                is_active=True,
            ).exists()
        elif user.role == UserRole.FACULTY:
            faculty = FacultyProfile.objects.filter(user=user).first()
            if faculty is not None:
                allowed = (
                    SupervisionRequest.objects.filter(project=project, faculty=faculty).exists()
                    or SupervisionAssignment.objects.filter(
                        project=project,
                        faculty=faculty,
                        is_active=True,
                    ).exists()
                )

        if not allowed:
            raise PermissionDenied('You do not have permission to view this project.')

        return Response(
            {'project': ProjectSerializer(project).data},
            status=status.HTTP_200_OK,
        )

    def patch(self, request, pk: int):
        if request.user.role != UserRole.STUDENT:
            raise PermissionDenied('Only team leaders can edit a project proposal.')
        student = get_student_profile_or_error(request.user)
        serializer = ProjectUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        project = update_proposed_project(
            actor=student,
            project_id=pk,
            data=serializer.validated_data,
        )
        return Response(
            {'project': ProjectSerializer(project).data},
            status=status.HTTP_200_OK,
        )


class ProjectWithdrawView(APIView):
    """Allow team leader to withdraw a pre-assignment project proposal."""

    permission_classes = [IsAuthenticated, IsStudent]

    def post(self, request, pk: int):
        student = get_student_profile_or_error(request.user)
        project = withdraw_proposed_project(actor=student, project_id=pk)
        return Response(
            {
                'project': ProjectSerializer(project).data,
                'message': f'Project "{project.title}" has been withdrawn and your team roster is unlocked.',
            },
            status=status.HTTP_200_OK,
        )


class SupervisionRequestListCreateView(APIView):
    """
    GET /api/supervision-requests/ — Lists supervision requests scoped by role.
    POST /api/supervision-requests/ — Team leader submits a supervision request.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        term = AcademicTerm.get_active_term()
        base_qs = _annotated_supervision_requests(SupervisionRequest.objects.all(), term)

        if user.role == UserRole.STUDENT:
            student = get_student_profile_or_error(user)
            membership = get_active_membership(student)
            if membership is None:
                requests_list = []
            else:
                requests_list = list(
                    base_qs.filter(project__team=membership.team).order_by('-created_at', '-id')
                )
            return Response(
                {
                    'supervision_requests': _serialize_requests_with_faculty_load(
                        requests_list
                    ),
                },
                status=status.HTTP_200_OK,
            )

        if user.role == UserRole.FACULTY:
            faculty = (
                with_faculty_quota_annotations(
                    FacultyProfile.objects.select_related('user').filter(user=user),
                    term,
                ).first()
            )
            if faculty is None:
                return Response(
                    {'supervision_requests': [], 'quota': None},
                    status=status.HTTP_200_OK,
                )
            requests_list = list(
                base_qs.filter(faculty=faculty).order_by('-created_at', '-id')
            )
            return Response(
                {
                    'supervision_requests': _serialize_requests_with_faculty_load(
                        requests_list
                    ),
                    'quota': SupervisionFacultySummarySerializer(
                        faculty,
                        context={'academic_term': term},
                    ).data,
                },
                status=status.HTTP_200_OK,
            )

        if user.role == UserRole.COORDINATOR:
            _, coord_dept_key = require_coordinator_for_department(user)
            requests_list = list(
                base_qs.filter(project__normalized_department=coord_dept_key).order_by(
                    '-created_at',
                    '-id',
                )
            )
            return Response(
                {
                    'supervision_requests': _serialize_requests_with_faculty_load(
                        requests_list
                    ),
                },
                status=status.HTTP_200_OK,
            )

        if user.role == UserRole.ADMIN:
            requests_list = list(base_qs.order_by('-created_at', '-id'))
            return Response(
                {
                    'supervision_requests': _serialize_requests_with_faculty_load(
                        requests_list
                    ),
                },
                status=status.HTTP_200_OK,
            )

        raise PermissionDenied('You do not have permission to view supervision requests.')

    def post(self, request):
        if request.user.role != UserRole.STUDENT:
            raise PermissionDenied('Only student team leaders can submit supervision requests.')
        student = get_student_profile_or_error(request.user)
        serializer = SupervisionRequestCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        sup_request = create_supervision_request(
            student,
            project_id=serializer.validated_data.get('project_id'),
            faculty_id=serializer.validated_data['faculty_id'],
            opportunity_id=serializer.validated_data.get('opportunity_id'),
            pitch_message=serializer.validated_data.get('pitch_message', ''),
        )
        return Response(
            {
                'supervision_request': SupervisionRequestSerializer(sup_request).data,
                'project': ProjectSerializer(sup_request.project).data,
            },
            status=status.HTTP_201_CREATED,
        )


class SupervisionRequestWithdrawView(APIView):
    """POST /api/supervision-requests/:id/withdraw/"""

    permission_classes = [IsAuthenticated, IsStudent]

    def post(self, request, pk: int):
        student = get_student_profile_or_error(request.user)
        sup_request = withdraw_supervision_request(pk, student)
        return Response(
            {
                'supervision_request': SupervisionRequestSerializer(sup_request).data,
                'project': ProjectSerializer(sup_request.project).data,
            },
            status=status.HTTP_200_OK,
        )


class FacultyMySupervisionsView(APIView):
    """
    GET /api/faculty/my-supervisions/ & /api/faculty/running-projects/ — Returns live
    faculty quota breakdown, unfiltered summary counts, and (optionally filtered by
    `?status=...&q=...`) supervised projects with milestone and defense progress.
    """

    permission_classes = [IsAuthenticated, IsFaculty]

    def get(self, request):
        from apps.teams.serializers import TeamStudentSummarySerializer

        term = AcademicTerm.get_active_term()
        profile, _ = FacultyProfile.objects.get_or_create(user=request.user)
        faculty = with_faculty_quota_annotations(
            FacultyProfile.objects.select_related('user').filter(pk=profile.pk),
            term,
        ).first()
        quota_data = SupervisionFacultySummarySerializer(
            faculty,
            context={'academic_term': term},
        ).data

        assignments_qs = (
            SupervisionAssignment.objects.select_related(
                'project__team',
                'project__academic_term',
                'project__source_opportunity',
                'confirmed_by',
                'source_request',
            )
            .filter(faculty=faculty, is_active=True)
            .exclude(project__status=Project.Status.WITHDRAWN)
            .order_by('-assigned_at', '-id')
        )
        if term is not None:
            assignments_qs = assignments_qs.filter(project__academic_term=term)
        assignments_list = list(assignments_qs)
        assigned_project_ids = {a.project_id for a in assignments_list}

        accepted_reqs_qs = (
            SupervisionRequest.objects.select_related(
                'project__team',
                'project__academic_term',
                'project__source_opportunity',
                'opportunity',
            )
            .filter(
                faculty=faculty,
                status=SupervisionRequest.Status.FACULTY_ACCEPTED,
            )
            .exclude(
                project__status__in=[
                    Project.Status.COMPLETED,
                    Project.Status.WITHDRAWN,
                ]
            )
            .exclude(project_id__in=assigned_project_ids)
            .order_by('-responded_at', '-id')
        )
        if term is not None:
            accepted_reqs_qs = accepted_reqs_qs.filter(project__academic_term=term)
        accepted_reqs_list = list(accepted_reqs_qs)

        all_project_ids = list(
            assigned_project_ids | {r.project_id for r in accepted_reqs_list}
        )
        all_team_ids = list(
            {a.project.team_id for a in assignments_list}
            | {r.project.team_id for r in accepted_reqs_list}
        )

        # Batch fetch team members cleanly (zero N+1)
        members_by_team: dict[int, list[dict]] = {}
        if all_team_ids:
            memberships = (
                TeamMembership.objects.select_related('student__user')
                .filter(team_id__in=all_team_ids, is_active=True)
                .order_by('role', 'joined_at', 'id')
            )
            for m in memberships:
                members_by_team.setdefault(m.team_id, []).append(
                    {
                        'id': m.id,
                        'role': m.role,
                        'role_display': m.get_role_display(),
                        'student': TeamStudentSummarySerializer(m.student).data,
                    }
                )

        # Batch compute milestone progress & latest submission timestamp per project
        latest_doc_by_project: dict[int, object] = {}
        milestone_stats_by_project: dict[int, dict] = {}
        if all_project_ids:
            for row in (
                DocumentVersion.objects.filter(project_id__in=all_project_ids)
                .values('project_id')
                .annotate(latest_at=Max('created_at'))
            ):
                latest_doc_by_project[row['project_id']] = row['latest_at']

            for ms_row in ProjectMilestone.objects.filter(
                project_id__in=all_project_ids
            ).values('project_id', 'status', 'submitted_at'):
                pid = ms_row['project_id']
                stats = milestone_stats_by_project.setdefault(
                    pid,
                    {
                        'total_count': 0,
                        'approved_count': 0,
                        'pending_review_count': 0,
                        'latest_submission_at': latest_doc_by_project.get(pid),
                    },
                )
                stats['total_count'] += 1
                if ms_row['status'] == ProjectMilestone.Status.APPROVED:
                    stats['approved_count'] += 1
                elif ms_row['status'] == ProjectMilestone.Status.SUBMITTED:
                    stats['pending_review_count'] += 1
                sub_at = ms_row['submitted_at']
                if sub_at is not None and (
                    stats['latest_submission_at'] is None
                    or sub_at > stats['latest_submission_at']
                ):
                    stats['latest_submission_at'] = sub_at

        # Batch fetch latest active (non-cancelled) defense session per project
        defense_by_project: dict[int, dict] = {}
        if all_project_ids:
            defenses_qs = (
                DefenseSession.objects.filter(project_id__in=all_project_ids)
                .exclude(status=DefenseSession.Status.CANCELLED)
                .annotate(
                    panel_count_ann=Count('panel_members', distinct=True),
                    evals_count_ann=Count('evaluations', distinct=True),
                )
                .order_by('-created_at', '-id')
            )
            for ds in defenses_qs:
                if ds.project_id not in defense_by_project:
                    defense_by_project[ds.project_id] = {
                        'id': ds.id,
                        'scheduled_at': ds.scheduled_at,
                        'location_or_link': ds.location_or_link,
                        'status': ds.status,
                        'status_display': ds.get_status_display(),
                        'panel_count': ds.panel_count_ann,
                        'submitted_evaluations_count': ds.evals_count_ann,
                    }

        def _empty_ms_summary(pid: int) -> dict:
            return milestone_stats_by_project.get(
                pid,
                {
                    'total_count': 0,
                    'approved_count': 0,
                    'pending_review_count': 0,
                    'latest_submission_at': latest_doc_by_project.get(pid),
                },
            )

        all_items: list[dict] = []

        for assignment in assignments_list:
            proj = assignment.project
            def_session = defense_by_project.get(proj.pk)
            all_items.append(
                {
                    'id': f'assignment-{assignment.id}',
                    'supervision_request_id': assignment.source_request_id,
                    'supervision_state': 'CONFIRMED',
                    'project': {
                        'id': proj.id,
                        'title': proj.title,
                        'problem_summary': proj.problem_summary,
                        'keywords': proj.keywords,
                        'project_type': proj.project_type,
                        'project_type_display': proj.get_project_type_display(),
                        'status': proj.status,
                        'status_display': proj.get_status_display(),
                        'department': proj.department,
                        'academic_term_name': proj.academic_term.name,
                        'source_opportunity': (
                            ProjectOpportunityBriefSerializer(proj.source_opportunity).data
                            if proj.source_opportunity_id
                            else None
                        ),
                    },
                    'team': {
                        'id': proj.team.id,
                        'name': proj.team.name,
                        'department': proj.team.department,
                        'status': proj.team.status,
                        'members': members_by_team.get(proj.team_id, []),
                    },
                    'milestone_summary': _empty_ms_summary(proj.pk),
                    'defense_session': def_session,
                    'can_schedule_defense': (
                        proj.status == Project.Status.FINAL_SUBMITTED
                        and def_session is None
                    ),
                    'confirmed_by_name': assignment.confirmed_by.full_name,
                    'assigned_at': assignment.assigned_at,
                    'accepted_at': (
                        assignment.source_request.responded_at
                        if assignment.source_request_id
                        else None
                    ),
                    'faculty_note': (
                        assignment.source_request.faculty_note
                        if assignment.source_request_id
                        else ''
                    ),
                }
            )

        for req in accepted_reqs_list:
            proj = req.project
            opp = req.opportunity or proj.source_opportunity
            all_items.append(
                {
                    'id': f'request-{req.id}',
                    'supervision_request_id': req.id,
                    'supervision_state': 'PENDING_COORDINATOR',
                    'project': {
                        'id': proj.id,
                        'title': proj.title,
                        'problem_summary': proj.problem_summary,
                        'keywords': proj.keywords,
                        'project_type': proj.project_type,
                        'project_type_display': proj.get_project_type_display(),
                        'status': proj.status,
                        'status_display': proj.get_status_display(),
                        'department': proj.department,
                        'academic_term_name': proj.academic_term.name,
                        'source_opportunity': (
                            ProjectOpportunityBriefSerializer(opp).data
                            if opp is not None
                            else None
                        ),
                    },
                    'team': {
                        'id': proj.team.id,
                        'name': proj.team.name,
                        'department': proj.team.department,
                        'status': proj.team.status,
                        'members': members_by_team.get(proj.team_id, []),
                    },
                    'milestone_summary': _empty_ms_summary(proj.pk),
                    'defense_session': defense_by_project.get(proj.pk),
                    'can_schedule_defense': False,
                    'confirmed_by_name': None,
                    'assigned_at': None,
                    'accepted_at': req.responded_at or req.created_at,
                    'faculty_note': req.faculty_note,
                }
            )

        summary = {
            'total_count': len(all_items),
            'confirmed_count': sum(
                1 for item in all_items if item['supervision_state'] == 'CONFIRMED'
            ),
            'pending_coordinator_count': sum(
                1 for item in all_items if item['supervision_state'] == 'PENDING_COORDINATOR'
            ),
            'needs_review_count': sum(
                1 for item in all_items if item['milestone_summary']['pending_review_count'] > 0
            ),
            'final_submitted_count': sum(
                1
                for item in all_items
                if item['project']['status'] == Project.Status.FINAL_SUBMITTED
            ),
            'defense_scheduled_count': sum(
                1
                for item in all_items
                if item['project']['status']
                in (Project.Status.DEFENSE_SCHEDULED, Project.Status.DEFENSE_EVALUATION)
            ),
            'completed_count': sum(
                1 for item in all_items if item['project']['status'] == Project.Status.COMPLETED
            ),
        }

        filtered_items = all_items
        raw_status = (request.query_params.get('status') or '').strip().upper()
        if raw_status and raw_status != 'ALL':
            status_tokens = {tok.strip() for tok in raw_status.split(',') if tok.strip()}
            matched: list[dict] = []
            for item in filtered_items:
                if 'NEEDS_REVIEW' in status_tokens and item['milestone_summary']['pending_review_count'] > 0:
                    matched.append(item)
                elif item['project']['status'] in status_tokens:
                    matched.append(item)
                elif item['supervision_state'] in status_tokens:
                    matched.append(item)
            filtered_items = matched

        raw_q = ' '.join((request.query_params.get('q') or '').strip().split()).lower()
        if raw_q:
            q_matched: list[dict] = []
            for item in filtered_items:
                haystacks = [
                    (item['project']['title'] or '').lower(),
                    (item['team']['name'] or '').lower(),
                ]
                for mem in item['team']['members']:
                    st = mem['student']
                    haystacks.append((st.get('full_name') or '').lower())
                    haystacks.append((st.get('student_id') or '').lower())
                if any(raw_q in text for text in haystacks if text):
                    q_matched.append(item)
            filtered_items = q_matched

        return Response(
            {
                'active_term': (
                    AcademicTermSerializer(term).data if term is not None else None
                ),
                'quota': quota_data,
                'summary': summary,
                'supervised_projects': filtered_items,
            },
            status=status.HTTP_200_OK,
        )


class SupervisionRequestRespondView(APIView):
    """POST /api/supervision-requests/:id/respond/"""

    permission_classes = [IsAuthenticated, IsFaculty]

    def post(self, request, pk: int):
        serializer = SupervisionRequestRespondSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        sup_request = respond_to_supervision_request(
            pk,
            request.user,
            action=serializer.validated_data['action'],
            note=serializer.validated_data.get('note', ''),
            self_confirm=serializer.validated_data.get('self_confirm', False),
        )
        sup_request.refresh_from_db()
        sup_request.project.refresh_from_db()
        term = sup_request.project.academic_term
        faculty = (
            with_faculty_quota_annotations(
                FacultyProfile.objects.select_related('user').filter(
                    pk=sup_request.faculty_id
                ),
                term,
            ).first()
        )
        return Response(
            {
                'supervision_request': SupervisionRequestSerializer(sup_request).data,
                'project': ProjectSerializer(sup_request.project).data,
                'quota': (
                    SupervisionFacultySummarySerializer(
                        faculty,
                        context={'academic_term': term},
                    ).data
                    if faculty is not None
                    else None
                ),
            },
            status=status.HTTP_200_OK,
        )


class FacultyConfirmAssignmentView(APIView):
    """POST /api/faculty/supervision-requests/:id/confirm/ — Faculty directly confirms own request."""

    permission_classes = [IsAuthenticated, IsFaculty]

    def post(self, request, pk: int):
        serializer = CoordinatorConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        assignment = faculty_confirm_supervision_assignment(
            pk,
            request.user,
            note=serializer.validated_data.get('note', ''),
        )
        assignment.source_request.refresh_from_db()
        assignment.project.refresh_from_db()
        term = assignment.project.academic_term
        faculty = (
            with_faculty_quota_annotations(
                FacultyProfile.objects.select_related('user').filter(
                    pk=assignment.faculty_id
                ),
                term,
            ).first()
        )
        return Response(
            {
                'assignment': SupervisionAssignmentSerializer(assignment).data,
                'supervision_request': SupervisionRequestSerializer(
                    assignment.source_request
                ).data,
                'project': ProjectSerializer(assignment.project).data,
                'quota': (
                    SupervisionFacultySummarySerializer(
                        faculty,
                        context={'academic_term': term},
                    ).data
                    if faculty is not None
                    else None
                ),
            },
            status=status.HTTP_200_OK,
        )


class CoordinatorPendingAssignmentsView(APIView):
    """
    GET /api/coordinator/pending-assignments/ — Lists FACULTY_ACCEPTED requests
    scoped strictly to the coordinator's authorized department, or across all
    departments for university Admins.
    """

    permission_classes = [IsAuthenticated, IsAdminOrCoordinator]

    def get(self, request):
        authorized_dept, coord_dept_key = require_coordinator_or_admin_scope(request.user)
        term = AcademicTerm.get_active_term()
        base_qs = SupervisionRequest.objects.filter(
            status=SupervisionRequest.Status.FACULTY_ACCEPTED,
        )
        if coord_dept_key is not None:
            base_qs = base_qs.filter(project__normalized_department=coord_dept_key)
        pending_qs = _annotated_supervision_requests(
            base_qs.order_by('responded_at', 'created_at', 'id'),
            term,
        )
        pending_list = list(pending_qs)
        return Response(
            {
                'authorized_department': authorized_dept,
                'active_term': (
                    AcademicTermSerializer(term).data if term is not None else None
                ),
                'pending_assignments': _serialize_requests_with_faculty_load(pending_list),
            },
            status=status.HTTP_200_OK,
        )


class CoordinatorConfirmAssignmentView(APIView):
    """POST /api/coordinator/supervision-requests/:id/confirm/"""

    permission_classes = [IsAuthenticated, IsAdminOrCoordinator]

    def post(self, request, pk: int):
        serializer = CoordinatorConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        assignment = confirm_supervision_assignment(
            pk,
            request.user,
            note=serializer.validated_data.get('note', ''),
        )
        assignment.source_request.refresh_from_db()
        assignment.project.refresh_from_db()
        return Response(
            {
                'assignment': SupervisionAssignmentSerializer(assignment).data,
                'supervision_request': SupervisionRequestSerializer(
                    assignment.source_request
                ).data,
                'project': ProjectSerializer(assignment.project).data,
            },
            status=status.HTTP_200_OK,
        )


class CoordinatorRejectAssignmentView(APIView):
    """POST /api/coordinator/supervision-requests/:id/reject/"""

    permission_classes = [IsAuthenticated, IsAdminOrCoordinator]

    def post(self, request, pk: int):
        serializer = CoordinatorRejectSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        sup_request = reject_supervision_assignment(
            pk,
            request.user,
            note=serializer.validated_data['note'],
        )
        sup_request.project.refresh_from_db()
        return Response(
            {
                'supervision_request': SupervisionRequestSerializer(sup_request).data,
                'project': ProjectSerializer(sup_request.project).data,
            },
            status=status.HTTP_200_OK,
        )


class FacultyMySupervisionsView(APIView):
    """
    GET /api/faculty/my-supervisions/ & /api/faculty/running-projects/ — Returns live
    faculty quota breakdown, unfiltered summary counts, and (optionally filtered by
    `?status=...&q=...`) supervised projects with milestone and defense progress.
    """

    permission_classes = [IsAuthenticated, IsFaculty]

    def get(self, request):
        from apps.teams.serializers import TeamStudentSummarySerializer

        term = AcademicTerm.get_active_term()
        profile, _ = FacultyProfile.objects.get_or_create(user=request.user)
        faculty = with_faculty_quota_annotations(
            FacultyProfile.objects.select_related('user').filter(pk=profile.pk),
            term,
        ).first()
        quota_data = SupervisionFacultySummarySerializer(
            faculty,
            context={'academic_term': term},
        ).data

        assignments_qs = (
            SupervisionAssignment.objects.select_related(
                'project__team',
                'project__academic_term',
                'project__source_opportunity',
                'confirmed_by',
                'source_request',
            )
            .filter(faculty=faculty, is_active=True)
            .exclude(project__status=Project.Status.WITHDRAWN)
            .order_by('-assigned_at', '-id')
        )
        if term is not None:
            assignments_qs = assignments_qs.filter(project__academic_term=term)
        assignments_list = list(assignments_qs)
        assigned_project_ids = {a.project_id for a in assignments_list}

        accepted_reqs_qs = (
            SupervisionRequest.objects.select_related(
                'project__team',
                'project__academic_term',
                'project__source_opportunity',
                'opportunity',
            )
            .filter(
                faculty=faculty,
                status=SupervisionRequest.Status.FACULTY_ACCEPTED,
            )
            .exclude(
                project__status__in=[
                    Project.Status.COMPLETED,
                    Project.Status.WITHDRAWN,
                ]
            )
            .exclude(project_id__in=assigned_project_ids)
            .order_by('-responded_at', '-id')
        )
        if term is not None:
            accepted_reqs_qs = accepted_reqs_qs.filter(project__academic_term=term)
        accepted_reqs_list = list(accepted_reqs_qs)

        all_project_ids = list(
            assigned_project_ids | {r.project_id for r in accepted_reqs_list}
        )
        all_team_ids = list(
            {a.project.team_id for a in assignments_list}
            | {r.project.team_id for r in accepted_reqs_list}
        )

        # Batch fetch team members cleanly (zero N+1)
        members_by_team: dict[int, list[dict]] = {}
        if all_team_ids:
            memberships = (
                TeamMembership.objects.select_related('student__user')
                .filter(team_id__in=all_team_ids, is_active=True)
                .order_by('role', 'joined_at', 'id')
            )
            for m in memberships:
                members_by_team.setdefault(m.team_id, []).append(
                    {
                        'id': m.id,
                        'role': m.role,
                        'role_display': m.get_role_display(),
                        'student': TeamStudentSummarySerializer(m.student).data,
                    }
                )

        # Batch compute milestone progress & latest submission timestamp per project
        latest_doc_by_project: dict[int, object] = {}
        milestone_stats_by_project: dict[int, dict] = {}
        if all_project_ids:
            for row in (
                DocumentVersion.objects.filter(project_id__in=all_project_ids)
                .values('project_id')
                .annotate(latest_at=Max('created_at'))
            ):
                latest_doc_by_project[row['project_id']] = row['latest_at']

            for ms_row in ProjectMilestone.objects.filter(
                project_id__in=all_project_ids
            ).values('project_id', 'status', 'submitted_at'):
                pid = ms_row['project_id']
                stats = milestone_stats_by_project.setdefault(
                    pid,
                    {
                        'total_count': 0,
                        'approved_count': 0,
                        'pending_review_count': 0,
                        'latest_submission_at': latest_doc_by_project.get(pid),
                    },
                )
                stats['total_count'] += 1
                if ms_row['status'] == ProjectMilestone.Status.APPROVED:
                    stats['approved_count'] += 1
                elif ms_row['status'] == ProjectMilestone.Status.SUBMITTED:
                    stats['pending_review_count'] += 1
                sub_at = ms_row['submitted_at']
                if sub_at is not None and (
                    stats['latest_submission_at'] is None
                    or sub_at > stats['latest_submission_at']
                ):
                    stats['latest_submission_at'] = sub_at

        # Batch fetch latest active (non-cancelled) defense session per project
        defense_by_project: dict[int, dict] = {}
        if all_project_ids:
            defenses_qs = (
                DefenseSession.objects.filter(project_id__in=all_project_ids)
                .exclude(status=DefenseSession.Status.CANCELLED)
                .annotate(
                    panel_count_ann=Count('panel_members', distinct=True),
                    evals_count_ann=Count('evaluations', distinct=True),
                )
                .order_by('-created_at', '-id')
            )
            for ds in defenses_qs:
                if ds.project_id not in defense_by_project:
                    defense_by_project[ds.project_id] = {
                        'id': ds.id,
                        'scheduled_at': ds.scheduled_at,
                        'location_or_link': ds.location_or_link,
                        'status': ds.status,
                        'status_display': ds.get_status_display(),
                        'panel_count': ds.panel_count_ann,
                        'submitted_evaluations_count': ds.evals_count_ann,
                    }

        def _empty_ms_summary(pid: int) -> dict:
            return milestone_stats_by_project.get(
                pid,
                {
                    'total_count': 0,
                    'approved_count': 0,
                    'pending_review_count': 0,
                    'latest_submission_at': latest_doc_by_project.get(pid),
                },
            )

        all_items: list[dict] = []

        for assignment in assignments_list:
            proj = assignment.project
            def_session = defense_by_project.get(proj.pk)
            all_items.append(
                {
                    'id': f'assignment-{assignment.id}',
                    'supervision_request_id': assignment.source_request_id,
                    'supervision_state': 'CONFIRMED',
                    'project': {
                        'id': proj.id,
                        'title': proj.title,
                        'problem_summary': proj.problem_summary,
                        'keywords': proj.keywords,
                        'project_type': proj.project_type,
                        'project_type_display': proj.get_project_type_display(),
                        'status': proj.status,
                        'status_display': proj.get_status_display(),
                        'department': proj.department,
                        'academic_term_name': proj.academic_term.name,
                        'source_opportunity': (
                            ProjectOpportunityBriefSerializer(proj.source_opportunity).data
                            if proj.source_opportunity_id
                            else None
                        ),
                    },
                    'team': {
                        'id': proj.team.id,
                        'name': proj.team.name,
                        'department': proj.team.department,
                        'status': proj.team.status,
                        'members': members_by_team.get(proj.team_id, []),
                    },
                    'milestone_summary': _empty_ms_summary(proj.pk),
                    'defense_session': def_session,
                    'can_schedule_defense': (
                        proj.status == Project.Status.FINAL_SUBMITTED
                        and def_session is None
                    ),
                    'confirmed_by_name': assignment.confirmed_by.full_name,
                    'assigned_at': assignment.assigned_at,
                    'accepted_at': (
                        assignment.source_request.responded_at
                        if assignment.source_request_id
                        else None
                    ),
                    'faculty_note': (
                        assignment.source_request.faculty_note
                        if assignment.source_request_id
                        else ''
                    ),
                }
            )

        for req in accepted_reqs_list:
            proj = req.project
            opp = req.opportunity or proj.source_opportunity
            all_items.append(
                {
                    'id': f'request-{req.id}',
                    'supervision_request_id': req.id,
                    'supervision_state': 'PENDING_COORDINATOR',
                    'project': {
                        'id': proj.id,
                        'title': proj.title,
                        'problem_summary': proj.problem_summary,
                        'keywords': proj.keywords,
                        'project_type': proj.project_type,
                        'project_type_display': proj.get_project_type_display(),
                        'status': proj.status,
                        'status_display': proj.get_status_display(),
                        'department': proj.department,
                        'academic_term_name': proj.academic_term.name,
                        'source_opportunity': (
                            ProjectOpportunityBriefSerializer(opp).data
                            if opp is not None
                            else None
                        ),
                    },
                    'team': {
                        'id': proj.team.id,
                        'name': proj.team.name,
                        'department': proj.team.department,
                        'status': proj.team.status,
                        'members': members_by_team.get(proj.team_id, []),
                    },
                    'milestone_summary': _empty_ms_summary(proj.pk),
                    'defense_session': defense_by_project.get(proj.pk),
                    'can_schedule_defense': False,
                    'confirmed_by_name': None,
                    'assigned_at': None,
                    'accepted_at': req.responded_at or req.created_at,
                    'faculty_note': req.faculty_note,
                }
            )

        summary = {
            'total_count': len(all_items),
            'confirmed_count': sum(
                1 for item in all_items if item['supervision_state'] == 'CONFIRMED'
            ),
            'pending_coordinator_count': sum(
                1 for item in all_items if item['supervision_state'] == 'PENDING_COORDINATOR'
            ),
            'needs_review_count': sum(
                1 for item in all_items if item['milestone_summary']['pending_review_count'] > 0
            ),
            'final_submitted_count': sum(
                1
                for item in all_items
                if item['project']['status'] == Project.Status.FINAL_SUBMITTED
            ),
            'defense_scheduled_count': sum(
                1
                for item in all_items
                if item['project']['status']
                in (Project.Status.DEFENSE_SCHEDULED, Project.Status.DEFENSE_EVALUATION)
            ),
            'completed_count': sum(
                1 for item in all_items if item['project']['status'] == Project.Status.COMPLETED
            ),
        }

        filtered_items = all_items
        raw_status = (request.query_params.get('status') or '').strip().upper()
        if raw_status and raw_status != 'ALL':
            status_tokens = {tok.strip() for tok in raw_status.split(',') if tok.strip()}
            matched: list[dict] = []
            for item in filtered_items:
                if 'NEEDS_REVIEW' in status_tokens and item['milestone_summary']['pending_review_count'] > 0:
                    matched.append(item)
                elif item['project']['status'] in status_tokens:
                    matched.append(item)
                elif item['supervision_state'] in status_tokens:
                    matched.append(item)
            filtered_items = matched

        raw_q = ' '.join((request.query_params.get('q') or '').strip().split()).lower()
        if raw_q:
            q_matched: list[dict] = []
            for item in filtered_items:
                haystacks = [
                    (item['project']['title'] or '').lower(),
                    (item['team']['name'] or '').lower(),
                ]
                for mem in item['team']['members']:
                    st = mem['student']
                    haystacks.append((st.get('full_name') or '').lower())
                    haystacks.append((st.get('student_id') or '').lower())
                if any(raw_q in text for text in haystacks if text):
                    q_matched.append(item)
            filtered_items = q_matched

        return Response(
            {
                'active_term': (
                    AcademicTermSerializer(term).data if term is not None else None
                ),
                'quota': quota_data,
                'summary': summary,
                'supervised_projects': filtered_items,
            },
            status=status.HTTP_200_OK,
        )
