import logging
import secrets

from django.conf import settings
from django.contrib.auth import login, logout, update_session_auth_hash
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import EmailMultiAlternatives
from django.db import transaction
from django.db.models import Count, F, IntegerField, OuterRef, Q, Subquery, TextField, Value
from django.db.models.functions import Cast, Coalesce, Concat
from django.shortcuts import get_object_or_404
from django.template.loader import render_to_string
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_encode
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from rest_framework import status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .email_verification import (
    issue_email_verification,
    send_email_verification,
    validate_gmail_address,
    verify_by_code,
    verify_by_link_token,
)
from .models import (
    EmailVerificationPurpose,
    EmailVerificationToken,
    FacultyProfile,
    Notification,
    NotificationType,
    StoredMedia,
    StudentProfile,
    User,
    UserRole,
    delete_stored_picture,
    optimize_profile_picture,
)
from .notifications import create_notification
from .permissions import (
    IsAdminOrCoordinator,
    IsAdminRole,
    IsCoordinator,
    IsDefensePanel,
    IsFaculty,
    IsStudent,
    resolve_faculty_management_scope,
)
from .serializers import (
    AdminDirectPasswordSerializer,
    AdminManageCreateSerializer,
    AdminManageSerializer,
    AdminManageUpdateSerializer,
    FacultyActivationSerializer,
    FacultyCreateSerializer,
    FacultyDirectoryDetailSerializer,
    FacultyDirectorySerializer,
    FacultyManageSerializer,
    FacultyManageUpdateSerializer,
    FacultyProfileSerializer,
    FacultyProfileUpdateSerializer,
    FacultyRankingSerializer,
    LoginSerializer,
    NotificationSerializer,
    PasswordResetCompleteSerializer,
    PasswordResetRequestSerializer,
    PasswordResetTokenSerializer,
    ProfilePictureUploadSerializer,
    ProfileUpdateSerializer,
    StudentDirectoryDetailSerializer,
    StudentDirectorySerializer,
    StudentManageCreateSerializer,
    StudentManageSerializer,
    StudentManageUpdateSerializer,
    StudentRegistrationSerializer,
    UserSerializer,
)
from .throttles import (
    EmailVerifyConfirmIPThrottle,
    EmailVerifyRequestIPThrottle,
    PasswordResetConfirmIPThrottle,
    PasswordResetRequestEmailThrottle,
    PasswordResetRequestIPThrottle,
)

logger = logging.getLogger(__name__)


@method_decorator(ensure_csrf_cookie, name='dispatch')
class CsrfCookieView(APIView):
    """Issues a CSRF cookie so the React SPA can perform state-changing requests."""

    permission_classes = [AllowAny]

    def get(self, request):
        return Response({'detail': 'CSRF cookie set.'}, status=status.HTTP_200_OK)


