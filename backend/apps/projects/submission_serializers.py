from decimal import Decimal

from rest_framework import serializers

from apps.teams.models import normalize_department_display

from .models import (
    AcademicTerm,
    DocumentVersion,
    MilestoneFeedback,
    MilestoneStageKind,
    MilestoneTemplate,
    ProjectMilestone,
)


class MilestoneTemplateSerializer(serializers.ModelSerializer):
    academic_term_name = serializers.CharField(
        source='academic_term.name',
        read_only=True,
    )
    stage_kind_display = serializers.CharField(
        source='get_stage_kind_display',
        read_only=True,
    )
    created_by_name = serializers.SerializerMethodField()

    class Meta:
        model = MilestoneTemplate
        fields = [
            'id',
            'department',
            'academic_term_id',
            'academic_term_name',
            'title',
            'description',
            'order',
            'due_date',
            'stage_kind',
            'stage_kind_display',
            'weight_percentage',
            'is_active',
            'created_by_name',
            'created_at',
            'updated_at',
        ]
        read_only_fields = fields

    def get_created_by_name(self, obj: MilestoneTemplate) -> str | None:
        if obj.created_by_id:
            return obj.created_by.full_name or obj.created_by.email
        return None


class MilestoneTemplateWriteSerializer(serializers.Serializer):
    department = serializers.CharField(max_length=120, required=False, allow_blank=True)
    academic_term_id = serializers.IntegerField(required=False, allow_null=True)
    title = serializers.CharField(max_length=160)
    description = serializers.CharField(required=False, allow_blank=True, default='')
    order = serializers.IntegerField(min_value=1, required=False, default=1)
    due_date = serializers.DateTimeField(required=False, allow_null=True)
    stage_kind = serializers.ChoiceField(
        choices=MilestoneStageKind.choices,
        required=False,
        default=MilestoneStageKind.INTERIM,
    )
    weight_percentage = serializers.DecimalField(
        max_digits=5,
        decimal_places=2,
        min_value=Decimal('0.00'),
        max_value=Decimal('100.00'),
        required=False,
        default=Decimal('0.00'),
    )
    is_active = serializers.BooleanField(required=False, default=True)

    def validate_title(self, value: str) -> str:
        cleaned = ' '.join((value or '').strip().split())
        if not cleaned:
            raise serializers.ValidationError('Milestone title is required.')
        return cleaned

    def validate_department(self, value: str) -> str:
        return normalize_department_display(value)

    def validate_academic_term_id(self, value: int | None) -> int | None:
        if value is None:
            return None
        if not AcademicTerm.objects.filter(pk=value).exists():
            raise serializers.ValidationError('Academic term not found.')
        return value


class MilestoneTemplatePatchSerializer(MilestoneTemplateWriteSerializer):
    title = serializers.CharField(max_length=160, required=False)
    description = serializers.CharField(required=False, allow_blank=True)
    order = serializers.IntegerField(min_value=1, required=False)
    stage_kind = serializers.ChoiceField(
        choices=MilestoneStageKind.choices,
        required=False,
    )
    weight_percentage = serializers.DecimalField(
        max_digits=5,
        decimal_places=2,
        min_value=Decimal('0.00'),
        max_value=Decimal('100.00'),
        required=False,
    )
    is_active = serializers.BooleanField(required=False)


class DocumentVersionSerializer(serializers.ModelSerializer):
    version_label = serializers.SerializerMethodField()
    uploaded_by_id = serializers.IntegerField(source='uploaded_by.id', read_only=True)
    uploaded_by_name = serializers.SerializerMethodField()
    uploaded_by_role = serializers.CharField(source='uploaded_by.role', read_only=True)
    download_url = serializers.SerializerMethodField()

    class Meta:
        model = DocumentVersion
        fields = [
            'id',
            'project_id',
            'milestone_id',
            'version_number',
            'version_label',
            'original_filename',
            'file_size',
            'mime_type',
            'uploaded_by_id',
            'uploaded_by_name',
            'uploaded_by_role',
            'change_notes',
            'download_url',
            'created_at',
        ]
        read_only_fields = fields

    def get_version_label(self, obj: DocumentVersion) -> str:
        return f'v{obj.version_number}'

    def get_uploaded_by_name(self, obj: DocumentVersion) -> str:
        return obj.uploaded_by.full_name or obj.uploaded_by.email

    def get_download_url(self, obj: DocumentVersion) -> str:
        return f'/api/document-versions/{obj.pk}/download/'


