from django.contrib import admin

from .models import (
    DepartmentTeamPolicy,
    Team,
    TeamInvitation,
    TeamJoinRequest,
    TeamMembership,
)


@admin.register(DepartmentTeamPolicy)
class DepartmentTeamPolicyAdmin(admin.ModelAdmin):
    list_display = (
        'department',
        'normalized_department',
        'min_team_size',
        'max_team_size',
        'require_same_department',
        'is_active',
        'updated_at',
    )
    list_filter = ('is_active', 'require_same_department')
    search_fields = ('department', 'normalized_department')
    readonly_fields = ('normalized_department', 'created_at', 'updated_at')


class TeamMembershipInline(admin.TabularInline):
    model = TeamMembership
    extra = 0
    readonly_fields = ('joined_at', 'left_at')


@admin.register(Team)
class TeamAdmin(admin.ModelAdmin):
    list_display = (
        'name',
        'department',
        'status',
        'leader',
        'formed_at',
        'created_at',
    )
    list_filter = ('status', 'department')
    search_fields = ('name', 'department', 'leader__student_id', 'leader__user__email')
    readonly_fields = ('normalized_department', 'formed_at', 'disbanded_at', 'created_at', 'updated_at')
    inlines = (TeamMembershipInline,)


@admin.register(TeamInvitation)
class TeamInvitationAdmin(admin.ModelAdmin):
    list_display = (
        'team',
        'invitee',
        'invited_by',
        'status',
        'created_at',
        'responded_at',
    )
    list_filter = ('status',)
    search_fields = (
        'team__name',
        'invitee__student_id',
        'invitee__user__email',
        'invited_by__student_id',
    )


@admin.register(TeamJoinRequest)
class TeamJoinRequestAdmin(admin.ModelAdmin):
    list_display = (
        'team',
        'student',
        'status',
        'created_at',
        'responded_at',
    )
    list_filter = ('status',)
    search_fields = (
        'team__name',
        'student__student_id',
        'student__user__email',
    )
