from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import FacultyProfile, StudentProfile, UserRole
from apps.accounts.permissions import IsAdminOrCoordinator, IsFaculty, IsStudent
from apps.teams.models import normalize_department_key
from apps.teams.services import get_student_profile_or_error

from .models import (
    AcademicTerm,
    DocumentVersion,
    MilestoneTemplate,
    Project,
    ProjectMilestone,
)
from .serializers import AcademicTermSerializer, ProjectSerializer
from .services import require_coordinator_or_admin_scope
from .submission_serializers import (
    DocumentVersionSerializer,
    MilestoneFeedbackSerializer,
    MilestoneReviewInputSerializer,
    MilestoneTemplatePatchSerializer,
    MilestoneTemplateSerializer,
    MilestoneTemplateWriteSerializer,
    ProjectMilestoneSerializer,
)
from .submission_services import (
    collect_known_departments,
    ensure_project_milestones,
    get_faculty_pending_reviews,
    get_student_submission_activity,
    project_allows_submissions,
    review_milestone,
    submit_milestone_document,
    user_can_access_project_submissions,
)


def _fetch_hydrated_milestone(milestone_id: int) -> ProjectMilestone:
    return (
        ProjectMilestone.objects.select_related('project', 'template')
        .prefetch_related('versions__uploaded_by', 'feedback_entries__author', 'feedback_entries__document_version')
        .get(pk=milestone_id)
    )


