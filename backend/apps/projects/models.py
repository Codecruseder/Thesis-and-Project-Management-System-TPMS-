from decimal import Decimal

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import Q

from apps.teams.models import normalize_department_display, normalize_department_key


class AcademicTerm(models.Model):
    """Academic semester/term cycle bounding project creation and faculty quotas."""

    name = models.CharField(max_length=80, unique=True)
    is_active = models.BooleanField(default=False, db_index=True)
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-is_active', '-start_date', '-id']
        constraints = [
            models.UniqueConstraint(
                fields=['is_active'],
                condition=Q(is_active=True),
                name='unique_single_active_academic_term',
            ),
        ]

    @classmethod
    def get_active_term(cls) -> 'AcademicTerm | None':
        return cls.objects.filter(is_active=True).order_by('-id').first()

    def clean(self) -> None:
        self.name = ' '.join((self.name or '').strip().split())
        if not self.name:
            raise ValidationError({'name': 'Academic term name is required.'})
        if self.start_date and self.end_date and self.end_date < self.start_date:
            raise ValidationError(
                {'end_date': 'End date must be on or after the start date.'}
            )

    def save(self, *args, **kwargs):
        self.name = ' '.join((self.name or '').strip().split())
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f'{self.name}{" (Active)" if self.is_active else ""}'


class Project(models.Model):
    """Central academic thesis or capstone project owned by a formed student team."""

    class Type(models.TextChoices):
        THESIS = 'THESIS', 'Thesis'
        CAPSTONE = 'CAPSTONE', 'Capstone'

    class Status(models.TextChoices):
        TOPIC_PROPOSED = 'TOPIC_PROPOSED', 'Topic Proposed'
        SUPERVISION_PENDING = 'SUPERVISION_PENDING', 'Supervision Pending'
        SUPERVISOR_ASSIGNED = 'SUPERVISOR_ASSIGNED', 'Supervisor Assigned'
        PROPOSAL_SUBMITTED = 'PROPOSAL_SUBMITTED', 'Proposal Submitted'
        PROPOSAL_REVISION = 'PROPOSAL_REVISION', 'Proposal Revision'
        IN_PROGRESS = 'IN_PROGRESS', 'In Progress'
        FINAL_SUBMITTED = 'FINAL_SUBMITTED', 'Final Submitted'
        DEFENSE_SCHEDULED = 'DEFENSE_SCHEDULED', 'Defense Scheduled'
        DEFENSE_EVALUATION = 'DEFENSE_EVALUATION', 'Defense Evaluation'
        COMPLETED = 'COMPLETED', 'Completed'
        ON_HOLD = 'ON_HOLD', 'On Hold'
        WITHDRAWN = 'WITHDRAWN', 'Withdrawn'

    team = models.ForeignKey(
        'teams.Team',
        on_delete=models.PROTECT,
        related_name='projects',
    )
    department = models.CharField(max_length=120)
    normalized_department = models.CharField(
        max_length=120,
        db_index=True,
        editable=False,
    )
    academic_term = models.ForeignKey(
        AcademicTerm,
        on_delete=models.PROTECT,
        related_name='projects',
    )
    source_opportunity = models.ForeignKey(
        'research.ResearchOpportunity',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='sourced_projects',
    )
    title = models.CharField(max_length=255)
    problem_summary = models.TextField()
    keywords = models.JSONField(default=list, blank=True)
    project_type = models.CharField(
        max_length=16,
        choices=Type.choices,
        default=Type.CAPSTONE,
    )
    status = models.CharField(
        max_length=24,
        choices=Status.choices,
        default=Status.TOPIC_PROPOSED,
        db_index=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at', '-id']
        constraints = [
            models.UniqueConstraint(
                fields=['team', 'academic_term'],
                condition=~Q(status='WITHDRAWN'),
                name='unique_active_project_per_team_term',
            ),
        ]

    def clean(self) -> None:
        self.department = normalize_department_display(self.department)
        if not self.department and self.team_id:
            self.department = normalize_department_display(self.team.department)
        if not self.department:
            raise ValidationError({'department': 'Project department is required.'})
        self.normalized_department = normalize_department_key(self.department)
        self.title = ' '.join((self.title or '').strip().split())
        if not self.title:
            raise ValidationError({'title': 'Project title is required.'})

    def save(self, *args, **kwargs):
        if not self.department and self.team_id:
            self.department = self.team.department
        self.department = normalize_department_display(self.department)
        self.normalized_department = normalize_department_key(self.department)
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f'{self.title} ({self.team.name} · {self.get_status_display()})'


class SupervisionRequest(models.Model):
    """Two-step supervision request sent by a formed project team before official assignment."""

    class Status(models.TextChoices):
        PENDING_FACULTY = 'PENDING_FACULTY', 'Pending Faculty'
        FACULTY_ACCEPTED = 'FACULTY_ACCEPTED', 'Faculty Accepted'
        FACULTY_DECLINED = 'FACULTY_DECLINED', 'Faculty Declined'
        COORDINATOR_CONFIRMED = 'COORDINATOR_CONFIRMED', 'Coordinator Confirmed'
        COORDINATOR_REJECTED = 'COORDINATOR_REJECTED', 'Coordinator Rejected'
        WITHDRAWN = 'WITHDRAWN', 'Withdrawn'
        EXPIRED = 'EXPIRED', 'Expired'

    OPEN_STATUSES = (Status.PENDING_FACULTY, Status.FACULTY_ACCEPTED)

    project = models.ForeignKey(
        Project,
        on_delete=models.CASCADE,
        related_name='supervision_requests',
    )
    faculty = models.ForeignKey(
        'accounts.FacultyProfile',
        on_delete=models.PROTECT,
        related_name='supervision_requests',
    )
    opportunity = models.ForeignKey(
        'research.ResearchOpportunity',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='supervision_requests',
    )
    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='sent_supervision_requests',
    )
    pitch_message = models.TextField(blank=True, default='')
    status = models.CharField(
        max_length=24,
        choices=Status.choices,
        default=Status.PENDING_FACULTY,
        db_index=True,
    )
    faculty_note = models.TextField(blank=True, default='')
    coordinator_note = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    responded_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at', '-id']
        constraints = [
            models.UniqueConstraint(
                fields=['project', 'faculty'],
                condition=Q(status__in=['PENDING_FACULTY', 'FACULTY_ACCEPTED']),
                name='unique_open_supervision_request_per_faculty',
            ),
        ]

    def __str__(self) -> str:
        return (
            f'{self.project.title} -> {self.faculty.user.full_name} '
            f'({self.get_status_display()})'
        )


