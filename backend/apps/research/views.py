from django.db import IntegrityError
from django.db.models import Q, TextField, Value
from django.db.models.functions import Cast, Concat
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import (
    FacultyProfile,
    NotificationType,
    StudentProfile,
    UserRole,
)
from apps.accounts.notifications import create_notification
from apps.accounts.permissions import IsFaculty, IsStudent, require_roles
from apps.teams.models import InvitationStatus, TeamInvitation, TeamStatus, normalize_department_key
from apps.teams.services import (
    evaluate_team_compliance,
    get_active_membership,
    send_invitation,
    team_has_active_project_or_request,
)

from .models import (
    ApplicationStatus,
    MIN_THESIS_SEMESTER,
    OpportunityApplication,
    OpportunityStatus,
    PosterRole,
    ResearchOpportunity,
    extract_semester_number,
)
from .permissions import IsOpportunityOwner
from .serializers import (
    OpportunityApplicationCreateSerializer,
    OpportunityApplicationRespondSerializer,
    OpportunityApplicationSerializer,
    OpportunityStatusSerializer,
    ResearchOpportunitySerializer,
    ResearchOpportunityWriteSerializer,
)


def _active_opportunities_queryset():
    return (
        ResearchOpportunity.objects.select_related('faculty__user', 'student__user')
        .filter(
            Q(
                poster_role=PosterRole.FACULTY,
                faculty__user__is_active=True,
                faculty__user__role=UserRole.FACULTY,
            )
            | Q(
                poster_role=PosterRole.STUDENT,
                student__user__is_active=True,
                student__user__role=UserRole.STUDENT,
            )
        )
        .order_by('-created_at', '-id')
    )


def _open_opportunities_queryset():
    return _active_opportunities_queryset().filter(status=OpportunityStatus.OPEN)


def _get_opportunity_owner_user(opportunity: ResearchOpportunity):
    if opportunity.poster_role == PosterRole.FACULTY and opportunity.faculty_id:
        return opportunity.faculty.user
    if opportunity.poster_role == PosterRole.STUDENT and opportunity.student_id:
        return opportunity.student.user
    return None


