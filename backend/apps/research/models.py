import re

from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import Q

from apps.accounts.models import FacultyProfile, StudentProfile


class OpportunityStatus(models.TextChoices):
    OPEN = 'OPEN', 'Open'
    CLOSED = 'CLOSED', 'Closed'


class PosterRole(models.TextChoices):
    FACULTY = 'FACULTY', 'Faculty'
    STUDENT = 'STUDENT', 'Student'


class ApplicationType(models.TextChoices):
    THESIS = 'THESIS', 'Thesis'
    PROJECT = 'PROJECT', 'Project / Capstone'


class ApplicationStatus(models.TextChoices):
    PENDING = 'PENDING', 'Pending'
    ACCEPTED = 'ACCEPTED', 'Accepted'
    REJECTED = 'REJECTED', 'Rejected'
    WITHDRAWN = 'WITHDRAWN', 'Withdrawn'


MIN_THESIS_SEMESTER = 9


def extract_semester_number(batch_or_semester: str | None) -> int | None:
    """
    Parse an integer semester (1..20) from strings like '9th', '10th', 'Semester 9',
    '9', etc., while ignoring 4-digit calendar years such as 'Fall 2026'.
    """
    raw = (batch_or_semester or '').strip()
    if not raw:
        return None
    matches = re.findall(r'\b(\d{1,4})(?:st|nd|rd|th)?\b', raw, flags=re.IGNORECASE)
    for token in matches:
        num = int(token)
        if 1 <= num <= 20:
            return num
    return None


class ResearchOpportunity(models.Model):
    """Research topic or capstone project opportunity published by faculty or students."""

    poster_role = models.CharField(
        max_length=16,
        choices=PosterRole.choices,
        default=PosterRole.FACULTY,
        db_index=True,
    )
    faculty = models.ForeignKey(
        FacultyProfile,
        on_delete=models.CASCADE,
        related_name='research_opportunities',
        null=True,
        blank=True,
    )
    student = models.ForeignKey(
        StudentProfile,
        on_delete=models.CASCADE,
        related_name='research_opportunities',
        null=True,
        blank=True,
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

    @property
    def poster_department(self) -> str:
        if self.poster_role == PosterRole.STUDENT and self.student_id:
            return self.student.department or ''
        if self.faculty_id:
            return self.faculty.department or ''
        return ''

    def __str__(self) -> str:
        return f'{self.title} [{self.get_poster_role_display()}] ({self.get_status_display()})'


class OpportunityApplication(models.Model):
    """Application submitted by a student to join or conduct a research/thesis opportunity."""

    opportunity = models.ForeignKey(
        ResearchOpportunity,
        on_delete=models.CASCADE,
        related_name='applications',
    )
    applicant_student = models.ForeignKey(
        StudentProfile,
        on_delete=models.CASCADE,
        related_name='opportunity_applications',
    )
    team = models.ForeignKey(
        'teams.Team',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='opportunity_applications',
    )
    application_type = models.CharField(
        max_length=16,
        choices=ApplicationType.choices,
        default=ApplicationType.THESIS,
    )
    semester_number = models.PositiveSmallIntegerField(null=True, blank=True)
    cover_message = models.TextField()
    status = models.CharField(
        max_length=16,
        choices=ApplicationStatus.choices,
        default=ApplicationStatus.PENDING,
        db_index=True,
    )
    reviewer_note = models.TextField(blank=True, default='')
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='reviewed_opportunity_applications',
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at', '-id']
        constraints = [
            models.UniqueConstraint(
                fields=['opportunity', 'applicant_student'],
                condition=Q(status__in=[ApplicationStatus.PENDING, ApplicationStatus.ACCEPTED]),
                name='unique_active_opportunity_application',
            ),
        ]

    def __str__(self) -> str:
        return f'{self.applicant_student} -> {self.opportunity.title} ({self.get_status_display()})'