class SupervisionAssignment(models.Model):
    """Official coordinator-confirmed faculty supervision appointment consuming faculty quota."""

    project = models.ForeignKey(
        Project,
        on_delete=models.PROTECT,
        related_name='assignments',
    )
    faculty = models.ForeignKey(
        'accounts.FacultyProfile',
        on_delete=models.PROTECT,
        related_name='supervision_assignments',
    )
    source_request = models.OneToOneField(
        SupervisionRequest,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='assignment',
    )
    confirmed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='confirmed_assignments',
    )
    is_active = models.BooleanField(default=True, db_index=True)
    assigned_at = models.DateTimeField(auto_now_add=True)
    ended_at = models.DateTimeField(null=True, blank=True)
    end_reason = models.CharField(max_length=255, blank=True, default='')

    class Meta:
        ordering = ['-assigned_at', '-id']
        constraints = [
            models.UniqueConstraint(
                fields=['project'],
                condition=Q(is_active=True),
                name='unique_active_supervisor_per_project',
            ),
        ]

    def __str__(self) -> str:
        state = 'Active' if self.is_active else 'Ended'
        return f'{self.project.title} -> {self.faculty.user.full_name} ({state})'


class MilestoneStageKind(models.TextChoices):
    PROPOSAL = 'PROPOSAL', 'Proposal'
    INTERIM = 'INTERIM', 'Interim'
    FINAL = 'FINAL', 'Final'