class MilestoneTemplateListCreateView(APIView):
    """
    GET /api/milestone-templates/ — Lists milestone templates scoped by role.
    POST /api/milestone-templates/ — Coordinator (own dept) or Admin (any dept) creates template.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        active_term = AcademicTerm.get_active_term()
        academic_terms = list(AcademicTerm.objects.all())
        qs = MilestoneTemplate.objects.select_related('academic_term', 'created_by').all()

        term_param = request.query_params.get('term_id', '').strip()
        if term_param:
            try:
                qs = qs.filter(academic_term_id=int(term_param))
            except ValueError as exc:
                raise ValidationError({'term_id': 'Invalid term_id parameter.'}) from exc

        dept_param = request.query_params.get('department', '').strip()
        authorized_dept: str | None = None
        departments: list[str] = []

        if user.role == UserRole.ADMIN:
            if dept_param:
                qs = qs.filter(normalized_department=normalize_department_key(dept_param))
            departments = collect_known_departments()
        elif user.role == UserRole.COORDINATOR:
            authorized_dept, coord_dept_key = require_coordinator_or_admin_scope(user)
            qs = qs.filter(normalized_department=coord_dept_key)
            departments = [authorized_dept] if authorized_dept else []
        else:
            qs = qs.filter(is_active=True)
            if dept_param:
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
                'templates': MilestoneTemplateSerializer(qs.order_by('order', 'id'), many=True).data,
            },
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        if request.user.role not in (UserRole.ADMIN, UserRole.COORDINATOR):
            raise PermissionDenied('Administrator or Coordinator access is required.')

        authorized_dept, coord_dept_key = require_coordinator_or_admin_scope(request.user)
        serializer = MilestoneTemplateWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        raw_dept = data.get('department', '').strip()
        if coord_dept_key is not None:
            if raw_dept and normalize_department_key(raw_dept) != coord_dept_key:
                raise PermissionDenied(
                    f'Coordinators can only create milestone templates for {authorized_dept}.'
                )
            target_dept = authorized_dept
        else:
            if not raw_dept:
                raise ValidationError({'department': 'Department is required.'})
            target_dept = raw_dept

        term_id = data.get('academic_term_id')
        if term_id is not None:
            term = AcademicTerm.objects.get(pk=term_id)
        else:
            term = AcademicTerm.get_active_term()
            if term is None:
                raise ValidationError({'academic_term_id': 'No active academic term configured.'})

        template = MilestoneTemplate.objects.create(
            department=target_dept,
            academic_term=term,
            title=data['title'],
            description=data.get('description', ''),
            order=data.get('order', 1),
            due_date=data.get('due_date'),
            stage_kind=data.get('stage_kind', MilestoneTemplate._meta.get_field('stage_kind').default),
            weight_percentage=data.get('weight_percentage', 0),
            is_active=data.get('is_active', True),
            created_by=request.user,
        )
        return Response(
            {'template': MilestoneTemplateSerializer(template).data},
            status=status.HTTP_201_CREATED,
        )


class MilestoneTemplateDetailView(APIView):
    """PATCH/DELETE /api/milestone-templates/:id/ — Scoped to Coordinator (own dept) or Admin."""

    permission_classes = [IsAuthenticated, IsAdminOrCoordinator]

    def _get_scoped_template(self, request, pk: int) -> MilestoneTemplate:
        template = get_object_or_404(MilestoneTemplate, pk=pk)
        authorized_dept, coord_dept_key = require_coordinator_or_admin_scope(request.user)
        if coord_dept_key is not None and template.normalized_department != coord_dept_key:
            raise PermissionDenied(
                f'Coordinators can only modify milestone templates in {authorized_dept}.'
            )
        return template

    def patch(self, request, pk: int):
        template = self._get_scoped_template(request, pk)
        authorized_dept, coord_dept_key = require_coordinator_or_admin_scope(request.user)

        serializer = MilestoneTemplatePatchSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        if 'department' in data:
            new_dept = data['department'].strip()
            if not new_dept:
                raise ValidationError({'department': 'Department name cannot be empty.'})
            if coord_dept_key is not None and normalize_department_key(new_dept) != coord_dept_key:
                raise PermissionDenied(
                    f'Coordinators can only assign templates to {authorized_dept}.'
                )
            template.department = new_dept

        if 'academic_term_id' in data and data['academic_term_id'] is not None:
            template.academic_term = AcademicTerm.objects.get(pk=data['academic_term_id'])

        for field in (
            'title',
            'description',
            'order',
            'due_date',
            'stage_kind',
            'weight_percentage',
            'is_active',
        ):
            if field in data:
                setattr(template, field, data[field])

        template.save()
        return Response(
            {'template': MilestoneTemplateSerializer(template).data},
            status=status.HTTP_200_OK,
        )

    def delete(self, request, pk: int):
        template = self._get_scoped_template(request, pk)
        template.delete()
        return Response(
            {'detail': 'Milestone template deleted.'},
            status=status.HTTP_200_OK,
        )


class ProjectMilestonesView(APIView):
    """GET /api/projects/:id/milestones/ — Hydrated milestones, immutable versions & feedback."""

    permission_classes = [IsAuthenticated]

    def get(self, request, pk: int):
        project = get_object_or_404(
            Project.objects.select_related('team', 'academic_term', 'source_opportunity'),
            pk=pk,
        )
        if not user_can_access_project_submissions(request.user, project):
            raise PermissionDenied('You do not have permission to view milestones for this project.')

        if project_allows_submissions(project) and not project.milestones.exists():
            ensure_project_milestones(project)

        milestones = list(
            project.milestones.select_related('template')
            .prefetch_related(
                'versions__uploaded_by',
                'feedback_entries__author',
                'feedback_entries__document_version',
            )
            .order_by('order', 'id')
        )
        return Response(
            {
                'project': ProjectSerializer(project).data,
                'milestones': ProjectMilestoneSerializer(milestones, many=True).data,
            },
            status=status.HTTP_200_OK,
        )


class ProjectMilestoneSubmitView(APIView):
    """POST /api/projects/:id/milestones/:milestone_id/submit/ — Multipart upload creating immutable vN."""

    permission_classes = [IsAuthenticated, IsStudent]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request, pk: int, milestone_id: int):
        uploaded_file = request.FILES.get('file')
        change_notes = request.data.get('change_notes', '')
        version, milestone, project = submit_milestone_document(
            project_id=pk,
            milestone_id=milestone_id,
            acting_user=request.user,
            uploaded_file=uploaded_file,
            change_notes=str(change_notes or ''),
        )
        project.refresh_from_db()
        hydrated_milestone = _fetch_hydrated_milestone(milestone.pk)
        return Response(
            {
                'version': DocumentVersionSerializer(version).data,
                'milestone': ProjectMilestoneSerializer(hydrated_milestone).data,
                'project': ProjectSerializer(project).data,
            },
            status=status.HTTP_201_CREATED,
        )


class ProjectMilestoneReviewView(APIView):
    """POST /api/projects/:id/milestones/:milestone_id/review/ — Supervisor/Coordinator/Admin review."""

    permission_classes = [IsAuthenticated]

    def post(self, request, pk: int, milestone_id: int):
        serializer = MilestoneReviewInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        feedback, milestone, project = review_milestone(
            project_id=pk,
            milestone_id=milestone_id,
            acting_user=request.user,
            action=serializer.validated_data['action'],
            comment=serializer.validated_data.get('comment', ''),
            document_version_id=serializer.validated_data.get('document_version_id'),
        )
        project.refresh_from_db()
        hydrated_milestone = _fetch_hydrated_milestone(milestone.pk)
        return Response(
            {
                'feedback': MilestoneFeedbackSerializer(feedback).data,
                'milestone': ProjectMilestoneSerializer(hydrated_milestone).data,
                'project': ProjectSerializer(project).data,
            },
            status=status.HTTP_200_OK,
        )


class DocumentVersionDownloadView(APIView):
    """GET /api/document-versions/:id/download/ — Permission-checked private file stream."""

    permission_classes = [IsAuthenticated]

    def get(self, request, pk: int):
        version = get_object_or_404(
            DocumentVersion.objects.select_related('project__team', 'milestone'),
            pk=pk,
        )
        if not user_can_access_project_submissions(request.user, version.project):
            raise PermissionDenied('You do not have permission to download this document version.')

        try:
            file_handle = version.file.open('rb')
        except (FileNotFoundError, ValueError) as exc:
            raise Http404('Document file could not be located on storage.') from exc

        return FileResponse(
            file_handle,
            as_attachment=True,
            filename=version.original_filename,
            content_type=version.mime_type or 'application/octet-stream',
        )


class MySubmissionActivityView(APIView):
    """GET /api/projects/my/activity/?range=12w|6m — Live DB submission metrics."""

    permission_classes = [IsAuthenticated, IsStudent]

    def get(self, request):
        student = get_student_profile_or_error(request.user)
        range_key = request.query_params.get('range', '12w')
        data = get_student_submission_activity(student, range_key=range_key)
        return Response(data, status=status.HTTP_200_OK)


class FacultyPendingReviewsView(APIView):
    """GET /api/faculty/pending-reviews/ — SUBMITTED milestones awaiting supervisor feedback."""

    permission_classes = [IsAuthenticated, IsFaculty]

    def get(self, request):
        milestones = get_faculty_pending_reviews(request.user)
        items = []
        for ms in milestones:
            latest_ver = ms.versions.order_by('-version_number', '-id').first()
            proj = ms.project
            items.append(
                {
                    'id': ms.id,
                    'title': ms.title,
                    'order': ms.order,
                    'stage_kind': ms.stage_kind,
                    'stage_kind_display': ms.get_stage_kind_display(),
                    'status': ms.status,
                    'status_display': ms.get_status_display(),
                    'due_date': ms.due_date,
                    'submitted_at': ms.submitted_at,
                    'versions_count': ms.versions.count(),
                    'project': {
                        'id': proj.id,
                        'title': proj.title,
                        'project_type': proj.project_type,
                        'project_type_display': proj.get_project_type_display(),
                        'status': proj.status,
                        'status_display': proj.get_status_display(),
                        'department': proj.department,
                        'academic_term_name': proj.academic_term.name,
                    },
                    'team_name': proj.team.name,
                    'latest_version': (
                        DocumentVersionSerializer(latest_ver).data
                        if latest_ver is not None
                        else None
                    ),
                }
            )
        return Response({'pending_reviews': items}, status=status.HTTP_200_OK)
