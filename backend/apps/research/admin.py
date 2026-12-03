from django.contrib import admin

from .models import OpportunityApplication, ResearchOpportunity


@admin.register(ResearchOpportunity)
class ResearchOpportunityAdmin(admin.ModelAdmin):
    list_display = (
        'title',
        'poster_role',
        'faculty',
        'student',
        'research_area',
        'max_teams',
        'status',
        'created_at',
    )
    list_filter = ('poster_role', 'status', 'research_area')
    search_fields = (
        'title',
        'research_area',
        'faculty__user__first_name',
        'faculty__user__last_name',
        'faculty__user__email',
        'student__user__first_name',
        'student__user__last_name',
        'student__user__email',
    )


@admin.register(OpportunityApplication)
class OpportunityApplicationAdmin(admin.ModelAdmin):
    list_display = (
        'opportunity',
        'applicant_student',
        'application_type',
        'semester_number',
        'status',
        'created_at',
    )
    list_filter = ('status', 'application_type')
    search_fields = (
        'opportunity__title',
        'applicant_student__user__email',
        'applicant_student__student_id',
    )