class MilestoneTemplate(models.Model):
    """Department- and term-configurable milestone template seeded into supervised projects."""

    department = models.CharField(max_length=120)
    normalized_department = models.CharField(
        max_length=120,
        db_index=True,
        editable=False,
    )
    academic_term = models.ForeignKey(
        AcademicTerm,
        on_delete=models.CASCADE,
        related_name='milestone_templates',
    )
    title = models.CharField(max_length=160)
    description = models.TextField(blank=True, default='')
    order = models.PositiveIntegerField(
        default=1,
        validators=[MinValueValidator(1)],
    )
    due_date = models.DateTimeField(null=True, blank=True)
    stage_kind = models.CharField(
        max_length=16,
        choices=MilestoneStageKind.choices,
        default=MilestoneStageKind.INTERIM,
    )
    weight_percentage = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=Decimal('0.00'),
        validators=[
            MinValueValidator(Decimal('0.00')),
            MaxValueValidator(Decimal('100.00')),
        ],
    )
    is_active = models.BooleanField(default=True, db_index=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='created_milestone_templates',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['order', 'id']

    def clean(self) -> None:
        self.department = normalize_department_display(self.department)
        if not self.department:
            raise ValidationError({'department': 'Department name is required.'})
        self.normalized_department = normalize_department_key(self.department)
        self.title = ' '.join((self.title or '').strip().split())
        if not self.title:
            raise ValidationError({'title': 'Milestone title is required.'})

    def save(self, *args, **kwargs):
        self.department = normalize_department_display(self.department)
        self.normalized_department = normalize_department_key(self.department)
        self.title = ' '.join((self.title or '').strip().split())
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f'{self.department} · {self.order}. {self.title} ({self.academic_term.name})'


class ProjectMilestone(models.Model):
    """Per-project milestone tracking submissions and review state."""

    class Status(models.TextChoices):
        NOT_STARTED = 'NOT_STARTED', 'Not Started'
        SUBMITTED = 'SUBMITTED', 'Submitted'
        REVISION_REQUIRED = 'REVISION_REQUIRED', 'Revision Required'
        APPROVED = 'APPROVED', 'Approved'

    project = models.ForeignKey(
        Project,
        on_delete=models.CASCADE,
        related_name='milestones',
    )
    template = models.ForeignKey(
        MilestoneTemplate,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='project_milestones',
    )
    title = models.CharField(max_length=160)
    description = models.TextField(blank=True, default='')
    order = models.PositiveIntegerField(
        default=1,
        validators=[MinValueValidator(1)],
    )
    stage_kind = models.CharField(
        max_length=16,
        choices=MilestoneStageKind.choices,
        default=MilestoneStageKind.INTERIM,
    )
    due_date = models.DateTimeField(null=True, blank=True)
    weight_percentage = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=Decimal('0.00'),
        validators=[
            MinValueValidator(Decimal('0.00')),
            MaxValueValidator(Decimal('100.00')),
        ],
    )
    status = models.CharField(
        max_length=24,
        choices=Status.choices,
        default=Status.NOT_STARTED,
        db_index=True,
    )
    submitted_at = models.DateTimeField(null=True, blank=True)
    approved_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['order', 'id']

    def __str__(self) -> str:
        return f'{self.project.title} — {self.order}. {self.title} ({self.get_status_display()})'


class DocumentVersion(models.Model):
    """Strictly immutable deliverable upload snapshot belonging to a ProjectMilestone."""

    project = models.ForeignKey(
        Project,
        on_delete=models.CASCADE,
        related_name='document_versions',
    )
    milestone = models.ForeignKey(
        ProjectMilestone,
        on_delete=models.CASCADE,
        related_name='versions',
    )
    version_number = models.PositiveIntegerField()
    file = models.FileField(upload_to='project_submissions/%Y/%m/')
    original_filename = models.CharField(max_length=255)
    file_size = models.PositiveBigIntegerField()
    mime_type = models.CharField(max_length=120, blank=True, default='')
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='uploaded_document_versions',
    )
    change_notes = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ['-version_number', '-id']
        constraints = [
            models.UniqueConstraint(
                fields=['milestone', 'version_number'],
                name='unique_milestone_version_number',
            ),
        ]

    def __str__(self) -> str:
        return f'{self.milestone.title} v{self.version_number} ({self.original_filename})'


class MilestoneFeedback(models.Model):
    """Chronological review and revision thread on a ProjectMilestone."""

    class Action(models.TextChoices):
        COMMENT = 'COMMENT', 'Comment'
        REQUEST_REVISION = 'REQUEST_REVISION', 'Request Revision'
        APPROVE = 'APPROVE', 'Approve'
        REPLY = 'REPLY', 'Reply'

    milestone = models.ForeignKey(
        ProjectMilestone,
        on_delete=models.CASCADE,
        related_name='feedback_entries',
    )
    parent = models.ForeignKey(
        'self',
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='replies',
    )
    document_version = models.ForeignKey(
        DocumentVersion,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='feedback_entries',
    )
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='milestone_feedback_entries',
    )
    action = models.CharField(
        max_length=24,
        choices=Action.choices,
        default=Action.COMMENT,
    )
    comment = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at', 'id']

    def __str__(self) -> str:
        return f'{self.milestone.title} [{self.get_action_display()}] by {self.author.email}'


