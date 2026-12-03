from decimal import Decimal

from rest_framework import serializers

from apps.accounts.models import UserRole
from apps.teams.models import normalize_department_display

from .evaluation_services import compute_evaluation_student_scores
from .models import (
    AcademicTerm,
    DefensePanelMember,
    DefenseSession,
    Evaluation,
    EvaluationScore,
    MilestoneTemplate,
    Rubric,
    RubricCriterion,
)
from .serializers import ProjectSerializer


class MilestoneFeedbackReplyInputSerializer(serializers.Serializer):
    parent_id = serializers.IntegerField(required=False, allow_null=True)
    comment = serializers.CharField(required=True, allow_blank=False)

    def validate_comment(self, value: str) -> str:
        cleaned = (value or '').strip()
        if not cleaned:
            raise serializers.ValidationError('Reply message cannot be empty.')
        return cleaned


class RubricCriterionSerializer(serializers.ModelSerializer):
    scoring_scope_display = serializers.CharField(
        source='get_scoring_scope_display',
        read_only=True,
    )

    class Meta:
        model = RubricCriterion
        fields = [
            'id',
            'title',
            'description',
            'weight_percentage',
            'max_score',
            'scoring_scope',
            'scoring_scope_display',
            'order',
        ]
        read_only_fields = fields


class RubricSerializer(serializers.ModelSerializer):
    academic_term_name = serializers.CharField(
        source='academic_term.name',
        read_only=True,
    )
    rubric_type_display = serializers.CharField(
        source='get_rubric_type_display',
        read_only=True,
    )
    milestone_template_id = serializers.IntegerField(
        read_only=True,
        allow_null=True,
    )
    milestone_template_title = serializers.SerializerMethodField()
    created_by_name = serializers.SerializerMethodField()
    criteria = RubricCriterionSerializer(many=True, read_only=True)

    class Meta:
        model = Rubric
        fields = [
            'id',
            'department',
            'academic_term_id',
            'academic_term_name',
            'name',
            'description',
            'rubric_type',
            'rubric_type_display',
            'milestone_template_id',
            'milestone_template_title',
            'is_active',
            'created_by_name',
            'created_at',
            'updated_at',
            'criteria',
        ]
        read_only_fields = fields

    def get_milestone_template_title(self, obj: Rubric) -> str | None:
        if obj.milestone_template_id and obj.milestone_template is not None:
            return obj.milestone_template.title
        return None

    def get_created_by_name(self, obj: Rubric) -> str | None:
        if obj.created_by_id and obj.created_by is not None:
            return obj.created_by.full_name or obj.created_by.email
        return None


class RubricCriterionInputSerializer(serializers.Serializer):
    id = serializers.IntegerField(required=False, allow_null=True)
    title = serializers.CharField(max_length=160)
    description = serializers.CharField(required=False, allow_blank=True, default='')
    weight_percentage = serializers.DecimalField(
        max_digits=5,
        decimal_places=2,
        min_value=Decimal('0.01'),
        max_value=Decimal('100.00'),
    )
    max_score = serializers.DecimalField(
        max_digits=6,
        decimal_places=2,
        min_value=Decimal('0.01'),
        required=False,
        default=Decimal('10.00'),
    )
    scoring_scope = serializers.ChoiceField(
        choices=RubricCriterion.ScoringScope.choices,
        required=False,
        default=RubricCriterion.ScoringScope.TEAM,
    )
    order = serializers.IntegerField(min_value=1, required=False)


class RubricWriteSerializer(serializers.Serializer):
    department = serializers.CharField(max_length=120, required=False, allow_blank=True)
    academic_term_id = serializers.IntegerField(required=False, allow_null=True)
    name = serializers.CharField(max_length=160, required=False)
    description = serializers.CharField(required=False, allow_blank=True, default='')
    rubric_type = serializers.ChoiceField(
        choices=Rubric.RubricType.choices,
        required=False,
        default=Rubric.RubricType.MILESTONE,
    )
    milestone_template_id = serializers.IntegerField(required=False, allow_null=True)
    is_active = serializers.BooleanField(required=False, default=True)
    criteria = RubricCriterionInputSerializer(many=True, required=False)

    def validate_department(self, value: str) -> str:
        return normalize_department_display(value)

    def validate_academic_term_id(self, value: int | None) -> int | None:
        if value is not None and not AcademicTerm.objects.filter(pk=value).exists():
            raise serializers.ValidationError('Academic term not found.')
        return value

    def validate_milestone_template_id(self, value: int | None) -> int | None:
        if value is not None and not MilestoneTemplate.objects.filter(pk=value).exists():
            raise serializers.ValidationError('Milestone template not found.')
        return value


