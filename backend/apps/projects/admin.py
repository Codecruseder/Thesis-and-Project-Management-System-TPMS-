from django.contrib import admin

from .models import (
    AcademicTerm,
    DefensePanelMember,
    DefenseSession,
    DocumentVersion,
    Evaluation,
    EvaluationScore,
    MilestoneFeedback,
    MilestoneTemplate,
    Project,
    ProjectMilestone,
    Rubric,
    RubricCriterion,
    SupervisionAssignment,
    SupervisionRequest,
)


@admin.register(AcademicTerm)
class AcademicTermAdmin(admin.ModelAdmin):
    list_display = ('name', 'is_active', 'start_date', 'end_date', 'created_at')
    list_filter = ('is_active',)
    search_fields = ('name',)


@admin.register(Project)
class ProjectAdmin(admin.ModelAdmin):
    list_display = (
        'title',
        'team',
        'department',
        'academic_term',
        'project_type',
        'status',
        'created_at',
    )
    list_filter = ('project_type', 'status', 'academic_term', 'department')
    search_fields = ('title', 'problem_summary', 'team__name', 'department')


@admin.register(SupervisionRequest)
class SupervisionRequestAdmin(admin.ModelAdmin):
    list_display = (
        'project',
        'faculty',
        'status',
        'requested_by',
        'created_at',
        'responded_at',
    )
    list_filter = ('status',)
    search_fields = (
        'project__title',
        'project__team__name',
        'faculty__user__email',
        'faculty__user__first_name',
        'faculty__user__last_name',
    )


@admin.register(SupervisionAssignment)
class SupervisionAssignmentAdmin(admin.ModelAdmin):
    list_display = (
        'project',
        'faculty',
        'is_active',
        'confirmed_by',
        'assigned_at',
        'ended_at',
    )
    list_filter = ('is_active',)
    search_fields = (
        'project__title',
        'faculty__user__email',
        'confirmed_by__email',
    )


@admin.register(MilestoneTemplate)
class MilestoneTemplateAdmin(admin.ModelAdmin):
    list_display = (
        'title',
        'department',
        'academic_term',
        'stage_kind',
        'order',
        'weight_percentage',
        'due_date',
        'is_active',
    )
    list_filter = ('stage_kind', 'is_active', 'academic_term', 'department')
    search_fields = ('title', 'description', 'department')


@admin.register(ProjectMilestone)
class ProjectMilestoneAdmin(admin.ModelAdmin):
    list_display = (
        'title',
        'project',
        'stage_kind',
        'order',
        'status',
        'due_date',
        'submitted_at',
        'approved_at',
    )
    list_filter = ('stage_kind', 'status')
    search_fields = ('title', 'project__title', 'project__team__name')


@admin.register(DocumentVersion)
class DocumentVersionAdmin(admin.ModelAdmin):
    list_display = (
        'original_filename',
        'milestone',
        'version_number',
        'file_size',
        'uploaded_by',
        'created_at',
    )
    list_filter = ('created_at',)
    search_fields = ('original_filename', 'milestone__title', 'project__title', 'uploaded_by__email')
    readonly_fields = (
        'project',
        'milestone',
        'version_number',
        'file',
        'original_filename',
        'file_size',
        'mime_type',
        'uploaded_by',
        'change_notes',
        'created_at',
    )

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(MilestoneFeedback)
class MilestoneFeedbackAdmin(admin.ModelAdmin):
    list_display = ('milestone', 'parent', 'document_version', 'author', 'action', 'created_at')
    list_filter = ('action', 'created_at')
    search_fields = ('milestone__title', 'comment', 'author__email')


@admin.register(Rubric)
class RubricAdmin(admin.ModelAdmin):
    list_display = ('name', 'department', 'academic_term', 'rubric_type', 'is_active', 'created_at')
    list_filter = ('rubric_type', 'is_active', 'academic_term', 'department')
    search_fields = ('name', 'description', 'department')


@admin.register(RubricCriterion)
class RubricCriterionAdmin(admin.ModelAdmin):
    list_display = ('title', 'rubric', 'order', 'scoring_scope', 'weight_percentage', 'max_score')
    list_filter = ('scoring_scope', 'rubric__rubric_type')
    search_fields = ('title', 'rubric__name')


@admin.register(DefenseSession)
class DefenseSessionAdmin(admin.ModelAdmin):
    list_display = (
        'project',
        'status',
        'scheduled_at',
        'location_or_link',
        'defense_weight_percentage',
        'scheduled_by',
        'finalized_at',
    )
    list_filter = ('status', 'scheduled_at')
    search_fields = ('project__title', 'project__team__name', 'location_or_link')


@admin.register(DefensePanelMember)
class DefensePanelMemberAdmin(admin.ModelAdmin):
    list_display = ('defense_session', 'evaluator', 'panel_role', 'assigned_at')
    list_filter = ('panel_role',)
    search_fields = ('defense_session__project__title', 'evaluator__email')


@admin.register(Evaluation)
class EvaluationAdmin(admin.ModelAdmin):
    list_display = ('project', 'rubric', 'milestone', 'defense_session', 'evaluator', 'is_finalized', 'submitted_at')
    list_filter = ('is_finalized', 'rubric__rubric_type')
    search_fields = ('project__title', 'evaluator__email', 'rubric__name')


@admin.register(EvaluationScore)
class EvaluationScoreAdmin(admin.ModelAdmin):
    list_display = ('evaluation', 'criterion', 'student', 'score')
    search_fields = ('evaluation__project__title', 'criterion__title', 'student__email')