class Rubric(models.Model):
    """Department- and term-scoped grading rubric for milestones or final defenses."""

    class RubricType(models.TextChoices):
        MILESTONE = 'MILESTONE', 'Milestone'
        FINAL_DEFENSE = 'FINAL_DEFENSE', 'Final Defense'

    department = models.CharField(max_length=120)
    normalized_department = models.CharField(
        max_length=120,
        db_index=True,
        editable=False,
    )
    academic_term = models.ForeignKey(
        AcademicTerm,
        on_delete=models.CASCADE,
        related_name='rubrics',
    )
    name = models.CharField(max_length=160)
    description = models.TextField(blank=True, default='')
    rubric_type = models.CharField(
        max_length=24,
        choices=RubricType.choices,
        default=RubricType.MILESTONE,
    )
    milestone_template = models.ForeignKey(
        MilestoneTemplate,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='rubrics',
    )
    is_active = models.BooleanField(default=True, db_index=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='created_rubrics',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['rubric_type', 'name', 'id']

    def clean(self) -> None:
        self.department = normalize_department_display(self.department)
        if not self.department:
            raise ValidationError({'department': 'Department name is required.'})
        self.normalized_department = normalize_department_key(self.department)
        self.name = ' '.join((self.name or '').strip().split())
        if not self.name:
            raise ValidationError({'name': 'Rubric name is required.'})

    def save(self, *args, **kwargs):
        self.department = normalize_department_display(self.department)
        self.normalized_department = normalize_department_key(self.department)
        self.name = ' '.join((self.name or '').strip().split())
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f'{self.name} ({self.department} · {self.get_rubric_type_display()})'


class RubricCriterion(models.Model):
    """Weighted grading criterion supporting team-wide or individual student scoring."""

    class ScoringScope(models.TextChoices):
        TEAM = 'TEAM', 'Team'
        INDIVIDUAL = 'INDIVIDUAL', 'Individual'

    rubric = models.ForeignKey(
        Rubric,
        on_delete=models.CASCADE,
        related_name='criteria',
    )
    title = models.CharField(max_length=160)
    description = models.TextField(blank=True, default='')
    weight_percentage = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        validators=[
            MinValueValidator(Decimal('0.01')),
            MaxValueValidator(Decimal('100.00')),
        ],
    )
    max_score = models.DecimalField(
        max_digits=6,
        decimal_places=2,
        default=Decimal('10.00'),
        validators=[MinValueValidator(Decimal('0.01'))],
    )
    scoring_scope = models.CharField(
        max_length=16,
        choices=ScoringScope.choices,
        default=ScoringScope.TEAM,
    )
    order = models.PositiveIntegerField(
        default=1,
        validators=[MinValueValidator(1)],
    )

    class Meta:
        ordering = ['order', 'id']

    def __str__(self) -> str:
        return f'{self.rubric.name} · {self.order}. {self.title} ({self.weight_percentage}%)'


class DefenseSession(models.Model):
    """Scheduled final defense session linking a Project to a panel and rubric."""

    class Status(models.TextChoices):
        SCHEDULED = 'SCHEDULED', 'Scheduled'
        IN_EVALUATION = 'IN_EVALUATION', 'In Evaluation'
        COMPLETED = 'COMPLETED', 'Completed'
        CANCELLED = 'CANCELLED', 'Cancelled'

    project = models.ForeignKey(
        Project,
        on_delete=models.CASCADE,
        related_name='defense_sessions',
    )
    rubric = models.ForeignKey(
        Rubric,
        on_delete=models.PROTECT,
        related_name='defense_sessions',
    )
    scheduled_at = models.DateTimeField()
    location_or_link = models.CharField(max_length=255)
    notes = models.TextField(blank=True, default='')
    defense_weight_percentage = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=Decimal('40.00'),
        validators=[
            MinValueValidator(Decimal('0.00')),
            MaxValueValidator(Decimal('100.00')),
        ],
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.SCHEDULED,
        db_index=True,
    )
    scheduled_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='scheduled_defenses',
    )
    finalized_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='finalized_defenses',
    )
    finalized_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['scheduled_at', 'id']
        constraints = [
            models.UniqueConstraint(
                fields=['project'],
                condition=~Q(status='CANCELLED'),
                name='unique_active_defense_session_per_project',
            ),
        ]

    def __str__(self) -> str:
        return f'{self.project.title} Defense ({self.get_status_display()})'