class EvaluationScoreInputSerializer(serializers.Serializer):
    criterion_id = serializers.IntegerField()
    student_id = serializers.IntegerField(required=False, allow_null=True)
    score = serializers.DecimalField(
        max_digits=6,
        decimal_places=2,
        min_value=Decimal('0.00'),
    )
    comment = serializers.CharField(required=False, allow_blank=True, default='')


class MilestoneEvaluationInputSerializer(serializers.Serializer):
    rubric_id = serializers.IntegerField()
    overall_comments = serializers.CharField(required=False, allow_blank=True, default='')
    scores = EvaluationScoreInputSerializer(many=True)


class DefenseEvaluationInputSerializer(serializers.Serializer):
    overall_comments = serializers.CharField(required=False, allow_blank=True, default='')
    scores = EvaluationScoreInputSerializer(many=True)


class EvaluationScoreSerializer(serializers.ModelSerializer):
    criterion_title = serializers.CharField(source='criterion.title', read_only=True)
    scoring_scope = serializers.CharField(source='criterion.scoring_scope', read_only=True)
    max_score = serializers.DecimalField(
        source='criterion.max_score',
        max_digits=6,
        decimal_places=2,
        read_only=True,
    )
    weight_percentage = serializers.DecimalField(
        source='criterion.weight_percentage',
        max_digits=5,
        decimal_places=2,
        read_only=True,
    )
    student_id = serializers.IntegerField(read_only=True, allow_null=True)
    student_name = serializers.SerializerMethodField()

    class Meta:
        model = EvaluationScore
        fields = [
            'id',
            'criterion_id',
            'criterion_title',
            'scoring_scope',
            'max_score',
            'weight_percentage',
            'student_id',
            'student_name',
            'score',
            'comment',
        ]
        read_only_fields = fields

    def get_student_name(self, obj: EvaluationScore) -> str | None:
        if obj.student_id and obj.student is not None:
            return obj.student.full_name or obj.student.email
        return None


class EvaluationSerializer(serializers.ModelSerializer):
    evaluator_id = serializers.IntegerField(source='evaluator.id', read_only=True)
    evaluator_name = serializers.SerializerMethodField()
    evaluator_role = serializers.CharField(source='evaluator.role', read_only=True)
    rubric_id = serializers.IntegerField(read_only=True)
    rubric_name = serializers.CharField(source='rubric.name', read_only=True)
    scores = EvaluationScoreSerializer(many=True, read_only=True)
    student_percentages = serializers.SerializerMethodField()

    class Meta:
        model = Evaluation
        fields = [
            'id',
            'project_id',
            'rubric_id',
            'rubric_name',
            'milestone_id',
            'defense_session_id',
            'evaluator_id',
            'evaluator_name',
            'evaluator_role',
            'overall_comments',
            'is_finalized',
            'submitted_at',
            'updated_at',
            'scores',
            'student_percentages',
        ]
        read_only_fields = fields

    def get_evaluator_name(self, obj: Evaluation) -> str:
        return obj.evaluator.full_name or obj.evaluator.email

    def get_student_percentages(self, obj: Evaluation) -> dict[str, str]:
        pct_map = compute_evaluation_student_scores(obj)
        return {str(uid): f'{pct:.2f}' for uid, pct in pct_map.items()}


class DefensePanelMemberInputSerializer(serializers.Serializer):
    evaluator_id = serializers.IntegerField()
    panel_role = serializers.ChoiceField(
        choices=DefensePanelMember.PanelRole.choices,
        required=False,
        default=DefensePanelMember.PanelRole.MEMBER,
    )


class DefenseSessionCreateSerializer(serializers.Serializer):
    project_id = serializers.IntegerField()
    rubric_id = serializers.IntegerField(required=False, allow_null=True)
    scheduled_at = serializers.DateTimeField()
    location_or_link = serializers.CharField(max_length=255)
    notes = serializers.CharField(required=False, allow_blank=True, default='')
    defense_weight_percentage = serializers.DecimalField(
        max_digits=5,
        decimal_places=2,
        min_value=Decimal('0.00'),
        max_value=Decimal('100.00'),
        required=False,
        default=Decimal('40.00'),
    )
    panel_members = DefensePanelMemberInputSerializer(many=True)


class DefenseSessionPatchSerializer(serializers.Serializer):
    rubric_id = serializers.IntegerField(required=False)
    scheduled_at = serializers.DateTimeField(required=False)
    location_or_link = serializers.CharField(max_length=255, required=False)
    notes = serializers.CharField(required=False, allow_blank=True)
    defense_weight_percentage = serializers.DecimalField(
        max_digits=5,
        decimal_places=2,
        min_value=Decimal('0.00'),
        max_value=Decimal('100.00'),
        required=False,
    )
    panel_members = DefensePanelMemberInputSerializer(many=True, required=False)