class MilestoneFeedbackSerializer(serializers.ModelSerializer):
    parent_id = serializers.IntegerField(read_only=True, allow_null=True)
    document_version_id = serializers.IntegerField(
        source='document_version.id',
        read_only=True,
        allow_null=True,
    )
    document_version_number = serializers.SerializerMethodField()
    author_id = serializers.IntegerField(source='author.id', read_only=True)
    author_name = serializers.SerializerMethodField()
    author_role = serializers.CharField(source='author.role', read_only=True)
    action_display = serializers.CharField(source='get_action_display', read_only=True)
    replies = serializers.SerializerMethodField()

    class Meta:
        model = MilestoneFeedback
        fields = [
            'id',
            'milestone_id',
            'parent_id',
            'document_version_id',
            'document_version_number',
            'author_id',
            'author_name',
            'author_role',
            'action',
            'action_display',
            'comment',
            'created_at',
            'replies',
        ]
        read_only_fields = fields

    def get_document_version_number(self, obj: MilestoneFeedback) -> int | None:
        if obj.document_version_id and obj.document_version is not None:
            return obj.document_version.version_number
        return None

    def get_author_name(self, obj: MilestoneFeedback) -> str:
        return obj.author.full_name or obj.author.email

    def get_replies(self, obj: MilestoneFeedback) -> list[dict]:
        by_parent = self.context.get('children_by_parent')
        if by_parent is not None:
            children = by_parent.get(obj.pk, [])
        else:
            children = list(
                obj.replies.select_related('author', 'document_version').order_by(
                    'created_at', 'id'
                )
            )
        return MilestoneFeedbackSerializer(
            children,
            many=True,
            context={'children_by_parent': by_parent},
        ).data


class ProjectMilestoneSerializer(serializers.ModelSerializer):
    stage_kind_display = serializers.CharField(
        source='get_stage_kind_display',
        read_only=True,
    )
    status_display = serializers.CharField(
        source='get_status_display',
        read_only=True,
    )
    weight_percentage = serializers.SerializerMethodField()
    evaluations_count = serializers.SerializerMethodField()
    versions = serializers.SerializerMethodField()
    feedback_entries = serializers.SerializerMethodField()

    class Meta:
        model = ProjectMilestone
        fields = [
            'id',
            'project_id',
            'template_id',
            'title',
            'description',
            'order',
            'stage_kind',
            'stage_kind_display',
            'due_date',
            'weight_percentage',
            'status',
            'status_display',
            'submitted_at',
            'approved_at',
            'created_at',
            'updated_at',
            'evaluations_count',
            'versions',
            'feedback_entries',
        ]
        read_only_fields = fields

    def get_weight_percentage(self, obj: ProjectMilestone) -> str:
        weight = obj.weight_percentage
        if (weight is None or weight == 0) and obj.template_id and obj.template is not None:
            weight = obj.template.weight_percentage
        return f'{(weight or 0):.2f}'

    def get_evaluations_count(self, obj: ProjectMilestone) -> int:
        return obj.evaluations.count()

    def get_versions(self, obj: ProjectMilestone) -> list[dict]:
        qs = obj.versions.select_related('uploaded_by').order_by('-version_number', '-id')
        return DocumentVersionSerializer(qs, many=True).data

    def get_feedback_entries(self, obj: ProjectMilestone) -> list[dict]:
        entries = list(
            obj.feedback_entries.select_related('author', 'document_version').order_by(
                'created_at', 'id'
            )
        )
        children_by_parent: dict[int | None, list[MilestoneFeedback]] = {}
        for item in entries:
            children_by_parent.setdefault(item.parent_id, []).append(item)
        roots = children_by_parent.get(None, [])
        return MilestoneFeedbackSerializer(
            roots,
            many=True,
            context={'children_by_parent': children_by_parent},
        ).data


class MilestoneReviewInputSerializer(serializers.Serializer):
    action = serializers.ChoiceField(
        choices=[
            MilestoneFeedback.Action.COMMENT,
            MilestoneFeedback.Action.REQUEST_REVISION,
            MilestoneFeedback.Action.APPROVE,
        ]
    )
    comment = serializers.CharField(required=False, allow_blank=True, default='')
    document_version_id = serializers.IntegerField(required=False, allow_null=True)
