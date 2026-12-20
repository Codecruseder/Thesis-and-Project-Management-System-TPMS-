from rest_framework import serializers

from apps.accounts.models import FacultyProfile
from apps.accounts.serializers import get_profile_picture_url
from apps.teams.models import TeamMembership
from apps.teams.serializers import TeamStudentSummarySerializer

from .models import (
    AcademicTerm,
    Project,
    SupervisionAssignment,
    SupervisionRequest,
)
from .services import get_faculty_quota_summary


class AcademicTermSerializer(serializers.ModelSerializer):
    class Meta:
        model = AcademicTerm
        fields = ['id', 'name', 'is_active', 'start_date', 'end_date']
        read_only_fields = fields


class ProjectOpportunityBriefSerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    title = serializers.CharField(read_only=True)
    research_area = serializers.CharField(read_only=True)
    poster_role = serializers.CharField(read_only=True)


class SupervisionFacultySummarySerializer(serializers.ModelSerializer):
    user_id = serializers.IntegerField(source='user.id', read_only=True)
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
            'user_id',
            'full_name',
            'email',
            'department',
            'designation',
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
        term = (
            self.context['academic_term']
            if 'academic_term' in self.context
            else AcademicTerm.get_active_term()
        )
        summary = get_faculty_quota_summary(obj, term)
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


class SupervisionRequestSerializer(serializers.ModelSerializer):
    project_id = serializers.IntegerField(source='project.id', read_only=True)
    project_title = serializers.CharField(source='project.title', read_only=True)
    project_type = serializers.CharField(source='project.project_type', read_only=True)
    project_type_display = serializers.CharField(
        source='project.get_project_type_display',
        read_only=True,
    )
    project_status = serializers.CharField(source='project.status', read_only=True)
    project_status_display = serializers.CharField(
        source='project.get_status_display',
        read_only=True,
    )
    project_summary = serializers.CharField(
        source='project.problem_summary',
        read_only=True,
    )
    project_keywords = serializers.JSONField(source='project.keywords', read_only=True)
    department = serializers.CharField(source='project.department', read_only=True)
    academic_term_name = serializers.CharField(
        source='project.academic_term.name',
        read_only=True,
    )
    team = serializers.SerializerMethodField()
    faculty = serializers.SerializerMethodField()
    opportunity = serializers.SerializerMethodField()
    requested_by_name = serializers.CharField(
        source='requested_by.full_name',
        read_only=True,
    )
    status_display = serializers.CharField(source='get_status_display', read_only=True)

    class Meta:
        model = SupervisionRequest
        fields = [
            'id',
            'project_id',
            'project_title',
            'project_type',
            'project_type_display',
            'project_status',
            'project_status_display',
            'project_summary',
            'project_keywords',
            'department',
            'academic_term_name',
            'team',
            'faculty',
            'opportunity',
            'requested_by_name',
            'pitch_message',
            'status',
            'status_display',
            'faculty_note',
            'coordinator_note',
            'created_at',
            'responded_at',
        ]
        read_only_fields = fields

    def get_team(self, obj: SupervisionRequest) -> dict:
        team = obj.project.team
        memberships = (
            TeamMembership.objects.select_related('student__user')
            .filter(team=team, is_active=True)
            .order_by('role', 'joined_at', 'id')
        )
        return {
            'id': team.id,
            'name': team.name,
            'department': team.department,
            'status': team.status,
            'members': [
                {
                    'id': m.id,
                    'role': m.role,
                    'role_display': m.get_role_display(),
                    'student': TeamStudentSummarySerializer(m.student).data,
                }
                for m in memberships
            ],
        }

    def get_faculty(self, obj: SupervisionRequest) -> dict:
        return SupervisionFacultySummarySerializer(
            obj.faculty,
            context={'academic_term': obj.project.academic_term},
        ).data

    def get_opportunity(self, obj: SupervisionRequest) -> dict | None:
        if not obj.opportunity_id:
            return None
        return ProjectOpportunityBriefSerializer(obj.opportunity).data


class SupervisionAssignmentSerializer(serializers.ModelSerializer):
    faculty = serializers.SerializerMethodField()
    confirmed_by_name = serializers.CharField(
        source='confirmed_by.full_name',
        read_only=True,
    )

    class Meta:
        model = SupervisionAssignment
        fields = [
            'id',
            'project_id',
            'faculty',
            'source_request_id',
            'confirmed_by_name',
            'is_active',
            'assigned_at',
            'ended_at',
            'end_reason',
        ]
        read_only_fields = fields

    def get_faculty(self, obj: SupervisionAssignment) -> dict:
        return SupervisionFacultySummarySerializer(
            obj.faculty,
            context={'academic_term': obj.project.academic_term},
        ).data


