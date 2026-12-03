from django.core.exceptions import ValidationError
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import F, Q

from apps.accounts.models import StudentProfile


def normalize_department_display(value: str | None) -> str:
    """Collapse surrounding and internal whitespace without altering aliases."""
    return ' '.join((value or '').strip().split())


def normalize_department_key(value: str | None) -> str:
    """Return canonical lowercase key preserving exact department text tokens."""
    return normalize_department_display(value).lower()


class DepartmentTeamPolicy(models.Model):
    """Admin-configurable team size and eligibility policy per department."""

    department = models.CharField(max_length=120)
    normalized_department = models.CharField(
        max_length=120,
        unique=True,
        db_index=True,
        editable=False,
    )
    min_team_size = models.PositiveSmallIntegerField(
        default=2,
        validators=[MinValueValidator(1)],
    )
    max_team_size = models.PositiveSmallIntegerField(
        default=4,
        validators=[MinValueValidator(1)],
    )
    require_same_department = models.BooleanField(default=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['department']
        verbose_name = 'Department team policy'
        verbose_name_plural = 'Department team policies'
        constraints = [
            models.CheckConstraint(
                condition=Q(min_team_size__gte=1),
                name='team_policy_min_size_gte_1',
            ),
            models.CheckConstraint(
                condition=Q(max_team_size__gte=F('min_team_size')),
                name='team_policy_max_gte_min',
            ),
        ]

    def clean(self) -> None:
        cleaned_dept = normalize_department_display(self.department)
        if not cleaned_dept:
            raise ValidationError({'department': 'Department name is required.'})
        self.department = cleaned_dept
        self.normalized_department = normalize_department_key(cleaned_dept)

        if self.min_team_size < 1:
            raise ValidationError(
                {'min_team_size': 'Minimum team size must be at least 1.'}
            )
        if self.max_team_size < self.min_team_size:
            raise ValidationError(
                {
                    'max_team_size': (
                        'Maximum team size must be greater than or equal to minimum team size.'
                    )
                }
            )

    def save(self, *args, **kwargs):
        self.full_clean()
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f'{self.department} ({self.min_team_size}-{self.max_team_size} members)'


class TeamStatus(models.TextChoices):
    DRAFT = 'DRAFT', 'Draft'
    FORMED = 'FORMED', 'Formed'
    DISBANDED = 'DISBANDED', 'Disbanded'


class Team(models.Model):
    """Student capstone/thesis team with department-scoped formation lifecycle."""

    name = models.CharField(max_length=120)
    department = models.CharField(max_length=120)
    normalized_department = models.CharField(
        max_length=120,
        db_index=True,
        editable=False,
    )
    leader = models.ForeignKey(
        StudentProfile,
        on_delete=models.PROTECT,
        related_name='led_teams',
        null=True,
        blank=True,
    )
    status = models.CharField(
        max_length=16,
        choices=TeamStatus.choices,
        default=TeamStatus.DRAFT,
        db_index=True,
    )
    formed_at = models.DateTimeField(null=True, blank=True)
    disbanded_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at', '-id']
        constraints = [
            models.CheckConstraint(
                condition=(
                    Q(status=TeamStatus.DISBANDED, leader__isnull=True)
                    | (~Q(status=TeamStatus.DISBANDED) & Q(leader__isnull=False))
                ),
                name='team_active_requires_leader_disbanded_null',
            ),
        ]

    def clean(self) -> None:
        self.name = ' '.join((self.name or '').strip().split())
        if not self.name:
            raise ValidationError({'name': 'Team name is required.'})

        self.department = normalize_department_display(self.department)
        if not self.department:
            raise ValidationError({'department': 'Team department is required.'})
        self.normalized_department = normalize_department_key(self.department)

        if self.status == TeamStatus.DISBANDED and self.leader is not None:
            raise ValidationError(
                {'leader': 'Disbanded teams must not retain a leader.'}
            )
        if self.status != TeamStatus.DISBANDED and self.leader is None:
            raise ValidationError(
                {'leader': 'Every active team must have an assigned leader.'}
            )

    def save(self, *args, **kwargs):
        self.department = normalize_department_display(self.department)
        self.normalized_department = normalize_department_key(self.department)
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f'{self.name} ({self.get_status_display()})'


class MembershipRole(models.TextChoices):
    LEADER = 'LEADER', 'Leader'
    MEMBER = 'MEMBER', 'Member'


class TeamMembership(models.Model):
    """Tracks confirmed membership and leadership role inside a Team."""

    team = models.ForeignKey(
        Team,
        on_delete=models.CASCADE,
        related_name='memberships',
    )
    student = models.ForeignKey(
        StudentProfile,
        on_delete=models.CASCADE,
        related_name='team_memberships',
    )
    role = models.CharField(
        max_length=16,
        choices=MembershipRole.choices,
        default=MembershipRole.MEMBER,
    )
    is_active = models.BooleanField(default=True, db_index=True)
    joined_at = models.DateTimeField(auto_now_add=True)
    left_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['joined_at', 'id']
        constraints = [
            models.UniqueConstraint(
                fields=['student'],
                condition=Q(is_active=True),
                name='unique_active_team_per_student',
            ),
            models.UniqueConstraint(
                fields=['team'],
                condition=Q(is_active=True, role=MembershipRole.LEADER),
                name='unique_active_leader_per_team',
            ),
            models.UniqueConstraint(
                fields=['team', 'student'],
                condition=Q(is_active=True),
                name='unique_active_student_per_team',
            ),
        ]

    def __str__(self) -> str:
        state = 'Active' if self.is_active else 'Left'
        return f'{self.student.student_id} in {self.team.name} ({self.role}, {state})'


class InvitationStatus(models.TextChoices):
    PENDING = 'PENDING', 'Pending'
    ACCEPTED = 'ACCEPTED', 'Accepted'
    DECLINED = 'DECLINED', 'Declined'
    CANCELLED = 'CANCELLED', 'Cancelled'


class TeamInvitation(models.Model):
    """Tracks invitations sent by a team leader to eligible students."""

    team = models.ForeignKey(
        Team,
        on_delete=models.CASCADE,
        related_name='invitations',
    )
    invited_by = models.ForeignKey(
        StudentProfile,
        on_delete=models.CASCADE,
        related_name='sent_team_invitations',
    )
    invitee = models.ForeignKey(
        StudentProfile,
        on_delete=models.CASCADE,
        related_name='received_team_invitations',
    )
    status = models.CharField(
        max_length=16,
        choices=InvitationStatus.choices,
        default=InvitationStatus.PENDING,
        db_index=True,
    )
    message = models.CharField(max_length=300, blank=True, default='')
    responded_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at', '-id']
        constraints = [
            models.UniqueConstraint(
                fields=['team', 'invitee'],
                condition=Q(status=InvitationStatus.PENDING),
                name='unique_pending_invite_per_team_student',
            ),
        ]

    def __str__(self) -> str:
        return f'Invite {self.invitee.student_id} -> {self.team.name} ({self.status})'


class TeamJoinRequestStatus(models.TextChoices):
    PENDING = 'PENDING', 'Pending'
    ACCEPTED = 'ACCEPTED', 'Accepted'
    DECLINED = 'DECLINED', 'Declined'
    CANCELLED = 'CANCELLED', 'Cancelled'


class TeamJoinRequest(models.Model):
    """Tracks requests submitted by students applying to join an existing team."""

    team = models.ForeignKey(
        Team,
        on_delete=models.CASCADE,
        related_name='join_requests',
    )
    student = models.ForeignKey(
        StudentProfile,
        on_delete=models.CASCADE,
        related_name='team_join_requests',
    )
    message = models.CharField(max_length=500, blank=True, default='')
    status = models.CharField(
        max_length=16,
        choices=TeamJoinRequestStatus.choices,
        default=TeamJoinRequestStatus.PENDING,
        db_index=True,
    )
    responded_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at', '-id']
        constraints = [
            models.UniqueConstraint(
                fields=['team', 'student'],
                condition=Q(status=TeamJoinRequestStatus.PENDING),
                name='unique_pending_join_request_per_team_student',
            ),
        ]

    def __str__(self) -> str:
        return f'JoinRequest {self.student.student_id} -> {self.team.name} ({self.status})'
