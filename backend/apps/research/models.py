from django.core.validators import MinValueValidator
from django.db import models

from apps.accounts.models import FacultyProfile


class OpportunityStatus(models.TextChoices):
    OPEN = 'OPEN', 'Open'
    CLOSED = 'CLOSED', 'Closed'


class ResearchOpportunity(models.Model):
    """Research topic or capstone project opportunity published by a faculty member."""

    faculty = models.ForeignKey(
        FacultyProfile,
        on_delete=models.CASCADE,
        related_name='research_opportunities',
    )
    title = models.CharField(max_length=200)
    description = models.TextField()
    research_area = models.CharField(max_length=150, db_index=True)
    required_skills = models.JSONField(default=list, blank=True)
    max_teams = models.PositiveIntegerField(validators=[MinValueValidator(1)])
    status = models.CharField(
        max_length=10,
        choices=OpportunityStatus.choices,
        default=OpportunityStatus.OPEN,
        db_index=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at', '-id']
        verbose_name_plural = 'Research opportunities'

    def __str__(self) -> str:
        return f'{self.title} ({self.get_status_display()})'
