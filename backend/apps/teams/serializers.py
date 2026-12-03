from rest_framework import serializers

from apps.accounts.models import StudentProfile
from apps.accounts.serializers import get_profile_picture_url

from .models import (
    InvitationStatus,
    Team,
    TeamInvitation,
    TeamJoinRequest,
    TeamMembership,
)
from .services import evaluate_team_compliance, team_has_active_project_or_request


class TeamStudentSummarySerializer(serializers.ModelSerializer):
    """Minimal student identity card used inside team memberships and invitations."""

    user_id = serializers.IntegerField(source='user.id', read_only=True)
    first_name = serializers.CharField(source='user.first_name', read_only=True)
    last_name = serializers.CharField(source='user.last_name', read_only=True)
    full_name = serializers.CharField(source='user.full_name', read_only=True)
    email = serializers.EmailField(source='user.email', read_only=True)
    profile_picture = serializers.SerializerMethodField()

    class Meta:
        model = StudentProfile
        fields = [
            'id',
            'user_id',
            'first_name',
            'last_name',
            'full_name',
            'email',
            'student_id',
            'department',
            'batch_or_semester',
            'profile_picture',
        ]
        read_only_fields = fields

    def get_profile_picture(self, obj: StudentProfile) -> str | None:
        return get_profile_picture_url(obj)


class TeamMembershipSerializer(serializers.ModelSerializer):
    student = TeamStudentSummarySerializer(read_only=True)
    role_display = serializers.CharField(source='get_role_display', read_only=True)

    class Meta:
        model = TeamMembership
        fields = [
            'id',
            'role',
            'role_display',
            'joined_at',
            'student',
        ]
        read_only_fields = fields


class TeamInvitationSerializer(serializers.ModelSerializer):
    team_id = serializers.IntegerField(source='team.id', read_only=True)
    team_name = serializers.CharField(source='team.name', read_only=True)
    team_department = serializers.CharField(source='team.department', read_only=True)
    team_status = serializers.CharField(source='team.status', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    invited_by = TeamStudentSummarySerializer(read_only=True)
    invitee = TeamStudentSummarySerializer(read_only=True)
    team_compliance = serializers.SerializerMethodField()

    class Meta:
        model = TeamInvitation
        fields = [
            'id',
            'team_id',
            'team_name',
            'team_department',
            'team_status',
            'status',
            'status_display',
            'message',
            'created_at',
            'responded_at',
            'invited_by',
            'invitee',
            'team_compliance',
        ]
        read_only_fields = fields

    def get_team_compliance(self, obj: TeamInvitation) -> dict:
        return evaluate_team_compliance(obj.team)


class TeamDetailSerializer(serializers.ModelSerializer):
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    leader = TeamStudentSummarySerializer(read_only=True)
    is_leader = serializers.SerializerMethodField()
    is_roster_locked = serializers.SerializerMethodField()
    department_policy = serializers.SerializerMethodField()
    members = serializers.SerializerMethodField()
    pending_invitations = serializers.SerializerMethodField()

    class Meta:
        model = Team
        fields = [
            'id',
            'name',
            'department',
            'status',
            'status_display',
            'leader',
            'is_leader',
            'is_roster_locked',
            'formed_at',
            'created_at',
            'updated_at',
            'department_policy',
            'members',
            'pending_invitations',
        ]
        read_only_fields = fields

    def get_is_leader(self, obj: Team) -> bool:
        viewer: StudentProfile | None = self.context.get('student')
        return viewer is not None and obj.leader_id == viewer.pk

    def get_is_roster_locked(self, obj: Team) -> bool:
        return team_has_active_project_or_request(obj)

    def get_department_policy(self, obj: Team) -> dict:
        return evaluate_team_compliance(obj)

    def get_members(self, obj: Team) -> list[dict]:
        qs = (
            obj.memberships.select_related('student__user')
            .filter(is_active=True)
            .order_by('role', 'joined_at', 'id')
        )
        return TeamMembershipSerializer(qs, many=True).data

    def get_pending_invitations(self, obj: Team) -> list[dict]:
        viewer: StudentProfile | None = self.context.get('student')
        if viewer is None or obj.leader_id != viewer.pk:
            return []
        qs = (
            obj.invitations.select_related('team', 'invited_by__user', 'invitee__user')
            .filter(status=InvitationStatus.PENDING)
            .order_by('-created_at', '-id')
        )
        return TeamInvitationSerializer(qs, many=True).data


class TeamCreateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=120)

    def validate_name(self, value: str) -> str:
        cleaned = ' '.join(value.strip().split())
        if not cleaned:
            raise serializers.ValidationError('Team name is required.')
        return cleaned


class TeamInviteCreateSerializer(serializers.Serializer):
    invitee_id = serializers.IntegerField(required=False, allow_null=True)
    identifier = serializers.CharField(max_length=254, required=False, allow_blank=True)
    message = serializers.CharField(max_length=300, required=False, allow_blank=True, default='')

    def validate(self, attrs):
        invitee_id = attrs.get('invitee_id')
        identifier = (attrs.get('identifier') or '').strip()
        if invitee_id is None and not identifier:
            raise serializers.ValidationError(
                {'identifier': 'Select an eligible student or enter their Student ID or university email.'}
            )
        attrs['identifier'] = identifier
        return attrs


class LeadershipTransferSerializer(serializers.Serializer):
    new_leader_id = serializers.IntegerField()


class TeamLeaveSerializer(serializers.Serializer):
    new_leader_id = serializers.IntegerField(required=False, allow_null=True, default=None)


class TeamJoinRequestSerializer(serializers.ModelSerializer):
    team_id = serializers.IntegerField(source='team.id', read_only=True)
    team_name = serializers.CharField(source='team.name', read_only=True)
    team_department = serializers.CharField(source='team.department', read_only=True)
    team_status = serializers.CharField(source='team.status', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    student = TeamStudentSummarySerializer(read_only=True)

    class Meta:
        model = TeamJoinRequest
        fields = [
            'id',
            'team_id',
            'team_name',
            'team_department',
            'team_status',
            'student',
            'message',
            'status',
            'status_display',
            'created_at',
            'responded_at',
        ]
        read_only_fields = fields


class TeamJoinRequestCreateSerializer(serializers.Serializer):
    message = serializers.CharField(max_length=500, required=False, allow_blank=True, default='')


class TeamJoinRequestRespondSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=['accept', 'decline'])
