from django.contrib import admin

from .models import ResearchOpportunity


@admin.register(ResearchOpportunity)
class ResearchOpportunityAdmin(admin.ModelAdmin):
    list_display = (
        'title',
        'faculty',
        'research_area',
        'max_teams',
        'status',
        'created_at',
    )
    list_filter = ('status', 'research_area', 'faculty__department')
    search_fields = (
        'title',
        'research_area',
        'faculty__user__first_name',
        'faculty__user__last_name',
        'faculty__user__email',
    )
