from django.urls import path

from .views import (
    AdminDashboardView,
    CoordinatorDashboardView,
    CsrfCookieView,
    CurrentUserView,
    DefensePanelDashboardView,
    FacultyActivationView,
    FacultyDashboardView,
    FacultyDirectoryDetailView,
    FacultyDirectoryListView,
    FacultyManagementDetailView,
    FacultyManagementListCreateView,
    FacultyProfileView,
    LoginView,
    LogoutView,
    StudentDashboardView,
    StudentRegisterView,
)

urlpatterns = [
    path('auth/csrf/', CsrfCookieView.as_view(), name='auth-csrf'),
    path('auth/register/', StudentRegisterView.as_view(), name='auth-register'),
    path('auth/login/', LoginView.as_view(), name='auth-login'),
    path('auth/logout/', LogoutView.as_view(), name='auth-logout'),
    path('auth/me/', CurrentUserView.as_view(), name='auth-me'),
    path('faculty/', FacultyDirectoryListView.as_view(), name='faculty-list'),
    path('faculty/me/', FacultyProfileView.as_view(), name='faculty-me'),
    path('faculty/<int:pk>/', FacultyDirectoryDetailView.as_view(), name='faculty-detail'),
    path(
        'faculty-management/',
        FacultyManagementListCreateView.as_view(),
        name='faculty-management-list',
    ),
    path(
        'faculty-management/<int:pk>/',
        FacultyManagementDetailView.as_view(),
        name='faculty-management-detail',
    ),
    path(
        'faculty-management/<int:pk>/status/',
        FacultyActivationView.as_view(),
        name='faculty-management-status',
    ),
    path('dashboards/student/', StudentDashboardView.as_view(), name='dashboard-student'),
    path('dashboards/faculty/', FacultyDashboardView.as_view(), name='dashboard-faculty'),
    path(
        'dashboards/coordinator/',
        CoordinatorDashboardView.as_view(),
        name='dashboard-coordinator',
    ),
    path('dashboards/admin/', AdminDashboardView.as_view(), name='dashboard-admin'),
    path(
        'dashboards/defense-panel/',
        DefensePanelDashboardView.as_view(),
        name='dashboard-defense-panel',
    ),
]
