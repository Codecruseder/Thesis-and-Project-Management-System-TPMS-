from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from django.utils.translation import gettext_lazy as _

from .models import (
    CoordinatorProfile,
    EmailVerificationToken,
    FacultyProfile,
    Notification,
    StudentProfile,
    User,
)


class StudentProfileInline(admin.StackedInline):
    model = StudentProfile
    can_delete = False
    extra = 0
    verbose_name_plural = 'Student profile'


class FacultyProfileInline(admin.StackedInline):
    model = FacultyProfile
    can_delete = False
    extra = 0
    verbose_name_plural = 'Faculty profile'


class CoordinatorProfileInline(admin.StackedInline):
    model = CoordinatorProfile
    can_delete = False
    extra = 0
    verbose_name_plural = 'Coordinator authorization profile'


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    """
    Django Admin configuration for the email-based User model.

    Authorized staff/superusers provision FACULTY, COORDINATOR, ADMIN, and
    DEFENSE_PANEL accounts here while keeping application `role` distinct from
    Django's `is_staff` and `is_superuser` flags.
    """

    ordering = ('email',)
    list_display = (
        'email',
        'first_name',
        'last_name',
        'role',
        'is_active',
        'is_staff',
        'date_joined',
    )
    list_filter = ('role', 'is_active', 'is_staff', 'is_superuser')
    search_fields = ('email', 'recovery_email', 'first_name', 'last_name')
    inlines = (StudentProfileInline, FacultyProfileInline, CoordinatorProfileInline)

    fieldsets = (
        (None, {'fields': ('email', 'recovery_email', 'password')}),
        (_('Personal info'), {'fields': ('first_name', 'last_name')}),
        (_('Application role'), {'fields': ('role',)}),
        (
            _('Django admin permissions'),
            {
                'fields': (
                    'is_active',
                    'is_staff',
                    'is_superuser',
                    'groups',
                    'user_permissions',
                ),
            },
        ),
        (_('Important dates'), {'fields': ('last_login', 'date_joined')}),
    )

    add_fieldsets = (
        (
            None,
            {
                'classes': ('wide',),
                'fields': (
                    'email',
                    'first_name',
                    'last_name',
                    'role',
                    'password1',
                    'password2',
                    'is_active',
                    'is_staff',
                ),
            },
        ),
    )


@admin.register(StudentProfile)
class StudentProfileAdmin(admin.ModelAdmin):
    list_display = ('student_id', 'user', 'department', 'batch_or_semester')
    search_fields = ('student_id', 'user__email', 'department')
    list_filter = ('department',)


@admin.register(FacultyProfile)
class FacultyProfileAdmin(admin.ModelAdmin):
    list_display = (
        'user',
        'department',
        'designation',
        'completed_theses_count',
        'supervised_students_count',
    )
    search_fields = ('user__email', 'user__first_name', 'user__last_name', 'department')
    list_filter = ('department',)


@admin.register(CoordinatorProfile)
class CoordinatorProfileAdmin(admin.ModelAdmin):
    list_display = ('user', 'department', 'updated_at')
    search_fields = ('user__email', 'user__first_name', 'user__last_name', 'department')
    list_filter = ('department',)


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ('title', 'recipient', 'notification_type', 'is_read', 'created_at')
    list_filter = ('notification_type', 'is_read')
    search_fields = ('title', 'message', 'recipient__email')
