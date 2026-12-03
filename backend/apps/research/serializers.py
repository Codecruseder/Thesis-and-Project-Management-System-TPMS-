from rest_framework import serializers

from apps.accounts.models import FacultyProfile, StudentProfile, UserRole
from apps.accounts.serializers import _clean_research_interests, get_profile_picture_url

from .models import (
    ApplicationStatus,
    ApplicationType,
    MIN_THESIS_SEMESTER,
    OpportunityApplication,
    OpportunityStatus,
    PosterRole,
    ResearchOpportunity,
    extract_semester_number,
)


class OpportunityFacultySummarySerializer(serializers.ModelSerializer):
    """Minimal faculty metadata displayed alongside a faculty-posted research opportunity."""

    full_name = serializers.CharField(source='user.full_name', read_only=True)
    email = serializers.EmailField(source='user.email', read_only=True)
    profile_picture = serializers.SerializerMethodField()
    confirmed_load = serializers.SerializerMethodField()
    reserved_load = serializers.SerializerMethodField()
    used_slots = serializers.SerializerMethodField()
    active_load = serializers.SerializerMethodField()
    available_slots = serializers.SerializerMethodField()

    class Meta:
        model = FacultyProfile
        fields = [
            'id',
            'full_name',
            'designation',
            'department',
            'email',
            'whatsapp_number',
            'social_links',
            'profile_picture',
            'max_supervision_quota',
            'confirmed_load',
            'reserved_load',
            'used_slots',
            'active_load',
            'available_slots',
        ]
        read_only_fields = fields

    def _resolve_quota(self, obj: FacultyProfile) -> dict[str, int]:
        cached = getattr(obj, '_cached_quota_summary', None)
        if cached is not None:
            return cached
        from apps.projects.models import AcademicTerm
        from apps.projects.services import get_faculty_quota_summary

        summary = get_faculty_quota_summary(obj, AcademicTerm.get_active_term())
        obj._cached_quota_summary = summary
        return summary

    def get_profile_picture(self, obj: FacultyProfile) -> str | None:
        return get_profile_picture_url(obj)

    def get_confirmed_load(self, obj: FacultyProfile) -> int:
        return self._resolve_quota(obj)['confirmed_load']

    def get_reserved_load(self, obj: FacultyProfile) -> int:
        return self._resolve_quota(obj)['reserved_load']

    def get_used_slots(self, obj: FacultyProfile) -> int:
        return self._resolve_quota(obj)['used_slots']

    def get_active_load(self, obj: FacultyProfile) -> int:
        return self._resolve_quota(obj)['used_slots']

    def get_available_slots(self, obj: FacultyProfile) -> int:
        return self._resolve_quota(obj)['available_slots']


class OpportunityStudentSummarySerializer(serializers.ModelSerializer):
    """Minimal student metadata displayed alongside a student-posted research opportunity."""

    user_id = serializers.IntegerField(source='user.id', read_only=True)
    full_name = serializers.CharField(source='user.full_name', read_only=True)
    email = serializers.EmailField(source='user.email', read_only=True)
    profile_picture = serializers.SerializerMethodField()

    class Meta:
        model = StudentProfile
        fields = [
            'id',
            'user_id',
            'full_name',
            'student_id',
            'department',
            'batch_or_semester',
            'email',
            'whatsapp_number',
            'social_links',
            'profile_picture',
        ]
        read_only_fields = fields

    def get_profile_picture(self, obj: StudentProfile) -> str | None:
        return get_profile_picture_url(obj)