class ResearchOpportunityListView(APIView):
    """
    Read-only discovery endpoint for authenticated users across the university
    to browse all OPEN research opportunities published by faculty or students.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        status_param = request.query_params.get('status', '').strip().upper()
        include_closed = (
            request.query_params.get('include_closed', '').strip().lower()
            in ('1', 'true', 'yes')
        )
        if request.user.role == UserRole.ADMIN and (include_closed or status_param == 'ALL'):
            base_qs = _active_opportunities_queryset()
        elif request.user.role == UserRole.ADMIN and status_param in (
            OpportunityStatus.OPEN,
            OpportunityStatus.CLOSED,
        ):
            base_qs = _active_opportunities_queryset().filter(status=status_param)
        else:
            base_qs = _open_opportunities_queryset()
        faculty_depts = base_qs.filter(poster_role=PosterRole.FACULTY).values_list(
            'faculty__department',
            flat=True,
        )
        student_depts = base_qs.filter(poster_role=PosterRole.STUDENT).values_list(
            'student__department',
            flat=True,
        )
        departments = sorted(
            {
                dept.strip()
                for dept in list(faculty_depts) + list(student_depts)
                if dept and dept.strip()
            }
        )

        faculty_count = base_qs.filter(poster_role=PosterRole.FACULTY).count()
        student_count = base_qs.filter(poster_role=PosterRole.STUDENT).count()

        queryset = base_qs
        search = request.query_params.get('search', '').strip()
        department = request.query_params.get('department', '').strip()
        faculty_id = request.query_params.get('faculty', '').strip()
        poster_role = (
            request.query_params.get('poster_role')
            or request.query_params.get('author_role')
            or ''
        ).strip().upper()

        if poster_role and poster_role != 'ALL':
            if poster_role in (PosterRole.FACULTY, PosterRole.STUDENT):
                queryset = queryset.filter(poster_role=poster_role)
            else:
                queryset = queryset.none()

        if department:
            queryset = queryset.filter(
                Q(
                    poster_role=PosterRole.FACULTY,
                    faculty__department__iexact=department,
                )
                | Q(
                    poster_role=PosterRole.STUDENT,
                    student__department__iexact=department,
                )
            )

        if faculty_id:
            if faculty_id.isdigit():
                queryset = queryset.filter(
                    poster_role=PosterRole.FACULTY,
                    faculty_id=int(faculty_id),
                )
            else:
                queryset = queryset.none()

        if search:
            queryset = queryset.annotate(
                faculty_full_name=Concat(
                    'faculty__user__first_name',
                    Value(' '),
                    'faculty__user__last_name',
                ),
                student_full_name=Concat(
                    'student__user__first_name',
                    Value(' '),
                    'student__user__last_name',
                ),
                skills_text=Cast('required_skills', output_field=TextField()),
            ).filter(
                Q(title__icontains=search)
                | Q(research_area__icontains=search)
                | Q(skills_text__icontains=search)
                | Q(faculty__user__first_name__icontains=search)
                | Q(faculty__user__last_name__icontains=search)
                | Q(faculty_full_name__icontains=search)
                | Q(student__user__first_name__icontains=search)
                | Q(student__user__last_name__icontains=search)
                | Q(student_full_name__icontains=search)
            )

        serializer = ResearchOpportunitySerializer(
            queryset,
            many=True,
            context={'request': request},
        )
        return Response(
            {
                'opportunities': serializer.data,
                'departments': departments,
                'counts': {
                    'all': faculty_count + student_count,
                    'faculty': faculty_count,
                    'student': student_count,
                },
            },
            status=status.HTTP_200_OK,
        )


class ResearchOpportunityDetailView(APIView):
    """
    Detail endpoint for a single OPEN research opportunity (or closed opportunity if viewed
    by its publishing faculty/student owner or Admin). Admins can also PATCH, PUT, or DELETE
    any research opportunity across the platform.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request, pk: int):
        opportunity = get_object_or_404(
            _active_opportunities_queryset(),
            pk=pk,
        )
        is_admin = request.user.role == UserRole.ADMIN
        is_faculty_owner = (
            request.user.role == UserRole.FACULTY
            and opportunity.poster_role == PosterRole.FACULTY
            and opportunity.faculty_id
            and opportunity.faculty.user_id == request.user.id
        )
        is_student_owner = (
            request.user.role == UserRole.STUDENT
            and opportunity.poster_role == PosterRole.STUDENT
            and opportunity.student_id
            and opportunity.student.user_id == request.user.id
        )
        if opportunity.status != OpportunityStatus.OPEN and not (
            is_admin or is_faculty_owner or is_student_owner
        ):
            return Response(
                {'detail': 'Research opportunity not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        return Response(
            {
                'opportunity': ResearchOpportunitySerializer(
                    opportunity,
                    context={'request': request},
                ).data
            },
            status=status.HTTP_200_OK,
        )

    def _update_opportunity(self, request, pk: int, *, partial: bool):
        if request.user.role != UserRole.ADMIN:
            return self.http_method_not_allowed(request)
        opportunity = get_object_or_404(
            ResearchOpportunity.objects.select_related('faculty__user', 'student__user'),
            pk=pk,
        )
        serializer = ResearchOpportunityWriteSerializer(
            instance=opportunity,
            data=request.data,
            partial=partial,
        )
        serializer.is_valid(raise_exception=True)
        updated = serializer.save()
        return Response(
            {
                'opportunity': ResearchOpportunitySerializer(
                    updated,
                    context={'request': request},
                ).data
            },
            status=status.HTTP_200_OK,
        )

    def patch(self, request, pk: int):
        return self._update_opportunity(request, pk, partial=True)

    def put(self, request, pk: int):
        return self._update_opportunity(request, pk, partial=False)

    def delete(self, request, pk: int):
        if request.user.role != UserRole.ADMIN:
            return self.http_method_not_allowed(request)
        opportunity = get_object_or_404(ResearchOpportunity, pk=pk)
        opportunity.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class FacultyOpportunityListCreateView(APIView):
    """Allows an authenticated faculty member to list and publish their own opportunities."""

    permission_classes = [IsAuthenticated, IsFaculty]

    def get(self, request):
        profile, _ = FacultyProfile.objects.get_or_create(user=request.user)
        queryset = (
            ResearchOpportunity.objects.select_related('faculty__user', 'student__user')
            .filter(poster_role=PosterRole.FACULTY, faculty=profile)
            .order_by('-created_at', '-id')
        )
        return Response(
            {
                'opportunities': ResearchOpportunitySerializer(
                    queryset,
                    many=True,
                    context={'request': request},
                ).data
            },
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        profile, _ = FacultyProfile.objects.get_or_create(user=request.user)
        serializer = ResearchOpportunityWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        opportunity = serializer.save(
            poster_role=PosterRole.FACULTY,
            faculty=profile,
            student=None,
        )
        return Response(
            {
                'opportunity': ResearchOpportunitySerializer(
                    opportunity,
                    context={'request': request},
                ).data
            },
            status=status.HTTP_201_CREATED,
        )


class FacultyOpportunityDetailView(APIView):
    """Allows the publishing faculty member (or university Admin) to view, edit, or delete an opportunity."""

    permission_classes = [
        IsAuthenticated,
        require_roles(UserRole.FACULTY, UserRole.ADMIN),
        IsOpportunityOwner,
    ]

    def get_opportunity(self, request, pk: int) -> ResearchOpportunity:
        opportunity = get_object_or_404(
            ResearchOpportunity.objects.select_related('faculty__user', 'student__user'),
            pk=pk,
        )
        self.check_object_permissions(request, opportunity)
        return opportunity

    def get(self, request, pk: int):
        opportunity = self.get_opportunity(request, pk)
        return Response(
            {
                'opportunity': ResearchOpportunitySerializer(
                    opportunity,
                    context={'request': request},
                ).data
            },
            status=status.HTTP_200_OK,
        )

    def patch(self, request, pk: int):
        opportunity = self.get_opportunity(request, pk)
        serializer = ResearchOpportunityWriteSerializer(
            instance=opportunity,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        updated = serializer.save()
        return Response(
            {
                'opportunity': ResearchOpportunitySerializer(
                    updated,
                    context={'request': request},
                ).data
            },
            status=status.HTTP_200_OK,
        )

    def put(self, request, pk: int):
        opportunity = self.get_opportunity(request, pk)
        serializer = ResearchOpportunityWriteSerializer(
            instance=opportunity,
            data=request.data,
            partial=False,
        )
        serializer.is_valid(raise_exception=True)
        updated = serializer.save()
        return Response(
            {
                'opportunity': ResearchOpportunitySerializer(
                    updated,
                    context={'request': request},
                ).data
            },
            status=status.HTTP_200_OK,
        )

    def delete(self, request, pk: int):
        opportunity = self.get_opportunity(request, pk)
        opportunity.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class FacultyOpportunityStatusView(APIView):
    """Allows the publishing faculty member or Admin to close or reopen an opportunity."""

    permission_classes = [
        IsAuthenticated,
        require_roles(UserRole.FACULTY, UserRole.ADMIN),
        IsOpportunityOwner,
    ]

    def patch(self, request, pk: int):
        opportunity = get_object_or_404(
            ResearchOpportunity.objects.select_related('faculty__user', 'student__user'),
            pk=pk,
        )
        self.check_object_permissions(request, opportunity)

        serializer = OpportunityStatusSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        opportunity.status = serializer.validated_data['status']
        opportunity.save(update_fields=['status', 'updated_at'])
        return Response(
            {
                'opportunity': ResearchOpportunitySerializer(
                    opportunity,
                    context={'request': request},
                ).data
            },
            status=status.HTTP_200_OK,
        )


class StudentOpportunityListCreateView(APIView):
    """Allows an authenticated student to list and publish their own research opportunities."""

    permission_classes = [IsAuthenticated, IsStudent]

    def _get_student_profile(self, user) -> StudentProfile | None:
        return StudentProfile.objects.filter(user=user).first()

    def get(self, request):
        profile = self._get_student_profile(request.user)
        if profile is None:
            return Response({'opportunities': []}, status=status.HTTP_200_OK)
        queryset = (
            ResearchOpportunity.objects.select_related('faculty__user', 'student__user')
            .filter(poster_role=PosterRole.STUDENT, student=profile)
            .order_by('-created_at', '-id')
        )
        return Response(
            {
                'opportunities': ResearchOpportunitySerializer(
                    queryset,
                    many=True,
                    context={'request': request},
                ).data
            },
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        profile = self._get_student_profile(request.user)
        if profile is None:
            return Response(
                {'detail': 'Student profile is required before posting a research topic.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        serializer = ResearchOpportunityWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        opportunity = serializer.save(
            poster_role=PosterRole.STUDENT,
            student=profile,
            faculty=None,
        )
        return Response(
            {
                'opportunity': ResearchOpportunitySerializer(
                    opportunity,
                    context={'request': request},
                ).data
            },
            status=status.HTTP_201_CREATED,
        )


class StudentOpportunityDetailView(APIView):
    """Allows the publishing student (or Admin) to view, update, or delete the research topic."""

    permission_classes = [
        IsAuthenticated,
        require_roles(UserRole.STUDENT, UserRole.ADMIN),
        IsOpportunityOwner,
    ]

    def get_opportunity(self, request, pk: int) -> ResearchOpportunity:
        opportunity = get_object_or_404(
            ResearchOpportunity.objects.select_related('faculty__user', 'student__user'),
            pk=pk,
        )
        self.check_object_permissions(request, opportunity)
        return opportunity

    def get(self, request, pk: int):
        opportunity = self.get_opportunity(request, pk)
        return Response(
            {
                'opportunity': ResearchOpportunitySerializer(
                    opportunity,
                    context={'request': request},
                ).data
            },
            status=status.HTTP_200_OK,
        )

    def patch(self, request, pk: int):
        opportunity = self.get_opportunity(request, pk)
        serializer = ResearchOpportunityWriteSerializer(
            instance=opportunity,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        updated = serializer.save()
        return Response(
            {
                'opportunity': ResearchOpportunitySerializer(
                    updated,
                    context={'request': request},
                ).data
            },
            status=status.HTTP_200_OK,
        )

    def put(self, request, pk: int):
        opportunity = self.get_opportunity(request, pk)
        serializer = ResearchOpportunityWriteSerializer(
            instance=opportunity,
            data=request.data,
            partial=False,
        )
        serializer.is_valid(raise_exception=True)
        updated = serializer.save()
        return Response(
            {
                'opportunity': ResearchOpportunitySerializer(
                    updated,
                    context={'request': request},
                ).data
            },
            status=status.HTTP_200_OK,
        )

    def delete(self, request, pk: int):
        opportunity = self.get_opportunity(request, pk)
        opportunity.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class StudentOpportunityStatusView(APIView):
    """Allows the publishing student or Admin to close or reopen the research opportunity."""

    permission_classes = [
        IsAuthenticated,
        require_roles(UserRole.STUDENT, UserRole.ADMIN),
        IsOpportunityOwner,
    ]

    def patch(self, request, pk: int):
        opportunity = get_object_or_404(
            ResearchOpportunity.objects.select_related('faculty__user', 'student__user'),
            pk=pk,
        )
        self.check_object_permissions(request, opportunity)

        serializer = OpportunityStatusSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        opportunity.status = serializer.validated_data['status']
        opportunity.save(update_fields=['status', 'updated_at'])
        return Response(
            {
                'opportunity': ResearchOpportunitySerializer(
                    opportunity,
                    context={'request': request},
                ).data
            },
            status=status.HTTP_200_OK,
        )


class OpportunityApplyView(APIView):
    """
    Allows an authenticated student to submit an application to an OPEN research
    opportunity. Thesis applications require semester 9th or above.
    """

    permission_classes = [IsAuthenticated, IsStudent]

    def post(self, request, pk: int):
        student = StudentProfile.objects.select_related('user').filter(user=request.user).first()
        if student is None:
            return Response(
                {'detail': 'Student academic profile is required before applying.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        opportunity = get_object_or_404(
            _open_opportunities_queryset(),
            pk=pk,
        )

        if opportunity.poster_role == PosterRole.STUDENT and opportunity.student_id == student.pk:
            return Response(
                {'detail': 'You cannot apply to a research opportunity that you published.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = OpportunityApplicationCreateSerializer(
            data=request.data,
            context={'student': student},
        )
        serializer.is_valid(raise_exception=True)

        existing = OpportunityApplication.objects.filter(
            opportunity=opportunity,
            applicant_student=student,
            status__in=[ApplicationStatus.PENDING, ApplicationStatus.ACCEPTED],
        ).first()
        if existing is not None:
            return Response(
                {
                    'detail': (
                        f'You already have a {existing.get_status_display().lower()} application '
                        'for this research opportunity.'
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        active_membership = get_active_membership(student)
        try:
            application = OpportunityApplication.objects.create(
                opportunity=opportunity,
                applicant_student=student,
                team=active_membership.team if active_membership is not None else None,
                application_type=serializer.validated_data['application_type'],
                semester_number=serializer.validated_data['semester_number'],
                cover_message=serializer.validated_data['cover_message'],
                status=ApplicationStatus.PENDING,
            )
        except IntegrityError:
            return Response(
                {'detail': 'An active application already exists for this opportunity.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        owner_user = _get_opportunity_owner_user(opportunity)
        if owner_user is not None:
            owner_link = (
                '/faculty/opportunities'
                if opportunity.poster_role == PosterRole.FACULTY
                else f'/opportunities/{opportunity.id}'
            )
            create_notification(
                recipient=owner_user,
                actor=request.user,
                notification_type=NotificationType.OPPORTUNITY_APPLICATION,
                title=f'New {application.get_application_type_display()} Application',
                message=(
                    f'{request.user.full_name} applied ({application.get_application_type_display()}) '
                    f'to "{opportunity.title}".'
                ),
                link=owner_link,
            )

        return Response(
            {'application': OpportunityApplicationSerializer(application).data},
            status=status.HTTP_201_CREATED,
        )


class StudentApplicationListView(APIView):
    """Lists all research opportunity applications submitted by the signed-in student."""

    permission_classes = [IsAuthenticated, IsStudent]

    def get(self, request):
        student = StudentProfile.objects.filter(user=request.user).first()
        if student is None:
            return Response(
                {
                    'applications': [],
                    'semester_number': None,
                    'eligible_for_thesis': False,
                },
                status=status.HTTP_200_OK,
            )

        semester_number = extract_semester_number(student.batch_or_semester)
        queryset = (
            OpportunityApplication.objects.select_related(
                'opportunity',
                'applicant_student__user',
                'team',
                'reviewed_by',
            )
            .filter(applicant_student=student)
            .order_by('-created_at', '-id')
        )
        return Response(
            {
                'applications': OpportunityApplicationSerializer(queryset, many=True).data,
                'semester_number': semester_number,
                'eligible_for_thesis': bool(
                    semester_number is not None and semester_number >= MIN_THESIS_SEMESTER
                ),
            },
            status=status.HTTP_200_OK,
        )


class OpportunityApplicationWithdrawView(APIView):
    """Allows the applying student to withdraw a pending application."""

    permission_classes = [IsAuthenticated, IsStudent]

    def post(self, request, pk: int):
        student = get_object_or_404(StudentProfile, user=request.user)
        application = get_object_or_404(
            OpportunityApplication.objects.select_related(
                'opportunity',
                'applicant_student__user',
                'team',
                'reviewed_by',
            ),
            pk=pk,
        )
        if application.applicant_student_id != student.pk:
            raise PermissionDenied('You can only withdraw your own applications.')
        if application.status != ApplicationStatus.PENDING:
            return Response(
                {'detail': 'Only pending applications can be withdrawn.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        application.status = ApplicationStatus.WITHDRAWN
        application.save(update_fields=['status', 'updated_at'])
        return Response(
            {'application': OpportunityApplicationSerializer(application).data},
            status=status.HTTP_200_OK,
        )


class OwnerApplicationListView(APIView):
    """Lists applications received for opportunities published by the signed-in Faculty or Student."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        base_qs = OpportunityApplication.objects.select_related(
            'opportunity',
            'applicant_student__user',
            'team',
            'reviewed_by',
        ).order_by('-created_at', '-id')

        if user.role == UserRole.FACULTY:
            profile, _ = FacultyProfile.objects.get_or_create(user=user)
            queryset = base_qs.filter(
                opportunity__poster_role=PosterRole.FACULTY,
                opportunity__faculty=profile,
            )
        elif user.role == UserRole.STUDENT:
            profile = StudentProfile.objects.filter(user=user).first()
            if profile is None:
                queryset = base_qs.none()
            else:
                queryset = base_qs.filter(
                    opportunity__poster_role=PosterRole.STUDENT,
                    opportunity__student=profile,
                )
        else:
            queryset = base_qs.none()

        opportunity_id = request.query_params.get('opportunity', '').strip()
        if opportunity_id.isdigit():
            queryset = queryset.filter(opportunity_id=int(opportunity_id))

        return Response(
            {'applications': OpportunityApplicationSerializer(queryset, many=True).data},
            status=status.HTTP_200_OK,
        )


class OpportunityApplicationRespondView(APIView):
    """Allows the owning faculty or student proposer to accept or reject a pending application."""

    permission_classes = [IsAuthenticated]

    def post(self, request, pk: int):
        application = get_object_or_404(
            OpportunityApplication.objects.select_related(
                'opportunity__faculty__user',
                'opportunity__student__user',
                'applicant_student__user',
                'team',
                'reviewed_by',
            ),
            pk=pk,
        )
        owner_user = _get_opportunity_owner_user(application.opportunity)
        if owner_user is None or owner_user.pk != request.user.pk:
            raise PermissionDenied(
                'Only the owner of this research opportunity can respond to applications.'
            )

        if application.status != ApplicationStatus.PENDING:
            return Response(
                {
                    'detail': (
                        f'This application has already been {application.get_status_display().lower()}.'
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = OpportunityApplicationRespondSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        action = serializer.validated_data['action']
        reviewer_note = serializer.validated_data.get('reviewer_note', '').strip()
        self_confirm = serializer.validated_data.get('self_confirm', False)

        if (
            action == 'ACCEPT'
            and application.opportunity.poster_role == PosterRole.FACULTY
        ):
            from apps.projects.serializers import (
                ProjectSerializer,
                SupervisionRequestSerializer,
            )
            from apps.projects.services import accept_faculty_opportunity_application

            updated_app, project, sup_request = accept_faculty_opportunity_application(
                application_id=application.pk,
                acting_user=request.user,
                reviewer_note=reviewer_note,
                self_confirm=self_confirm,
            )
            return Response(
                {
                    'application': OpportunityApplicationSerializer(updated_app).data,
                    'project': ProjectSerializer(project).data,
                    'supervision_request': SupervisionRequestSerializer(
                        sup_request
                    ).data,
                },
                status=status.HTTP_200_OK,
            )

        application.status = (
            ApplicationStatus.ACCEPTED
            if action == 'ACCEPT'
            else ApplicationStatus.REJECTED
        )
        application.reviewer_note = reviewer_note
        application.reviewed_by = request.user
        application.reviewed_at = timezone.now()
        application.save(
            update_fields=[
                'status',
                'reviewer_note',
                'reviewed_by',
                'reviewed_at',
                'updated_at',
            ]
        )

        accepted = action == 'ACCEPT'
        create_notification(
            recipient=application.applicant_student.user,
            actor=request.user,
            notification_type=(
                NotificationType.APPLICATION_ACCEPTED
                if accepted
                else NotificationType.APPLICATION_REJECTED
            ),
            title=(
                f'Application Accepted: {application.opportunity.title}'
                if accepted
                else f'Application Update: {application.opportunity.title}'
            ),
            message=(
                f'{request.user.full_name} accepted your '
                f'{application.get_application_type_display().lower()} application for '
                f'"{application.opportunity.title}".'
                if accepted
                else f'{request.user.full_name} declined your application for "{application.opportunity.title}".'
            ),
            link=f'/opportunities/{application.opportunity_id}',
        )

        team_invite_data = None
        team_invite_status = 'none'
        team_invite_note = ''

        if accepted and application.opportunity.poster_role == PosterRole.STUDENT:
            poster_student = application.opportunity.student
            applicant_student = application.applicant_student
            poster_membership = (
                get_active_membership(poster_student) if poster_student is not None else None
            )
            if (
                poster_membership is not None
                and poster_membership.team.leader_id == poster_student.pk
                and poster_membership.team.status != TeamStatus.DISBANDED
            ):
                team = poster_membership.team
                evaluation = evaluate_team_compliance(team)
                if team_has_active_project_or_request(team):
                    team_invite_status = 'skipped'
                    team_invite_note = (
                        f'Team "{team.name}" roster is locked for an active project.'
                    )
                elif not evaluation['can_invite_more']:
                    team_invite_status = 'skipped'
                    team_invite_note = (
                        f'Team "{team.name}" has already reached maximum capacity.'
                    )
                elif get_active_membership(applicant_student) is not None:
                    team_invite_status = 'skipped'
                    team_invite_note = (
                        f'{applicant_student.user.full_name} already belongs to another active team.'
                    )
                elif evaluation['require_same_department'] and (
                    normalize_department_key(applicant_student.department)
                    != team.normalized_department
                ):
                    team_invite_status = 'skipped'
                    team_invite_note = (
                        f'{applicant_student.user.full_name} is in a different department than "{team.name}".'
                    )
                elif TeamInvitation.objects.filter(
                    team=team,
                    invitee=applicant_student,
                    status=InvitationStatus.PENDING,
                ).exists():
                    team_invite_status = 'already_invited'
                    team_invite_note = (
                        f'A pending invitation to join "{team.name}" is already active.'
                    )
                else:
                    try:
                        from apps.teams.serializers import TeamInvitationSerializer

                        inv = send_invitation(
                            team_id=team.pk,
                            actor=poster_student,
                            invitee=applicant_student,
                            message=(
                                f'Auto-invite after accepting your application for '
                                f'"{application.opportunity.title}".'
                            )[:300],
                        )
                        team_invite_data = TeamInvitationSerializer(inv).data
                        team_invite_status = 'sent'
                        team_invite_note = (
                            f'Automatically sent a team invitation to join "{team.name}".'
                        )
                    except (ValidationError, PermissionDenied) as exc:
                        team_invite_status = 'skipped'
                        team_invite_note = str(exc.detail)

        return Response(
            {
                'application': OpportunityApplicationSerializer(application).data,
                'team_invite': team_invite_data,
                'team_invite_status': team_invite_status,
                'team_invite_note': team_invite_note,
            },
            status=status.HTTP_200_OK,
        )