class DefensePanelMember(models.Model):
    """Assigned panelist (DEFENSE_PANEL or FACULTY) evaluating a DefenseSession."""

    class PanelRole(models.TextChoices):
        CHAIR = 'CHAIR', 'Chair'
        MEMBER = 'MEMBER', 'Member'
        EXTERNAL = 'EXTERNAL', 'External'

    defense_session = models.ForeignKey(
        DefenseSession,
        on_delete=models.CASCADE,
        related_name='panel_members',
    )
    evaluator = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='defense_panel_assignments',
    )
    panel_role = models.CharField(
        max_length=16,
        choices=PanelRole.choices,
        default=PanelRole.MEMBER,
    )
    assigned_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['panel_role', 'assigned_at', 'id']
        constraints = [
            models.UniqueConstraint(
                fields=['defense_session', 'evaluator'],
                name='unique_panel_member_per_defense',
            ),
        ]

    def __str__(self) -> str:
        return f'{self.evaluator.email} ({self.get_panel_role_display()})'


class Evaluation(models.Model):
    """Rubric evaluation submitted by an evaluator for a Milestone or DefenseSession."""

    project = models.ForeignKey(
        Project,
        on_delete=models.CASCADE,
        related_name='evaluations',
    )
    rubric = models.ForeignKey(
        Rubric,
        on_delete=models.PROTECT,
        related_name='evaluations',
    )
    milestone = models.ForeignKey(
        ProjectMilestone,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='evaluations',
    )
    defense_session = models.ForeignKey(
        DefenseSession,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='evaluations',
    )
    evaluator = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='submitted_evaluations',
    )
    overall_comments = models.TextField(blank=True, default='')
    is_finalized = models.BooleanField(default=True)
    submitted_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-submitted_at', '-id']
        constraints = [
            models.CheckConstraint(
                condition=(
                    Q(milestone__isnull=False, defense_session__isnull=True)
                    | Q(milestone__isnull=True, defense_session__isnull=False)
                ),
                name='evaluation_target_exclusive',
            ),
            models.UniqueConstraint(
                fields=['milestone', 'evaluator'],
                condition=Q(milestone__isnull=False),
                name='unique_milestone_evaluation_per_evaluator',
            ),
            models.UniqueConstraint(
                fields=['defense_session', 'evaluator'],
                condition=Q(defense_session__isnull=False),
                name='unique_defense_evaluation_per_evaluator',
            ),
        ]

    def __str__(self) -> str:
        target = self.milestone.title if self.milestone_id else 'Defense Session'
        return f'{self.project.title} — {target} by {self.evaluator.email}'


class EvaluationScore(models.Model):
    """Per-criterion score belonging to an Evaluation (team-wide or per student)."""

    evaluation = models.ForeignKey(
        Evaluation,
        on_delete=models.CASCADE,
        related_name='scores',
    )
    criterion = models.ForeignKey(
        RubricCriterion,
        on_delete=models.PROTECT,
        related_name='evaluation_scores',
    )
    student = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='received_rubric_scores',
    )
    score = models.DecimalField(
        max_digits=6,
        decimal_places=2,
        validators=[MinValueValidator(Decimal('0.00'))],
    )
    comment = models.TextField(blank=True, default='')

    class Meta:
        ordering = ['criterion__order', 'id']
        constraints = [
            models.UniqueConstraint(
                fields=['evaluation', 'criterion'],
                condition=Q(student__isnull=True),
                name='unique_team_criterion_score_per_evaluation',
            ),
            models.UniqueConstraint(
                fields=['evaluation', 'criterion', 'student'],
                condition=Q(student__isnull=False),
                name='unique_individual_criterion_score_per_evaluation',
            ),
        ]

    def __str__(self) -> str:
        who = self.student.email if self.student_id else 'TEAM'
        return f'{self.criterion.title} [{who}]: {self.score}/{self.criterion.max_score}'