class ResearchOpportunitySerializer(serializers.ModelSerializer):
    faculty = OpportunityFacultySummarySerializer(read_only=True, allow_null=True)
    student = OpportunityStudentSummarySerializer(read_only=True, allow_null=True)
    poster_role_display = serializers.CharField(
        source='get_poster_role_display',
        read_only=True,
    )
    poster = serializers.SerializerMethodField()
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    my_application = serializers.SerializerMethodField()

    class Meta:
        model = ResearchOpportunity
        fields = [
            'id',
            'poster_role',
            'poster_role_display',
            'poster',
            'faculty',
            'student',
            'title',
            'description',
            'research_area',
            'required_skills',
            'max_teams',
            'status',
            'status_display',
            'my_application',
            'created_at',
            'updated_at',
        ]
        read_only_fields = fields

    def get_poster(self, obj: ResearchOpportunity) -> dict | None:
        if obj.poster_role == PosterRole.STUDENT and obj.student_id:
            profile = obj.student
            subtitle = (
                f'Batch {profile.batch_or_semester}'
                if profile.batch_or_semester
                else f'ID: {profile.student_id}'
            )
            return {
                'profile_id': profile.id,
                'user_id': profile.user_id,
                'role': PosterRole.STUDENT,
                'full_name': profile.user.full_name,
                'subtitle': subtitle,
                'department': profile.department,
                'email': profile.user.email,
                'whatsapp_number': profile.whatsapp_number,
                'social_links': profile.social_links,
                'profile_picture': get_profile_picture_url(profile),
            }
        if obj.faculty_id:
            profile = obj.faculty
            return {
                'profile_id': profile.id,
                'user_id': profile.user_id,
                'role': PosterRole.FACULTY,
                'full_name': profile.user.full_name,
                'subtitle': profile.designation or 'Faculty Member',
                'department': profile.department,
                'email': profile.user.email,
                'whatsapp_number': profile.whatsapp_number,
                'social_links': profile.social_links,
                'profile_picture': get_profile_picture_url(profile),
            }
        return None

    def get_my_application(self, obj: ResearchOpportunity) -> dict | None:
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if not user or not user.is_authenticated or user.role != UserRole.STUDENT:
            return None
        profile = getattr(user, 'student_profile', None)
        if profile is None:
            return None
        app = (
            obj.applications.filter(applicant_student=profile)
            .exclude(status=ApplicationStatus.WITHDRAWN)
            .order_by('-created_at', '-id')
            .first()
        )
        if app is None:
            return None
        return {
            'id': app.id,
            'application_type': app.application_type,
            'application_type_display': app.get_application_type_display(),
            'status': app.status,
            'status_display': app.get_status_display(),
            'created_at': app.created_at,
        }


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
        if isinstance(self.initial_data, dict):
            forbidden = {}
            if 'faculty' in self.initial_data:
                forbidden['faculty'] = 'Publishing owner cannot be reassigned.'
            if 'student' in self.initial_data:
                forbidden['student'] = 'Publishing owner cannot be reassigned.'
            if 'poster_role' in self.initial_data:
                forbidden['poster_role'] = 'Poster role is derived automatically.'
            if forbidden:
                raise serializers.ValidationError(forbidden)
        return attrs


class OpportunityStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=OpportunityStatus.choices)


class OpportunityApplicationSerializer(serializers.ModelSerializer):
    """Full representation of a student's application to a research or thesis topic."""

    opportunity_id = serializers.IntegerField(source='opportunity.id', read_only=True)
    opportunity_title = serializers.CharField(source='opportunity.title', read_only=True)
    opportunity_research_area = serializers.CharField(
        source='opportunity.research_area',
        read_only=True,
    )
    opportunity_poster_role = serializers.CharField(
        source='opportunity.poster_role',
        read_only=True,
    )
    applicant = OpportunityStudentSummarySerializer(
        source='applicant_student',
        read_only=True,
    )
    team_name = serializers.SerializerMethodField()
    application_type_display = serializers.CharField(
        source='get_application_type_display',
        read_only=True,
    )
    status_display = serializers.CharField(
        source='get_status_display',
        read_only=True,
    )
    reviewed_by_name = serializers.SerializerMethodField()

    class Meta:
        model = OpportunityApplication
        fields = [
            'id',
            'opportunity_id',
            'opportunity_title',
            'opportunity_research_area',
            'opportunity_poster_role',
            'applicant',
            'team_name',
            'application_type',
            'application_type_display',
            'semester_number',
            'cover_message',
            'status',
            'status_display',
            'reviewer_note',
            'reviewed_by_name',
            'reviewed_at',
            'created_at',
            'updated_at',
        ]
        read_only_fields = fields

    def get_team_name(self, obj: OpportunityApplication) -> str | None:
        return obj.team.name if obj.team_id else None

    def get_reviewed_by_name(self, obj: OpportunityApplication) -> str | None:
        if obj.reviewed_by is None:
            return None
        return obj.reviewed_by.full_name or obj.reviewed_by.email


class OpportunityApplicationCreateSerializer(serializers.Serializer):
    """Validates research opportunity application inputs and enforces 9th-semester thesis eligibility."""

    application_type = serializers.ChoiceField(
        choices=ApplicationType.choices,
        default=ApplicationType.THESIS,
    )
    cover_message = serializers.CharField(max_length=2000)

    def validate_cover_message(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Please include a brief application note.')
        return cleaned

    def validate(self, attrs):
        student: StudentProfile | None = self.context.get('student')
        if student is None:
            raise serializers.ValidationError({'detail': 'Student profile is required.'})

        semester_number = extract_semester_number(student.batch_or_semester)
        attrs['semester_number'] = semester_number

        if attrs['application_type'] == ApplicationType.THESIS:
            if semester_number is None or semester_number < MIN_THESIS_SEMESTER:
                current_label = student.batch_or_semester or 'unset'
                raise serializers.ValidationError(
                    {
                        'application_type': (
                            f'Only students in semester {MIN_THESIS_SEMESTER}th or above can apply '
                            f'for a Thesis (your current batch/semester: "{current_label}"). '
                            'You may still apply under Project / Capstone or update your semester in Edit Profile.'
                        )
                    }
                )
        return attrs


class OpportunityApplicationRespondSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=['ACCEPT', 'REJECT'])
    reviewer_note = serializers.CharField(
        max_length=1000,
        required=False,
        allow_blank=True,
        default='',
    )
    self_confirm = serializers.BooleanField(required=False, default=False)
