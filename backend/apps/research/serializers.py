from rest_framework import serializers

from apps.accounts.models import FacultyProfile
from apps.accounts.serializers import _clean_research_interests

from .models import OpportunityStatus, ResearchOpportunity


class OpportunityFacultySummarySerializer(serializers.ModelSerializer):
    """Minimal faculty metadata displayed alongside a research opportunity."""

    full_name = serializers.CharField(source='user.full_name', read_only=True)
    email = serializers.EmailField(source='user.email', read_only=True)

    class Meta:
        model = FacultyProfile
        fields = [
            'id',
            'full_name',
            'designation',
            'department',
            'email',
        ]
        read_only_fields = fields


class ResearchOpportunitySerializer(serializers.ModelSerializer):
    faculty = OpportunityFacultySummarySerializer(read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)

    class Meta:
        model = ResearchOpportunity
        fields = [
            'id',
            'faculty',
            'title',
            'description',
            'research_area',
            'required_skills',
            'max_teams',
            'status',
            'status_display',
            'created_at',
            'updated_at',
        ]
        read_only_fields = fields


class ResearchOpportunityWriteSerializer(serializers.ModelSerializer):
    required_skills = serializers.ListField(
        child=serializers.CharField(),
        allow_empty=False,
    )
    max_teams = serializers.IntegerField(min_value=1)

    class Meta:
        model = ResearchOpportunity
        fields = [
            'title',
            'description',
            'research_area',
            'required_skills',
            'max_teams',
            'status',
        ]
        extra_kwargs = {
            'status': {'required': False},
        }

    def validate_title(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Title is required.')
        return cleaned

    def validate_description(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Description is required.')
        return cleaned

    def validate_research_area(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Research area is required.')
        return cleaned

    def validate_required_skills(self, value):
        cleaned = _clean_research_interests(value)
        if not cleaned:
            raise serializers.ValidationError(
                'At least one required skill must be provided.'
            )
        return cleaned

    def validate(self, attrs):
        if isinstance(self.initial_data, dict) and 'faculty' in self.initial_data:
            raise serializers.ValidationError(
                {'faculty': 'Publishing faculty cannot be reassigned.'}
            )
        return attrs


class OpportunityStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=OpportunityStatus.choices)
