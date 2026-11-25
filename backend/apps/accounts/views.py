from django.contrib.auth import authenticate, login, logout
from django.db.models import Q, TextField, Value
from django.db.models.functions import Cast, Concat
from django.shortcuts import get_object_or_404
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import FacultyProfile, User, UserRole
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
    FacultyActivationSerializer,
    FacultyCreateSerializer,
    FacultyDirectoryDetailSerializer,
    FacultyDirectorySerializer,
    FacultyManageSerializer,
    FacultyManageUpdateSerializer,
    FacultyProfileSerializer,
    FacultyProfileUpdateSerializer,
    LoginSerializer,
    ProfileUpdateSerializer,
    StudentRegistrationSerializer,
    UserSerializer,
)


@method_decorator(ensure_csrf_cookie, name='dispatch')
class CsrfCookieView(APIView):
    """Issues a CSRF cookie so the React SPA can perform state-changing requests."""

    permission_classes = [AllowAny]

    def get(self, request):
        return Response({'detail': 'CSRF cookie set.'}, status=status.HTTP_200_OK)


@method_decorator(csrf_protect, name='dispatch')
class StudentRegisterView(APIView):
    """Public registration endpoint restricted exclusively to students."""

    permission_classes = [AllowAny]

    def post(self, request):
        serializer = StudentRegistrationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        login(request, user)
        return Response(
            {'user': UserSerializer(user).data},
            status=status.HTTP_201_CREATED,
        )


@method_decorator(csrf_protect, name='dispatch')
class LoginView(APIView):
    """Authenticates an active user via email and password using Django sessions."""

    permission_classes = [AllowAny]

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data['email']
        password = serializer.validated_data['password']

        candidate = User.objects.filter(email__iexact=email).first()
        if candidate is not None and candidate.check_password(password) and not candidate.is_active:
            return Response(
                {'detail': 'This account is inactive. Please contact an administrator.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        user = authenticate(request, email=email, password=password)
        if user is None:
            return Response(
                {'detail': 'Invalid email or password.'},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        login(request, user)
        return Response({'user': UserSerializer(user).data}, status=status.HTTP_200_OK)


class LogoutView(APIView):
    """Logs out the currently authenticated session."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        logout(request)
        return Response({'detail': 'Logged out successfully.'}, status=status.HTTP_200_OK)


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


def _active_faculty_queryset():
    return (
        FacultyProfile.objects.select_related('user')
        .filter(user__is_active=True, user__role=UserRole.FACULTY)
        .order_by('user__last_name', 'user__first_name', 'id')
    )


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


def _managed_faculty_queryset(authorized_department: str | None):
    qs = FacultyProfile.objects.select_related('user').filter(
        user__role=UserRole.FACULTY
    )
    if authorized_department is not None:
        qs = qs.filter(department__iexact=authorized_department)
    return qs.order_by('user__last_name', 'user__first_name', 'id')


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
        'Capstone team creation & invitations',
        'Faculty advisor discovery & supervision requests',
        'Proposal & milestone document submissions',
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