@method_decorator(csrf_protect, name='dispatch')
class StudentRegisterView(APIView):
    """Public registration endpoint restricted exclusively to students; requires email verification."""

    permission_classes = [AllowAny]

    def post(self, request):
        serializer = StudentRegistrationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()

        _, raw_code, raw_link_token = issue_email_verification(
            user,
            purpose=EmailVerificationPurpose.REGISTER,
            target_email=user.email,
        )
        email_dispatched = True
        try:
            send_email_verification(
                user,
                purpose=EmailVerificationPurpose.REGISTER,
                target_email=user.email,
                raw_code=raw_code,
                raw_link_token=raw_link_token,
            )
        except Exception:
            email_dispatched = False
            logger.warning('Registration verification email dispatch failed.')

        timeout_minutes = max(1, int(getattr(settings, 'EMAIL_VERIFICATION_TIMEOUT', 1800)) // 60)
        return Response(
            {
                'verification_required': True,
                'email': user.email,
                'email_dispatched': email_dispatched,
                'expires_in_minutes': timeout_minutes,
                'detail': (
                    'Account created! Please verify your email address using the '
                    '6-digit code or link we sent before signing in.'
                    if email_dispatched
                    else 'Account created, but we could not send the verification email right now. '
                    'Please verify or resend the code on the next screen.'
                ),
            },
            status=status.HTTP_201_CREATED,
        )


@method_decorator(csrf_protect, name='dispatch')
class LoginView(APIView):
    """Authenticates an active user via email or student ID and password using Django sessions."""

    permission_classes = [AllowAny]

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        identifier = serializer.validated_data['identifier']
        password = serializer.validated_data['password']

        candidate = None
        if '@' in identifier:
            candidate = (
                User.objects.select_related(
                    'student_profile',
                    'faculty_profile',
                    'coordinator_profile',
                )
                .filter(email__iexact=identifier.lower())
                .first()
            )
        else:
            student_profile = (
                StudentProfile.objects.select_related(
                    'user',
                    'user__student_profile',
                    'user__faculty_profile',
                    'user__coordinator_profile',
                )
                .filter(student_id__iexact=identifier)
                .first()
            )
            if student_profile is not None:
                candidate = student_profile.user

        if candidate is None or not candidate.check_password(password):
            return Response(
                {'detail': 'Invalid email, student ID, or password.'},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        if not candidate.is_active:
            if not candidate.is_email_verified:
                return Response(
                    {
                        'detail': (
                            'Please verify your email address before signing in. '
                            'Enter the 6-digit code or click the link we sent to your email.'
                        ),
                        'code': 'EMAIL_NOT_VERIFIED',
                        'email': candidate.email,
                    },
                    status=status.HTTP_403_FORBIDDEN,
                )
            return Response(
                {'detail': 'This account is inactive. Please contact an administrator.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        candidate.backend = 'django.contrib.auth.backends.ModelBackend'
        login(request, candidate)
        return Response({'user': UserSerializer(candidate).data}, status=status.HTTP_200_OK)


class LogoutView(APIView):
    """Logs out the currently authenticated session."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        logout(request)
        return Response({'detail': 'Logged out successfully.'}, status=status.HTTP_200_OK)


class SessionStatusView(APIView):
    """Returns 200 OK with auth state so public pages never trigger HTTP 403 on boot."""

    permission_classes = [AllowAny]

    def get(self, request):
        if request.user.is_authenticated:
            return Response(
                {'authenticated': True, 'user': UserSerializer(request.user).data},
                status=status.HTTP_200_OK,
            )
        return Response(
            {'authenticated': False, 'user': None},
            status=status.HTTP_200_OK,
        )


class CurrentUserView(APIView):
    """Returns or updates the currently authenticated user's profile."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response({'user': UserSerializer(request.user).data}, status=status.HTTP_200_OK)

    def patch(self, request):
        serializer = ProfileUpdateSerializer(
            instance=request.user,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response({'user': UserSerializer(user).data}, status=status.HTTP_200_OK)

    def put(self, request):
        serializer = ProfileUpdateSerializer(
            instance=request.user,
            data=request.data,
            partial=False,
        )
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response({'user': UserSerializer(user).data}, status=status.HTTP_200_OK)


def _replace_profile_picture(profile, uploaded_file) -> None:
    """Optimize, persist to disk + PostgreSQL StoredMedia, and remove the prior file."""
    previous_picture = profile.profile_picture
    previous_name = previous_picture.name if previous_picture else ''
    optimized_file, content_type = optimize_profile_picture(uploaded_file)
    image_bytes = optimized_file.read()
    optimized_file.seek(0)
    profile.profile_picture = optimized_file
    profile.save(update_fields=['profile_picture', 'updated_at'])
    stored_name = profile.profile_picture.name
    if stored_name:
        StoredMedia.objects.update_or_create(
            name=stored_name,
            defaults={
                'content_type': content_type,
                'data': image_bytes,
            },
        )
    if previous_name and previous_name != stored_name:
        delete_stored_picture(previous_picture)


def _clear_profile_picture(profile) -> None:
    """Clear the profile picture reference and remove any stored file."""
    previous_picture = profile.profile_picture
    if not previous_picture:
        return
    profile.profile_picture = None
    profile.save(update_fields=['profile_picture', 'updated_at'])
    delete_stored_picture(previous_picture)


class StudentProfilePictureView(APIView):
    """Allows an authenticated student to upload, replace, or remove their own picture."""

    permission_classes = [IsAuthenticated, IsStudent]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        profile = get_object_or_404(StudentProfile, user=request.user)
        serializer = ProfilePictureUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        _replace_profile_picture(profile, serializer.validated_data['profile_picture'])
        request.user.refresh_from_db()
        return Response({'user': UserSerializer(request.user).data}, status=status.HTTP_200_OK)

    def delete(self, request):
        profile = get_object_or_404(StudentProfile, user=request.user)
        _clear_profile_picture(profile)
        request.user.refresh_from_db()
        return Response({'user': UserSerializer(request.user).data}, status=status.HTTP_200_OK)


class FacultyProfileView(APIView):
    """Allows an authenticated faculty member to view and update their FacultyProfile."""

    permission_classes = [IsAuthenticated, IsFaculty]

    def get(self, request):
        profile, _ = FacultyProfile.objects.get_or_create(user=request.user)
        return Response(
            {'faculty_profile': FacultyProfileSerializer(profile).data},
            status=status.HTTP_200_OK,
        )

    def patch(self, request):
        profile, _ = FacultyProfile.objects.get_or_create(user=request.user)
        serializer = FacultyProfileUpdateSerializer(
            instance=profile,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(
            {'faculty_profile': FacultyProfileSerializer(profile).data},
            status=status.HTTP_200_OK,
        )

    def put(self, request):
        profile, _ = FacultyProfile.objects.get_or_create(user=request.user)
        serializer = FacultyProfileUpdateSerializer(
            instance=profile,
            data=request.data,
            partial=False,
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(
            {'faculty_profile': FacultyProfileSerializer(profile).data},
            status=status.HTTP_200_OK,
        )


class FacultyProfilePictureView(APIView):
    """Allows an authenticated faculty member to upload, replace, or remove their own picture."""

    permission_classes = [IsAuthenticated, IsFaculty]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        profile, _ = FacultyProfile.objects.get_or_create(user=request.user)
        serializer = ProfilePictureUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        _replace_profile_picture(profile, serializer.validated_data['profile_picture'])
        request.user.refresh_from_db()
        return Response(
            {
                'faculty_profile': FacultyProfileSerializer(profile).data,
                'user': UserSerializer(request.user).data,
            },
            status=status.HTTP_200_OK,
        )

    def delete(self, request):
        profile, _ = FacultyProfile.objects.get_or_create(user=request.user)
        _clear_profile_picture(profile)
        request.user.refresh_from_db()
        return Response(
            {
                'faculty_profile': FacultyProfileSerializer(profile).data,
                'user': UserSerializer(request.user).data,
            },
            status=status.HTTP_200_OK,
        )


def _active_faculty_queryset():
    from apps.projects.services import with_faculty_quota_annotations

    qs = (
        FacultyProfile.objects.select_related('user')
        .filter(user__is_active=True, user__role=UserRole.FACULTY)
        .order_by('user__last_name', 'user__first_name', 'id')
    )
    return with_faculty_quota_annotations(qs)


class FacultyDirectoryListView(APIView):
    """
    Lists active faculty profiles for authenticated users and supports
    case-insensitive search across faculty names, departments, and research interests.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        queryset = _active_faculty_queryset()
        search = request.query_params.get('search', '').strip()
        department = request.query_params.get('department', '').strip()

        if department:
            queryset = queryset.filter(department__iexact=department)

        if search:
            queryset = queryset.annotate(
                full_name_text=Concat(
                    'user__first_name',
                    Value(' '),
                    'user__last_name',
                ),
                interests_text=Cast('research_interests', output_field=TextField()),
            ).filter(
                Q(user__first_name__icontains=search)
                | Q(user__last_name__icontains=search)
                | Q(full_name_text__icontains=search)
                | Q(department__icontains=search)
                | Q(designation__icontains=search)
                | Q(interests_text__icontains=search)
            )

        serializer = FacultyDirectorySerializer(queryset, many=True)
        return Response({'faculty': serializer.data}, status=status.HTTP_200_OK)


class FacultyDirectoryDetailView(APIView):
    """Returns full directory profile details for a single active faculty member."""

    permission_classes = [IsAuthenticated]

    def get(self, request, pk: int):
        profile = get_object_or_404(_active_faculty_queryset(), pk=pk)
        return Response(
            {'faculty': FacultyDirectoryDetailSerializer(profile).data},
            status=status.HTTP_200_OK,
        )


class FacultyRankingListView(APIView):
    """
    Public leaderboard returning active faculty ranked by completed theses/projects
    and number of supervised students (combining baseline counters and live SupervisionAssignments).
    """

    permission_classes = [AllowAny]

    def get(self, request):
        from apps.projects.models import Project, SupervisionAssignment
        from apps.research.models import ResearchOpportunity
        from apps.teams.models import TeamMembership

        completed_subquery = (
            SupervisionAssignment.objects.filter(
                faculty=OuterRef('pk'),
                is_active=True,
                project__status=Project.Status.COMPLETED,
            )
            .values('faculty')
            .annotate(total=Count('id'))
            .values('total')
        )
        active_sup_subquery = (
            SupervisionAssignment.objects.filter(
                faculty=OuterRef('pk'),
                is_active=True,
            )
            .exclude(project__status=Project.Status.WITHDRAWN)
            .values('faculty')
            .annotate(total=Count('id'))
            .values('total')
        )
        supervised_members_subquery = (
            TeamMembership.objects.filter(
                team__projects__assignments__faculty=OuterRef('pk'),
                team__projects__assignments__is_active=True,
                is_active=True,
            )
            .exclude(team__projects__status=Project.Status.WITHDRAWN)
            .values('team__projects__assignments__faculty')
            .annotate(total=Count('id'))
            .values('total')
        )
        open_opps_subquery = (
            ResearchOpportunity.objects.filter(
                faculty=OuterRef('pk'),
                status='OPEN',
            )
            .values('faculty')
            .annotate(total=Count('id'))
            .values('total')
        )

        queryset = (
            _active_faculty_queryset()
            .annotate(
                completed_projects_count=Coalesce(
                    Subquery(completed_subquery, output_field=IntegerField()),
                    Value(0),
                ),
                active_supervisions_count=Coalesce(
                    Subquery(active_sup_subquery, output_field=IntegerField()),
                    Value(0),
                ),
                supervised_team_members_count=Coalesce(
                    Subquery(supervised_members_subquery, output_field=IntegerField()),
                    Value(0),
                ),
                open_opportunities_count=Coalesce(
                    Subquery(open_opps_subquery, output_field=IntegerField()),
                    Value(0),
                ),
            )
            .annotate(
                ranking_theses_score=F('completed_theses_count') + F('completed_projects_count'),
                ranking_students_score=(
                    F('supervised_students_count') + F('supervised_team_members_count')
                ),
            )
            .order_by(
                '-ranking_theses_score',
                '-ranking_students_score',
                '-active_supervisions_count',
                '-open_opportunities_count',
                'user__last_name',
                'id',
            )
        )
        raw_limit = request.query_params.get('limit', '').strip()
        if raw_limit.isdigit() and int(raw_limit) > 0:
            queryset = queryset[: int(raw_limit)]

        serialized = FacultyRankingSerializer(queryset, many=True).data
        ranked = [
            {**entry, 'rank': index + 1}
            for index, entry in enumerate(serialized)
        ]
        response = Response({'rankings': ranked}, status=status.HTTP_200_OK)
        response['Cache-Control'] = 'public, max-age=60, stale-while-revalidate=120'
        return response


def _managed_faculty_queryset(authorized_department: str | None):
    from apps.projects.services import with_faculty_quota_annotations

    qs = FacultyProfile.objects.select_related('user').filter(
        user__role=UserRole.FACULTY
    )
    if authorized_department is not None:
        qs = qs.filter(department__iexact=authorized_department)
    return with_faculty_quota_annotations(qs).order_by(
        'user__last_name',
        'user__first_name',
        'id',
    )


class FacultyManagementListCreateView(APIView):
    """
    Lists and creates FACULTY accounts for Admin (university-wide) and
    department-authorized Coordinator users.
    """

    permission_classes = [IsAuthenticated, IsAdminOrCoordinator]

    def get(self, request):
        authorized_dept = resolve_faculty_management_scope(request.user)
        base_qs = _managed_faculty_queryset(authorized_dept)
        available_departments = sorted(
            {
                dept.strip()
                for dept in base_qs.values_list('department', flat=True)
                if dept and dept.strip()
            }
        )

        queryset = base_qs
        search = request.query_params.get('search', '').strip()
        department = request.query_params.get('department', '').strip()
        status_filter = request.query_params.get('status', '').strip().lower()

        if department:
            queryset = queryset.filter(department__iexact=department)

        if status_filter == 'active':
            queryset = queryset.filter(user__is_active=True)
        elif status_filter == 'inactive':
            queryset = queryset.filter(user__is_active=False)

        if search:
            queryset = queryset.annotate(
                full_name_text=Concat(
                    'user__first_name',
                    Value(' '),
                    'user__last_name',
                )
            ).filter(
                Q(user__first_name__icontains=search)
                | Q(user__last_name__icontains=search)
                | Q(full_name_text__icontains=search)
                | Q(user__email__icontains=search)
            )

        return Response(
            {
                'faculty': FacultyManageSerializer(queryset, many=True).data,
                'authorized_department': authorized_dept,
                'departments': available_departments,
            },
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        # Verify coordinator has an assigned department before validating body.
        resolve_faculty_management_scope(request.user)
        serializer = FacultyCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        resolve_faculty_management_scope(
            request.user,
            target_department=serializer.validated_data['department'],
        )
        profile = serializer.save()
        return Response(
            {'faculty': FacultyManageSerializer(profile).data},
            status=status.HTTP_201_CREATED,
        )


class FacultyManagementDetailView(APIView):
    """Retrieves or updates a managed faculty member within authorized scope."""

    permission_classes = [IsAuthenticated, IsAdminOrCoordinator]

    def get(self, request, pk: int):
        resolve_faculty_management_scope(request.user)
        profile = get_object_or_404(
            FacultyProfile.objects.select_related('user'),
            pk=pk,
            user__role=UserRole.FACULTY,
        )
        resolve_faculty_management_scope(
            request.user,
            target_department=profile.department,
        )
        return Response(
            {'faculty': FacultyManageSerializer(profile).data},
            status=status.HTTP_200_OK,
        )

    def patch(self, request, pk: int):
        resolve_faculty_management_scope(request.user)
        profile = get_object_or_404(
            FacultyProfile.objects.select_related('user'),
            pk=pk,
            user__role=UserRole.FACULTY,
        )
        resolve_faculty_management_scope(
            request.user,
            target_department=profile.department,
        )
        serializer = FacultyManageUpdateSerializer(
            instance=profile,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        if 'department' in serializer.validated_data:
            resolve_faculty_management_scope(
                request.user,
                target_department=serializer.validated_data['department'],
            )
        updated = serializer.save()
        return Response(
            {'faculty': FacultyManageSerializer(updated).data},
            status=status.HTTP_200_OK,
        )


class FacultyActivationView(APIView):
    """Deactivates or reactivates a faculty account without deleting any records."""

    permission_classes = [IsAuthenticated, IsAdminOrCoordinator]

    def patch(self, request, pk: int):
        resolve_faculty_management_scope(request.user)
        profile = get_object_or_404(
            FacultyProfile.objects.select_related('user'),
            pk=pk,
            user__role=UserRole.FACULTY,
        )
        resolve_faculty_management_scope(
            request.user,
            target_department=profile.department,
        )
        serializer = FacultyActivationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        profile.user.is_active = serializer.validated_data['is_active']
        profile.user.save(update_fields=['is_active'])
        profile.refresh_from_db()
        return Response(
            {'faculty': FacultyManageSerializer(profile).data},
            status=status.HTTP_200_OK,
        )


class BaseRoleDashboardView(APIView):
    """Returns role-scoped welcome metadata verifying backend RBAC enforcement."""

    dashboard_title = ''
    upcoming_modules: list[str] = []

    def get(self, request):
        return Response(
            {
                'dashboard': self.dashboard_title,
                'role': request.user.role,
                'user_name': request.user.full_name or request.user.email,
                'upcoming_modules': self.upcoming_modules,
            },
            status=status.HTTP_200_OK,
        )


class StudentDashboardView(BaseRoleDashboardView):
    permission_classes = [IsAuthenticated, IsStudent]
    dashboard_title = 'Student Dashboard'
    upcoming_modules = [
        'Faculty advisor discovery & supervision requests',
        'Proposal & milestone document submissions',
        'Defense panel scheduling & evaluation',
    ]


class FacultyDashboardView(BaseRoleDashboardView):
    permission_classes = [IsAuthenticated, IsFaculty]
    dashboard_title = 'Faculty Dashboard'
    upcoming_modules = [
        'Supervision request inbox',
        'Supervised team progress & milestone reviews',
        'Rubric-based student evaluations',
    ]


class CoordinatorDashboardView(BaseRoleDashboardView):
    permission_classes = [IsAuthenticated, IsCoordinator]
    dashboard_title = 'Coordinator Dashboard'
    upcoming_modules = [
        'Academic cycle & milestone deadlines',
        'Team assignment & supervisor balancing',
        'Defense panel scheduling',
    ]


class AdminDashboardView(BaseRoleDashboardView):
    permission_classes = [IsAuthenticated, IsAdminRole]
    dashboard_title = 'Admin Dashboard'
    upcoming_modules = [
        'Account provisioning & role governance (Django Admin)',
        'System configuration & audit oversight',
    ]


class DefensePanelDashboardView(BaseRoleDashboardView):
    permission_classes = [IsAuthenticated, IsDefensePanel]
    dashboard_title = 'Defense Panel Dashboard'
    upcoming_modules = [
        'Assigned thesis & capstone defense schedule',
        'Student deliverable review & grading rubrics',
    ]


PASSWORD_RESET_GENERIC_MESSAGE = (
    'If an active account matches that recovery or account email, a password reset link has been sent.'
)


def _format_reset_expiry_label() -> str:
    timeout_seconds = max(60, int(getattr(settings, 'PASSWORD_RESET_TIMEOUT', 3600)))
    if timeout_seconds % 3600 == 0:
        hours = timeout_seconds // 3600
        return f'{hours} {"hour" if hours == 1 else "hours"}'
    minutes = max(1, timeout_seconds // 60)
    return f'{minutes} {"minute" if minutes == 1 else "minutes"}'


def _send_password_reset_email(user: User, recipient_email: str | None = None) -> None:
    """Build and send a single-use, time-limited password reset email without logging tokens."""
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    token = default_token_generator.make_token(user)
    reset_url = f'{settings.FRONTEND_URL}/reset-password/{uid}/{token}'
    target_email = (recipient_email or user.recovery_email or user.email).strip().lower()
    context = {
        'recipient_name': user.first_name or user.full_name or 'TPMS User',
        'user_email': user.email,
        'reset_url': reset_url,
        'expiry_label': _format_reset_expiry_label(),
    }
    text_body = render_to_string('accounts/emails/password_reset_email.txt', context)
    html_body = render_to_string('accounts/emails/password_reset_email.html', context)

    message = EmailMultiAlternatives(
        subject='Reset your TPMS password',
        body=text_body,
        from_email=settings.DEFAULT_FROM_EMAIL,
        to=[target_email],
    )
    message.attach_alternative(html_body, 'text/html')
    message.send(fail_silently=False)


@method_decorator(csrf_protect, name='dispatch')
class PasswordResetRequestView(APIView):
    """Requests a password reset link for any active account via recovery or primary email."""

    permission_classes = [AllowAny]
    throttle_classes = [
        PasswordResetRequestIPThrottle,
        PasswordResetRequestEmailThrottle,
    ]

    def post(self, request):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data['email']

        matched_users = (
            User.objects.filter(
                Q(recovery_email__iexact=email) | Q(email__iexact=email),
                is_active=True,
            )
            .distinct()
            .order_by('id')
        )
        for user in matched_users:
            try:
                _send_password_reset_email(user, recipient_email=email)
            except Exception:
                # Log only a non-sensitive diagnostic; never log reset tokens or UIDs.
                logger.warning('Password reset email dispatch failed.')

        return Response(
            {'detail': PASSWORD_RESET_GENERIC_MESSAGE},
            status=status.HTTP_200_OK,
        )


@method_decorator(csrf_protect, name='dispatch')
class PasswordResetConfirmView(APIView):
    """Validates a password reset uid and token pair before showing the reset form."""

    permission_classes = [AllowAny]
    throttle_classes = [PasswordResetConfirmIPThrottle]

    def post(self, request):
        serializer = PasswordResetTokenSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return Response(
            {'valid': True, 'detail': 'Reset link is valid.'},
            status=status.HTTP_200_OK,
        )


@method_decorator(csrf_protect, name='dispatch')
class PasswordResetCompleteView(APIView):
    """Updates the account password from a valid reset token without auto-login."""

    permission_classes = [AllowAny]
    throttle_classes = [PasswordResetConfirmIPThrottle]

    def post(self, request):
        serializer = PasswordResetCompleteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        if request.user.is_authenticated and request.user.pk == user.pk:
            logout(request)
        return Response(
            {
                'detail': (
                    'Your password has been reset successfully. '
                    'You can now sign in with your new password.'
                )
            },
            status=status.HTTP_200_OK,
        )


def _validate_email_address(raw_email: str) -> str | None:
    from django.core.validators import validate_email

    cleaned = (raw_email or '').strip().lower()
    if not cleaned:
        return None
    try:
        validate_email(cleaned)
    except DjangoValidationError:
        return None
    return cleaned


@method_decorator(csrf_protect, name='dispatch')
class EmailVerifyView(APIView):
    """Verifies an account activation or email-change request via 6-digit code or link token."""

    permission_classes = [AllowAny]
    throttle_classes = [EmailVerifyConfirmIPThrottle]

    def post(self, request):
        raw_token = str(request.data.get('token', '') or '').strip()
        raw_email = str(request.data.get('email', '') or '').strip().lower()
        raw_code = str(request.data.get('code', '') or '').strip()

        if raw_token:
            record, err = verify_by_link_token(raw_token)
        else:
            record, err = verify_by_code(email=raw_email, code=raw_code)

        if err or record is None:
            return Response(
                {'detail': err or 'Invalid verification request.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        now = timezone.now()
        with transaction.atomic():
            user = User.objects.select_for_update().get(pk=record.user_id)
            if record.purpose == EmailVerificationPurpose.CHANGE_EMAIL:
                conflict = (
                    User.objects.filter(email__iexact=record.target_email)
                    .exclude(pk=user.pk)
                    .exists()
                )
                if conflict:
                    record.used_at = now
                    record.save(update_fields=['used_at'])
                    return Response(
                        {'detail': 'That email address is already registered to another account.'},
                        status=status.HTTP_409_CONFLICT,
                    )
                old_email = user.email
                user.email = record.target_email
                user.is_email_verified = True
                user.save(update_fields=['email', 'is_email_verified'])
                EmailVerificationToken.objects.filter(
                    user=user,
                    purpose=EmailVerificationPurpose.CHANGE_EMAIL,
                    used_at__isnull=True,
                ).update(used_at=now)
                create_notification(
                    recipient=user,
                    actor=user,
                    notification_type=NotificationType.SYSTEM,
                    title='Login Email Updated',
                    message=(
                        f'Your login email was updated from {old_email} to {user.email}.'
                    ),
                    link='/profile',
                )
                return Response(
                    {
                        'verified': True,
                        'purpose': record.purpose,
                        'email': user.email,
                        'user': (
                            UserSerializer(user).data
                            if request.user.is_authenticated and request.user.pk == user.pk
                            else None
                        ),
                        'detail': f'Email updated and verified! Your login email is now {user.email}.',
                    },
                    status=status.HTTP_200_OK,
                )

            # Registration activation
            user.is_active = True
            user.is_email_verified = True
            user.save(update_fields=['is_active', 'is_email_verified'])
            EmailVerificationToken.objects.filter(
                user=user,
                purpose=EmailVerificationPurpose.REGISTER,
                used_at__isnull=True,
            ).update(used_at=now)

        return Response(
            {
                'verified': True,
                'purpose': record.purpose,
                'email': user.email,
                'detail': 'Your email has been verified and your account is now active. You can sign in now.',
            },
            status=status.HTTP_200_OK,
        )


@method_decorator(csrf_protect, name='dispatch')
class EmailVerificationResendView(APIView):
    """Resends a verification code/link for a pending registration or pending email change."""

    permission_classes = [AllowAny]
    throttle_classes = [EmailVerifyRequestIPThrottle]

    GENERIC_MSG = (
        'If there is an unverified account or pending email change matching that address, '
        'a fresh verification code and link have been sent.'
    )

    def post(self, request):
        email = _validate_email_address(str(request.data.get('email', '') or ''))
        if not email:
            return Response(
                {'detail': 'Please enter a valid email address.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # 1. Pending unverified registration
        pending_user = User.objects.filter(
            email__iexact=email,
            is_active=False,
            is_email_verified=False,
        ).first()
        if pending_user is not None:
            _, raw_code, raw_link_token = issue_email_verification(
                pending_user,
                purpose=EmailVerificationPurpose.REGISTER,
                target_email=pending_user.email,
            )
            try:
                send_email_verification(
                    pending_user,
                    purpose=EmailVerificationPurpose.REGISTER,
                    target_email=pending_user.email,
                    raw_code=raw_code,
                    raw_link_token=raw_link_token,
                )
            except Exception:
                logger.warning('Verification resend dispatch failed.')
        else:
            # 2. Active user with a pending email change to this target address
            pending_change = (
                EmailVerificationToken.objects.select_related('user')
                .filter(
                    target_email__iexact=email,
                    purpose=EmailVerificationPurpose.CHANGE_EMAIL,
                    used_at__isnull=True,
                )
                .order_by('-created_at', '-id')
                .first()
            )
            if pending_change is not None and pending_change.user.is_active:
                _, raw_code, raw_link_token = issue_email_verification(
                    pending_change.user,
                    purpose=EmailVerificationPurpose.CHANGE_EMAIL,
                    target_email=email,
                )
                try:
                    send_email_verification(
                        pending_change.user,
                        purpose=EmailVerificationPurpose.CHANGE_EMAIL,
                        target_email=email,
                        raw_code=raw_code,
                        raw_link_token=raw_link_token,
                    )
                except Exception:
                    logger.warning('Email-change verification resend failed.')

        return Response({'detail': self.GENERIC_MSG}, status=status.HTTP_200_OK)


@method_decorator(csrf_protect, name='dispatch')
class PendingRegistrationEmailUpdateView(APIView):
    """Lets an unverified newly registered student fix a mistyped email before activation."""

    permission_classes = [AllowAny]
    throttle_classes = [EmailVerifyRequestIPThrottle]

    def post(self, request):
        raw_current = str(request.data.get('current_email', '') or '').strip().lower()
        raw_new = str(request.data.get('new_email', '') or '')
        password = str(request.data.get('password', '') or '')

        current_email = _validate_email_address(raw_current)
        if not current_email or not password:
            return Response(
                {'detail': 'Current email, corrected Gmail, and password are required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            new_email = validate_gmail_address(raw_new, field_label='Corrected Gmail')
        except DjangoValidationError as exc:
            return Response({'detail': exc.messages[0]}, status=status.HTTP_400_BAD_REQUEST)
        if current_email == new_email:
            return Response(
                {'detail': 'Enter a different email address from your current one.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user = User.objects.filter(
            email__iexact=current_email,
            is_active=False,
            is_email_verified=False,
        ).first()
        if user is None or not user.check_password(password):
            return Response(
                {'detail': 'No unverified account matched that email and password.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if User.objects.filter(email__iexact=new_email).exclude(pk=user.pk).exists():
            return Response(
                {'detail': 'An account with that corrected email address already exists.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            user.email = new_email
            user.save(update_fields=['email'])
            _, raw_code, raw_link_token = issue_email_verification(
                user,
                purpose=EmailVerificationPurpose.REGISTER,
                target_email=new_email,
            )

        email_dispatched = True
        try:
            send_email_verification(
                user,
                purpose=EmailVerificationPurpose.REGISTER,
                target_email=new_email,
                raw_code=raw_code,
                raw_link_token=raw_link_token,
            )
        except Exception:
            email_dispatched = False
            logger.warning('Corrected-email verification dispatch failed.')

        return Response(
            {
                'email': new_email,
                'email_dispatched': email_dispatched,
                'detail': (
                    f'Updated your pending account email to {new_email} and sent a new verification code and link.'
                    if email_dispatched
                    else f'Updated your pending account email to {new_email}, but sending the email failed. Please resend the code.'
                ),
            },
            status=status.HTTP_200_OK,
        )


@method_decorator(csrf_protect, name='dispatch')
class EmailChangeRequestView(APIView):
    """Requests an email-address change for an authenticated user; verified before switching."""

    permission_classes = [IsAuthenticated]
    throttle_classes = [EmailVerifyRequestIPThrottle]

    def post(self, request):
        try:
            new_email = validate_gmail_address(
                str(request.data.get('new_email', '') or ''),
                field_label='New Login Gmail',
            )
        except DjangoValidationError as exc:
            return Response(
                {'detail': exc.messages[0]},
                status=status.HTTP_400_BAD_REQUEST,
            )
        password = str(request.data.get('password', '') or '')
        if not password or not request.user.check_password(password):
            return Response(
                {'detail': 'Your current password is incorrect.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if new_email == request.user.email.strip().lower():
            return Response(
                {'detail': 'The new email address must be different from your current email.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if User.objects.filter(email__iexact=new_email).exclude(pk=request.user.pk).exists():
            return Response(
                {'detail': 'An account with this email address already exists.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        _, raw_code, raw_link_token = issue_email_verification(
            request.user,
            purpose=EmailVerificationPurpose.CHANGE_EMAIL,
            target_email=new_email,
        )
        try:
            send_email_verification(
                request.user,
                purpose=EmailVerificationPurpose.CHANGE_EMAIL,
                target_email=new_email,
                raw_code=raw_code,
                raw_link_token=raw_link_token,
            )
        except Exception:
            logger.warning('Email-change verification dispatch failed.')
            return Response(
                {'detail': 'Could not send verification email right now. Please try again later.'},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        return Response(
            {
                'pending_email_change': new_email,
                'detail': (
                    f'We sent a 6-digit code and verification link to {new_email}. '
                    'Your login email will switch once verified.'
                ),
            },
            status=status.HTTP_200_OK,
        )

    def delete(self, request):
        """Cancel any pending email-change request for the authenticated user."""
        EmailVerificationToken.objects.filter(
            user=request.user,
            purpose=EmailVerificationPurpose.CHANGE_EMAIL,
            used_at__isnull=True,
        ).update(used_at=timezone.now())
        return Response(
            {'detail': 'Pending email change cancelled.'},
            status=status.HTTP_200_OK,
        )


def _generate_temporary_password(target_user: User) -> str:
    """Generate a high-entropy temporary recovery password passing Django password validators."""
    uppercase = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
    lowercase = 'abcdefghijkmnopqrstuvwxyz'
    digits = '23456789'
    symbols = '!@#$%&*'
    alphabet = uppercase + lowercase + digits + symbols

    for _ in range(10):
        chars = [
            secrets.choice(uppercase),
            secrets.choice(uppercase),
            secrets.choice(lowercase),
            secrets.choice(lowercase),
            secrets.choice(digits),
            secrets.choice(digits),
            secrets.choice(symbols),
            *(secrets.choice(alphabet) for _ in range(5)),
        ]
        secrets.SystemRandom().shuffle(chars)
        candidate = ''.join(chars)
        try:
            validate_password(candidate, user=target_user)
            return candidate
        except DjangoValidationError:
            continue
    return ''.join(secrets.choice(alphabet) for _ in range(14))


def _build_password_reset_url(user: User) -> str:
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    token = default_token_generator.make_token(user)
    return f'{settings.FRONTEND_URL}/reset-password/{uid}/{token}'


class StudentManagementListCreateView(APIView):
    """Lists and creates STUDENT accounts for application administrators."""

    permission_classes = [IsAuthenticated, IsAdminRole]

    def get(self, request):
        base_qs = (
            StudentProfile.objects.select_related('user')
            .filter(user__role=UserRole.STUDENT)
            .order_by('user__last_name', 'user__first_name', 'id')
        )
        departments = sorted(
            {
                dept.strip()
                for dept in base_qs.values_list('department', flat=True)
                if dept and dept.strip()
            }
        )

        queryset = base_qs
        search = request.query_params.get('search', '').strip()
        department = request.query_params.get('department', '').strip()
        status_filter = request.query_params.get('status', '').strip().lower()

        if department:
            queryset = queryset.filter(department__iexact=department)

        if status_filter == 'active':
            queryset = queryset.filter(user__is_active=True)
        elif status_filter == 'inactive':
            queryset = queryset.filter(user__is_active=False)

        if search:
            queryset = queryset.annotate(
                full_name_text=Concat(
                    'user__first_name',
                    Value(' '),
                    'user__last_name',
                )
            ).filter(
                Q(user__first_name__icontains=search)
                | Q(user__last_name__icontains=search)
                | Q(full_name_text__icontains=search)
                | Q(user__email__icontains=search)
                | Q(student_id__icontains=search)
            )

        return Response(
            {
                'students': StudentManageSerializer(queryset, many=True).data,
                'departments': departments,
            },
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        serializer = StudentManageCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        profile = serializer.save()
        return Response(
            {'student': StudentManageSerializer(profile).data},
            status=status.HTTP_201_CREATED,
        )


class StudentManagementDetailView(APIView):
    """Retrieves or updates a managed student account for application administrators."""

    permission_classes = [IsAuthenticated, IsAdminRole]

    def get(self, request, pk: int):
        profile = get_object_or_404(
            StudentProfile.objects.select_related('user'),
            pk=pk,
            user__role=UserRole.STUDENT,
        )
        return Response(
            {'student': StudentManageSerializer(profile).data},
            status=status.HTTP_200_OK,
        )

    def patch(self, request, pk: int):
        profile = get_object_or_404(
            StudentProfile.objects.select_related('user'),
            pk=pk,
            user__role=UserRole.STUDENT,
        )
        serializer = StudentManageUpdateSerializer(
            instance=profile,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        updated = serializer.save()
        return Response(
            {'student': StudentManageSerializer(updated).data},
            status=status.HTTP_200_OK,
        )


class StudentActivationView(APIView):
    """Deactivates or reactivates a student account without deleting records."""

    permission_classes = [IsAuthenticated, IsAdminRole]

    def patch(self, request, pk: int):
        profile = get_object_or_404(
            StudentProfile.objects.select_related('user'),
            pk=pk,
            user__role=UserRole.STUDENT,
        )
        serializer = FacultyActivationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        profile.user.is_active = serializer.validated_data['is_active']
        profile.user.save(update_fields=['is_active'])
        profile.refresh_from_db()
        return Response(
            {'student': StudentManageSerializer(profile).data},
            status=status.HTTP_200_OK,
        )


class AdminManagementListCreateView(APIView):
    """Lists and creates application ADMIN user accounts."""

    permission_classes = [IsAuthenticated, IsAdminRole]

    def get(self, request):
        queryset = User.objects.filter(role=UserRole.ADMIN).order_by(
            'last_name',
            'first_name',
            'id',
        )
        search = request.query_params.get('search', '').strip()
        status_filter = request.query_params.get('status', '').strip().lower()

        if status_filter == 'active':
            queryset = queryset.filter(is_active=True)
        elif status_filter == 'inactive':
            queryset = queryset.filter(is_active=False)

        if search:
            queryset = queryset.annotate(
                full_name_text=Concat('first_name', Value(' '), 'last_name')
            ).filter(
                Q(first_name__icontains=search)
                | Q(last_name__icontains=search)
                | Q(full_name_text__icontains=search)
                | Q(email__icontains=search)
            )

        return Response(
            {'admins': AdminManageSerializer(queryset, many=True).data},
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        serializer = AdminManageCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        admin_user = serializer.save()
        return Response(
            {'admin': AdminManageSerializer(admin_user).data},
            status=status.HTTP_201_CREATED,
        )


class AdminManagementDetailView(APIView):
    """Retrieves or updates an application ADMIN account."""

    permission_classes = [IsAuthenticated, IsAdminRole]

    def get(self, request, pk: int):
        admin_user = get_object_or_404(User, pk=pk, role=UserRole.ADMIN)
        return Response(
            {'admin': AdminManageSerializer(admin_user).data},
            status=status.HTTP_200_OK,
        )

    def patch(self, request, pk: int):
        admin_user = get_object_or_404(User, pk=pk, role=UserRole.ADMIN)
        serializer = AdminManageUpdateSerializer(
            instance=admin_user,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        updated = serializer.save()
        return Response(
            {'admin': AdminManageSerializer(updated).data},
            status=status.HTTP_200_OK,
        )


class AdminActivationView(APIView):
    """Deactivates or reactivates an ADMIN account while protecting the last active admin."""

    permission_classes = [IsAuthenticated, IsAdminRole]

    def patch(self, request, pk: int):
        admin_user = get_object_or_404(User, pk=pk, role=UserRole.ADMIN)
        serializer = FacultyActivationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        target_active = serializer.validated_data['is_active']

        if not target_active:
            if admin_user.pk == request.user.pk:
                return Response(
                    {'detail': 'You cannot deactivate your own active administrator account.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            remaining_active = (
                User.objects.filter(role=UserRole.ADMIN, is_active=True)
                .exclude(pk=admin_user.pk)
                .count()
            )
            if remaining_active == 0:
                return Response(
                    {'detail': 'At least one active administrator account must remain active.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        admin_user.is_active = target_active
        admin_user.save(update_fields=['is_active'])
        admin_user.refresh_from_db()
        return Response(
            {'admin': AdminManageSerializer(admin_user).data},
            status=status.HTTP_200_OK,
        )


class AdminUserPasswordManageView(APIView):
    """
    Allows an administrator to directly set a new password, issue an immediate
    temporary recovery password, or generate/email a direct reset link for any
    Faculty, Student, or Admin user.
    """

    permission_classes = [IsAuthenticated, IsAdminRole]

    def post(self, request, user_id: int):
        target_user = get_object_or_404(
            User,
            pk=user_id,
            role__in=[UserRole.FACULTY, UserRole.STUDENT, UserRole.ADMIN],
        )
        serializer = AdminDirectPasswordSerializer(
            data=request.data,
            context={'target_user': target_user},
        )
        serializer.is_valid(raise_exception=True)

        mode = serializer.validated_data['mode']
        send_email = serializer.validated_data.get('send_email', False)

        if mode == AdminDirectPasswordSerializer.MODE_SET:
            target_user.set_password(serializer.validated_data['new_password'])
            target_user.save(update_fields=['password'])
            if target_user.pk == request.user.pk:
                update_session_auth_hash(request, target_user)
            else:
                create_notification(
                    recipient=target_user,
                    actor=request.user,
                    notification_type=NotificationType.PASSWORD_UPDATED,
                    title='Password Updated by Administrator',
                    message='An administrator updated your TPMS account password.',
                    link='/profile',
                )
            return Response(
                {
                    'detail': f'Password updated directly for {target_user.full_name} ({target_user.email}).',
                    'mode': mode,
                    'user_id': target_user.id,
                    'email': target_user.email,
                    'full_name': target_user.full_name,
                    'role': target_user.role,
                },
                status=status.HTTP_200_OK,
            )

        if mode == AdminDirectPasswordSerializer.MODE_TEMPORARY:
            temp_password = _generate_temporary_password(target_user)
            target_user.set_password(temp_password)
            target_user.save(update_fields=['password'])
            if target_user.pk == request.user.pk:
                update_session_auth_hash(request, target_user)
            else:
                create_notification(
                    recipient=target_user,
                    actor=request.user,
                    notification_type=NotificationType.PASSWORD_UPDATED,
                    title='Temporary Recovery Password Issued',
                    message='An administrator issued a temporary recovery password for your account.',
                    link='/profile',
                )
            reset_url = _build_password_reset_url(target_user) if target_user.is_active else None
            return Response(
                {
                    'detail': (
                        f'Generated and applied temporary recovery password for '
                        f'{target_user.full_name} ({target_user.email}).'
                    ),
                    'mode': mode,
                    'temporary_password': temp_password,
                    'reset_url': reset_url,
                    'user_id': target_user.id,
                    'email': target_user.email,
                    'full_name': target_user.full_name,
                    'role': target_user.role,
                },
                status=status.HTTP_200_OK,
            )

        reset_url = _build_password_reset_url(target_user)
        email_sent = False
        if send_email:
            try:
                _send_password_reset_email(target_user)
                email_sent = True
            except Exception:
                logger.warning('Admin-triggered password reset email dispatch failed.')

        return Response(
            {
                'detail': (
                    f'Password reset link ready for {target_user.full_name} ({target_user.email}).'
                ),
                'mode': mode,
                'reset_url': reset_url,
                'email_sent': email_sent,
                'user_id': target_user.id,
                'email': target_user.email,
                'full_name': target_user.full_name,
                'role': target_user.role,
            },
            status=status.HTTP_200_OK,
        )


def _active_students_queryset():
    return (
        StudentProfile.objects.select_related('user')
        .filter(user__is_active=True, user__role=UserRole.STUDENT)
        .order_by('user__last_name', 'user__first_name', 'student_id', 'id')
    )


def _build_student_current_team_map(student_profiles: list[StudentProfile]) -> dict[int, dict]:
    """Bulk-resolve active non-disbanded Team summary per StudentProfile without N+1 queries."""
    from apps.teams.models import TeamMembership, TeamStatus
    from apps.teams.services import resolve_department_policy

    if not student_profiles:
        return {}
    student_ids = [s.pk for s in student_profiles]
    memberships = list(
        TeamMembership.objects.select_related('team')
        .filter(student_id__in=student_ids, is_active=True)
        .exclude(team__status=TeamStatus.DISBANDED)
    )
    if not memberships:
        return {}

    team_ids = list({m.team_id for m in memberships})
    counts_qs = (
        TeamMembership.objects.filter(team_id__in=team_ids, is_active=True)
        .values('team_id')
        .annotate(total=Count('id'))
    )
    team_member_counts = {row['team_id']: row['total'] for row in counts_qs}
    dept_max_cache: dict[str, int] = {}

    result: dict[int, dict] = {}
    for m in memberships:
        team = m.team
        if team.normalized_department not in dept_max_cache:
            dept_max_cache[team.normalized_department] = resolve_department_policy(
                team.department
            ).max_team_size
        result[m.student_id] = {
            'id': team.id,
            'name': team.name,
            'status': team.status,
            'role': m.role,
            'member_count': team_member_counts.get(team.pk, 1),
            'max_members': dept_max_cache[team.normalized_department],
        }
    return result


class StudentDirectoryListView(APIView):
    """
    Lists active student profiles for authenticated users and supports
    search by name, student ID, department, or research/project interests,
    plus team availability filtering.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        from apps.teams.models import TeamMembership, TeamStatus

        base_qs = _active_students_queryset()
        departments = sorted(
            {
                dept.strip()
                for dept in base_qs.values_list('department', flat=True)
                if dept and dept.strip()
            }
        )

        queryset = base_qs
        search = request.query_params.get('search', '').strip()
        department = request.query_params.get('department', '').strip()
        team_status = request.query_params.get('team_status', '').strip().lower()

        if department:
            queryset = queryset.filter(department__iexact=department)

        if team_status in ('available', 'unassigned', 'no_team'):
            teamed_ids = (
                TeamMembership.objects.filter(is_active=True)
                .exclude(team__status=TeamStatus.DISBANDED)
                .values_list('student_id', flat=True)
            )
            queryset = queryset.exclude(pk__in=teamed_ids)
        elif team_status in ('in_team', 'teamed'):
            teamed_ids = (
                TeamMembership.objects.filter(is_active=True)
                .exclude(team__status=TeamStatus.DISBANDED)
                .values_list('student_id', flat=True)
            )
            queryset = queryset.filter(pk__in=teamed_ids)

        if search:
            queryset = queryset.annotate(
                full_name_text=Concat(
                    'user__first_name',
                    Value(' '),
                    'user__last_name',
                ),
                interests_text=Cast('research_interests', output_field=TextField()),
            ).filter(
                Q(user__first_name__icontains=search)
                | Q(user__last_name__icontains=search)
                | Q(full_name_text__icontains=search)
                | Q(student_id__icontains=search)
                | Q(department__icontains=search)
                | Q(batch_or_semester__icontains=search)
                | Q(interests_text__icontains=search)
            )

        students_list = list(queryset)
        current_team_map = _build_student_current_team_map(students_list)

        return Response(
            {
                'students': StudentDirectorySerializer(
                    students_list,
                    many=True,
                    context={'current_team_map': current_team_map},
                ).data,
                'departments': departments,
            },
            status=status.HTTP_200_OK,
        )


class StudentDirectoryDetailView(APIView):
    """Returns full directory profile details for a single active student."""

    permission_classes = [IsAuthenticated]

    def get(self, request, pk: int):
        from apps.teams.models import InvitationStatus, TeamInvitation
        from apps.teams.services import get_active_membership

        profile = get_object_or_404(_active_students_queryset(), pk=pk)
        current_team_map = _build_student_current_team_map([profile])

        pending_invitation = None
        if request.user.role == UserRole.STUDENT:
            viewer_profile = StudentProfile.objects.filter(user=request.user).first()
            if viewer_profile is not None and viewer_profile.pk != profile.pk:
                viewer_membership = get_active_membership(viewer_profile)
                if (
                    viewer_membership is not None
                    and viewer_membership.team.leader_id == viewer_profile.pk
                ):
                    inv = (
                        TeamInvitation.objects.filter(
                            team=viewer_membership.team,
                            invitee=profile,
                            status=InvitationStatus.PENDING,
                        )
                        .order_by('-created_at', '-id')
                        .first()
                    )
                    if inv is not None:
                        pending_invitation = {
                            'id': inv.id,
                            'team_id': inv.team_id,
                            'status': inv.status,
                            'message': inv.message,
                            'created_at': inv.created_at,
                        }

        return Response(
            {
                'student': StudentDirectoryDetailSerializer(
                    profile,
                    context={
                        'current_team_map': current_team_map,
                        'pending_invitation': pending_invitation,
                    },
                ).data
            },
            status=status.HTTP_200_OK,
        )


class NotificationListView(APIView):
    """Lists recent in-app notifications and unread count for the authenticated user."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        qs = Notification.objects.select_related('actor').filter(recipient=request.user)
        unread_count = qs.filter(is_read=False).count()
        items = list(qs.order_by('-created_at', '-id')[:40])
        return Response(
            {
                'notifications': NotificationSerializer(items, many=True).data,
                'unread_count': unread_count,
            },
            status=status.HTTP_200_OK,
        )


class NotificationMarkReadView(APIView):
    """Marks a single notification belonging to the current user as read."""

    permission_classes = [IsAuthenticated]

    def post(self, request, pk: int):
        notification = get_object_or_404(
            Notification.objects.select_related('actor'),
            pk=pk,
            recipient=request.user,
        )
        if not notification.is_read:
            notification.is_read = True
            notification.save(update_fields=['is_read'])
        unread_count = Notification.objects.filter(
            recipient=request.user,
            is_read=False,
        ).count()
        return Response(
            {
                'notification': NotificationSerializer(notification).data,
                'unread_count': unread_count,
            },
            status=status.HTTP_200_OK,
        )


class NotificationMarkAllReadView(APIView):
    """Marks all unread notifications for the authenticated user as read."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        Notification.objects.filter(
            recipient=request.user,
            is_read=False,
        ).update(is_read=True)
        return Response({'unread_count': 0}, status=status.HTTP_200_OK)