class ProjectSerializer(serializers.ModelSerializer):
    project_type_display = serializers.CharField(
        source='get_project_type_display',
        read_only=True,
    )
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    academic_term = AcademicTermSerializer(read_only=True)
    source_opportunity = ProjectOpportunityBriefSerializer(
        read_only=True,
        allow_null=True,
    )
    team = serializers.SerializerMethodField()
    supervision_state = serializers.SerializerMethodField()
    supervisor = serializers.SerializerMethodField()
    active_assignment = serializers.SerializerMethodField()
    supervision_requests = serializers.SerializerMethodField()

    class Meta:
        model = Project
        fields = [
            'id',
            'title',
            'problem_summary',
            'keywords',
            'project_type',
            'project_type_display',
            'status',
            'status_display',
            'department',
            'academic_term',
            'source_opportunity',
            'team',
            'supervision_state',
            'supervisor',
            'active_assignment',
            'supervision_requests',
            'created_at',
            'updated_at',
        ]
        read_only_fields = fields

    def get_team(self, obj: Project) -> dict:
        team = obj.team
        memberships = (
            TeamMembership.objects.select_related('student__user')
            .filter(team=team, is_active=True)
            .order_by('role', 'joined_at', 'id')
        )
        return {
            'id': team.id,
            'name': team.name,
            'department': team.department,
            'status': team.status,
            'leader_id': team.leader_id,
            'members': [
                {
                    'id': m.id,
                    'role': m.role,
                    'role_display': m.get_role_display(),
                    'student': TeamStudentSummarySerializer(m.student).data,
                }
                for m in memberships
            ],
        }

    def _get_active_assignment_obj(self, obj: Project) -> SupervisionAssignment | None:
        if hasattr(obj, '_cached_active_assignment'):
            return obj._cached_active_assignment
        assignment = (
            obj.assignments.select_related(
                'faculty__user',
                'confirmed_by',
                'project__academic_term',
            )
            .filter(is_active=True)
            .first()
        )
        obj._cached_active_assignment = assignment
        return assignment

    def get_supervision_state(self, obj: Project) -> str:
        if self._get_active_assignment_obj(obj) is not None:
            return 'CONFIRMED'
        if obj.supervision_requests.filter(
            status=SupervisionRequest.Status.FACULTY_ACCEPTED
        ).exists():
            return 'PENDING_COORDINATOR'
        if obj.supervision_requests.filter(
            status=SupervisionRequest.Status.PENDING_FACULTY
        ).exists():
            return 'PENDING_FACULTY'
        return 'NONE'

    def get_supervisor(self, obj: Project) -> dict | None:
        assignment = self._get_active_assignment_obj(obj)
        if assignment is not None:
            return SupervisionFacultySummarySerializer(
                assignment.faculty,
                context={'academic_term': obj.academic_term},
            ).data
        accepted_req = (
            obj.supervision_requests.select_related('faculty__user')
            .filter(status=SupervisionRequest.Status.FACULTY_ACCEPTED)
            .order_by('-responded_at', '-id')
            .first()
        )
        if accepted_req is not None:
            return SupervisionFacultySummarySerializer(
                accepted_req.faculty,
                context={'academic_term': obj.academic_term},
            ).data
        return None

    def get_active_assignment(self, obj: Project) -> dict | None:
        assignment = self._get_active_assignment_obj(obj)
        if assignment is None:
            return None
        return SupervisionAssignmentSerializer(assignment).data

    def get_supervision_requests(self, obj: Project) -> list[dict]:
        qs = (
            obj.supervision_requests.select_related(
                'faculty__user',
                'opportunity',
                'requested_by',
                'project__team',
                'project__academic_term',
            )
            .all()
            .order_by('-created_at', '-id')
        )
        return SupervisionRequestSerializer(qs, many=True).data


class ProjectCreateSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=255)
    problem_summary = serializers.CharField()
    keywords = serializers.ListField(
        child=serializers.CharField(max_length=60),
        required=False,
        default=list,
    )
    project_type = serializers.ChoiceField(
        choices=Project.Type.choices,
        default=Project.Type.CAPSTONE,
    )
    source_opportunity_id = serializers.IntegerField(
        required=False,
        allow_null=True,
    )


class ProjectUpdateSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=255, required=False)
    problem_summary = serializers.CharField(required=False)
    keywords = serializers.ListField(
        child=serializers.CharField(max_length=60),
        required=False,
    )
    project_type = serializers.ChoiceField(
        choices=Project.Type.choices,
        required=False,
    )


class SupervisionRequestCreateSerializer(serializers.Serializer):
    project_id = serializers.IntegerField(required=False, allow_null=True)
    faculty_id = serializers.IntegerField()
    opportunity_id = serializers.IntegerField(required=False, allow_null=True)
    pitch_message = serializers.CharField(required=False, allow_blank=True, default='')


class SupervisionRequestRespondSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=['accept', 'confirm', 'decline'])
    note = serializers.CharField(required=False, allow_blank=True, default='')
    self_confirm = serializers.BooleanField(required=False, default=False)


class CoordinatorConfirmSerializer(serializers.Serializer):
    note = serializers.CharField(required=False, allow_blank=True, default='')


class CoordinatorRejectSerializer(serializers.Serializer):
    note = serializers.CharField(required=True, allow_blank=False)

    def validate_note(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('A rejection reason is required.')
        return cleaned