class DefensePanelMemberSerializer(serializers.ModelSerializer):
    evaluator_id = serializers.IntegerField(source='evaluator.id', read_only=True)
    full_name = serializers.SerializerMethodField()
    email = serializers.EmailField(source='evaluator.email', read_only=True)
    evaluator_role = serializers.CharField(source='evaluator.role', read_only=True)
    evaluator_role_display = serializers.CharField(
        source='evaluator.get_role_display',
        read_only=True,
    )
    panel_role_display = serializers.CharField(
        source='get_panel_role_display',
        read_only=True,
    )
    has_submitted = serializers.SerializerMethodField()

    class Meta:
        model = DefensePanelMember
        fields = [
            'id',
            'evaluator_id',
            'full_name',
            'email',
            'evaluator_role',
            'evaluator_role_display',
            'panel_role',
            'panel_role_display',
            'assigned_at',
            'has_submitted',
        ]
        read_only_fields = fields

    def get_full_name(self, obj: DefensePanelMember) -> str:
        return obj.evaluator.full_name or obj.evaluator.email

    def get_has_submitted(self, obj: DefensePanelMember) -> bool:
        submitted_ids = self.context.get('submitted_evaluator_ids')
        if submitted_ids is not None:
            return obj.evaluator_id in submitted_ids
        return obj.defense_session.evaluations.filter(evaluator_id=obj.evaluator_id).exists()


class DefenseSessionSerializer(serializers.ModelSerializer):
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    project = ProjectSerializer(read_only=True)
    rubric = RubricSerializer(read_only=True)
    scheduled_by_name = serializers.SerializerMethodField()
    finalized_by_name = serializers.SerializerMethodField()
    panel_members = serializers.SerializerMethodField()
    evaluations_submitted_count = serializers.SerializerMethodField()
    panel_members_count = serializers.SerializerMethodField()
    my_panel_role = serializers.SerializerMethodField()
    my_evaluation = serializers.SerializerMethodField()
    is_supervisor = serializers.SerializerMethodField()
    is_panel_member = serializers.SerializerMethodField()

    class Meta:
        model = DefenseSession
        fields = [
            'id',
            'status',
            'status_display',
            'scheduled_at',
            'location_or_link',
            'notes',
            'defense_weight_percentage',
            'scheduled_by_name',
            'finalized_by_name',
            'finalized_at',
            'created_at',
            'updated_at',
            'project',
            'rubric',
            'panel_members',
            'evaluations_submitted_count',
            'panel_members_count',
            'my_panel_role',
            'my_evaluation',
            'is_supervisor',
            'is_panel_member',
        ]
        read_only_fields = fields

    def get_scheduled_by_name(self, obj: DefenseSession) -> str:
        return obj.scheduled_by.full_name or obj.scheduled_by.email

    def get_finalized_by_name(self, obj: DefenseSession) -> str | None:
        if obj.finalized_by_id and obj.finalized_by is not None:
            return obj.finalized_by.full_name or obj.finalized_by.email
        return None

    def get_panel_members(self, obj: DefenseSession) -> list[dict]:
        submitted_ids = set(obj.evaluations.values_list('evaluator_id', flat=True))
        qs = obj.panel_members.select_related('evaluator').order_by('panel_role', 'assigned_at', 'id')
        return DefensePanelMemberSerializer(
            qs,
            many=True,
            context={'submitted_evaluator_ids': submitted_ids},
        ).data

    def get_evaluations_submitted_count(self, obj: DefenseSession) -> int:
        return obj.evaluations.count()

    def get_panel_members_count(self, obj: DefenseSession) -> int:
        return obj.panel_members.count()

    def get_my_panel_role(self, obj: DefenseSession) -> str | None:
        request = self.context.get('request')
        if request is None or not request.user.is_authenticated:
            return None
        match = obj.panel_members.filter(evaluator=request.user).first()
        return match.panel_role if match is not None else None

    def get_my_evaluation(self, obj: DefenseSession) -> dict | None:
        request = self.context.get('request')
        if request is None or not request.user.is_authenticated:
            return None
        ev = (
            obj.evaluations.select_related('evaluator', 'rubric', 'project__team')
            .prefetch_related('scores__criterion', 'scores__student', 'rubric__criteria')
            .filter(evaluator=request.user)
            .first()
        )
        if ev is None:
            return None
        return EvaluationSerializer(ev).data

    def get_is_supervisor(self, obj: DefenseSession) -> bool:
        request = self.context.get('request')
        if request is None or not request.user.is_authenticated:
            return False
        if request.user.role != UserRole.FACULTY:
            return False
        return any(
            a.is_active and a.faculty.user_id == request.user.pk
            for a in obj.project.assignments.all()
        )

    def get_is_panel_member(self, obj: DefenseSession) -> bool:
        request = self.context.get('request')
        if request is None or not request.user.is_authenticated:
            return False
        return any(pm.evaluator_id == request.user.pk for pm in obj.panel_members.all())
