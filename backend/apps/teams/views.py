from dataclasses import asdict

from django.db.models import Count, Q, Value
from django.db.models.functions import Concat
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import StudentProfile, UserRole
from apps.accounts.permissions import IsStudent

from .models import (
    InvitationStatus,
    Team,
    TeamInvitation,
    TeamJoinRequest,
    TeamJoinRequestStatus,
    TeamStatus,
    normalize_department_key,
)
from .permissions import CanAccessTeamDetail, IsActiveTeamLeader
from .serializers import (
    LeadershipTransferSerializer,
    TeamCreateSerializer,
    TeamDetailSerializer,
    TeamInvitationSerializer,
    TeamInviteCreateSerializer,
    TeamJoinRequestCreateSerializer,
    TeamJoinRequestRespondSerializer,
    TeamJoinRequestSerializer,
    TeamLeaveSerializer,
    TeamStudentSummarySerializer,
)
from .services import (
    accept_invitation,
    cancel_invitation,
    create_join_request,
    create_team,
    decline_invitation,
    get_active_membership,
    get_student_profile_or_error,
    leave_team,
    remove_member,
    rename_team,
    resolve_department_policy,
    respond_to_join_request,
    send_invitation,
    team_has_active_project_or_request,
    transfer_leadership,
)


def _policy_summary_payload(student: StudentProfile) -> dict:
    bounds = resolve_department_policy(student.department)
    data = asdict(bounds)
    data.pop('normalized_department', None)
    return data


def _incoming_invitations_queryset(student: StudentProfile):
    return (
        TeamInvitation.objects.select_related('team', 'invited_by__user', 'invitee__user')
        .filter(
            invitee=student,
            status=InvitationStatus.PENDING,
        )
        .exclude(team__status=TeamStatus.DISBANDED)
        .order_by('-created_at', '-id')
    )


class MyTeamView(APIView):
    """Returns the authenticated student's active team, department policy, and incoming invites."""

    permission_classes = [IsAuthenticated, IsStudent]

    def get(self, request):
        student = get_student_profile_or_error(request.user)
        membership = get_active_membership(student)
        team_data = (
            TeamDetailSerializer(membership.team, context={'student': student}).data
            if membership is not None
            else None
        )
        incoming = TeamInvitationSerializer(
            _incoming_invitations_queryset(student),
            many=True,
        ).data

        return Response(
            {
                'team': team_data,
                'department_policy': _policy_summary_payload(student),
                'incoming_invitations': incoming,
            },
            status=status.HTTP_200_OK,
        )


class TeamCreateView(APIView):
    """Allows an eligible un-teamed student to create a team and become its initial leader."""

    permission_classes = [IsAuthenticated, IsStudent]

    def post(self, request):
        student = get_student_profile_or_error(request.user)
        serializer = TeamCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        team = create_team(student=student, name=serializer.validated_data['name'])
        return Response(
            {'team': TeamDetailSerializer(team, context={'student': student}).data},
            status=status.HTTP_201_CREATED,
        )


class TeamDetailView(APIView):
    """Allows an authorized member or pending invitee to view a team, or leader to rename it."""

    permission_classes = [IsAuthenticated, IsStudent]

    def get(self, request, pk: int):
        student = get_student_profile_or_error(request.user)
        team = get_object_or_404(
            Team.objects.select_related('leader__user').exclude(status=TeamStatus.DISBANDED),
            pk=pk,
        )
        if not CanAccessTeamDetail().has_object_permission(request, self, team):
            raise PermissionDenied('You do not have permission to view this team.')

        return Response(
            {'team': TeamDetailSerializer(team, context={'student': student}).data},
            status=status.HTTP_200_OK,
        )

    def patch(self, request, pk: int):
        student = get_student_profile_or_error(request.user)
        team = get_object_or_404(
            Team.objects.select_related('leader__user').exclude(status=TeamStatus.DISBANDED),
            pk=pk,
        )
        if not IsActiveTeamLeader().has_object_permission(request, self, team):
            raise PermissionDenied('Only the team leader can update team details.')

        serializer = TeamCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        updated = rename_team(
            team_id=team.pk,
            actor=student,
            name=serializer.validated_data['name'],
        )
        return Response(
            {'team': TeamDetailSerializer(updated, context={'student': student}).data},
            status=status.HTTP_200_OK,
        )


class MyTeamLeaveView(APIView):
    """Allows an active team member or leader to leave their team cleanly."""

    permission_classes = [IsAuthenticated, IsStudent]

    def post(self, request):
        student = get_student_profile_or_error(request.user)
        serializer = TeamLeaveSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        team, disbanded = leave_team(
            actor=student,
            new_leader_student_profile_id=serializer.validated_data['new_leader_id'],
        )
        return Response(
            {
                'disbanded': disbanded,
                'team': None
                if disbanded
                else TeamDetailSerializer(team, context={'student': student}).data,
            },
            status=status.HTTP_200_OK,
        )


class MyTeamTransferLeadershipView(APIView):
    """Allows the current team leader to transfer leadership to a confirmed member."""

    permission_classes = [IsAuthenticated, IsStudent]

    def post(self, request):
        student = get_student_profile_or_error(request.user)
        membership = get_active_membership(student)
        if membership is None:
            raise ValidationError({'detail': 'You do not currently belong to an active team.'})

        serializer = LeadershipTransferSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        updated_team = transfer_leadership(
            team_id=membership.team_id,
            actor=student,
            new_leader_student_profile_id=serializer.validated_data['new_leader_id'],
        )
        return Response(
            {'team': TeamDetailSerializer(updated_team, context={'student': student}).data},
            status=status.HTTP_200_OK,
        )


class MyTeamRemoveMemberView(APIView):
    """Allows the team leader to remove a confirmed non-leader member."""

    permission_classes = [IsAuthenticated, IsStudent]

    def post(self, request, membership_id: int):
        student = get_student_profile_or_error(request.user)
        membership = get_active_membership(student)
        if membership is None:
            raise ValidationError({'detail': 'You do not currently belong to an active team.'})

        updated_team = remove_member(
            team_id=membership.team_id,
            actor=student,
            membership_id=membership_id,
        )
        return Response(
            {'team': TeamDetailSerializer(updated_team, context={'student': student}).data},
            status=status.HTTP_200_OK,
        )


class EligibleStudentsSearchView(APIView):
    """Team-leader-only scoped lookup for inviting eligible un-teamed classmates."""

    permission_classes = [IsAuthenticated, IsStudent]

    def get(self, request):
        student = get_student_profile_or_error(request.user)
        membership = get_active_membership(student)
        if membership is None or membership.team.leader_id != student.pk:
            raise PermissionDenied('Only an active team leader can search for invitees.')

        team = membership.team
        query = request.query_params.get('search', '').strip()
        if len(query) < 2:
            return Response({'students': []}, status=status.HTTP_200_OK)

        policy = resolve_department_policy(team.department)
        pending_invitee_ids = TeamInvitation.objects.filter(
            team=team,
            status=InvitationStatus.PENDING,
        ).values_list('invitee_id', flat=True)

        qs = (
            StudentProfile.objects.select_related('user')
            .filter(user__is_active=True, user__role=UserRole.STUDENT)
            .exclude(pk=student.pk)
            .exclude(pk__in=pending_invitee_ids)
            .exclude(team_memberships__is_active=True)
            .annotate(
                full_name_text=Concat(
                    'user__first_name',
                    Value(' '),
                    'user__last_name',
                )
            )
            .filter(
                Q(user__first_name__icontains=query)
                | Q(user__last_name__icontains=query)
                | Q(full_name_text__icontains=query)
                | Q(student_id__icontains=query)
                | Q(user__email__icontains=query)
            )
            .order_by('user__first_name', 'user__last_name', 'student_id')
        )

        results: list[StudentProfile] = []
        for candidate in qs[:40]:
            if policy.require_same_department:
                if normalize_department_key(candidate.department) != team.normalized_department:
                    continue
            results.append(candidate)
            if len(results) >= 12:
                break

        return Response(
            {'students': TeamStudentSummarySerializer(results, many=True).data},
            status=status.HTTP_200_OK,
        )


class TeamInvitationListCreateView(APIView):
    """Lists student invitations and lets team leaders invite eligible students."""

    permission_classes = [IsAuthenticated, IsStudent]

    def get(self, request):
        student = get_student_profile_or_error(request.user)
        incoming = TeamInvitationSerializer(
            _incoming_invitations_queryset(student),
            many=True,
        ).data

        membership = get_active_membership(student)
        outgoing = []
        if membership is not None and membership.team.leader_id == student.pk:
            outgoing_qs = (
                TeamInvitation.objects.select_related('team', 'invited_by__user', 'invitee__user')
                .filter(team=membership.team, status=InvitationStatus.PENDING)
                .order_by('-created_at', '-id')
            )
            outgoing = TeamInvitationSerializer(outgoing_qs, many=True).data

        return Response(
            {
                'incoming_invitations': incoming,
                'outgoing_invitations': outgoing,
            },
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        student = get_student_profile_or_error(request.user)
        membership = get_active_membership(student)
        if membership is None:
            raise PermissionDenied('You must create an active team before sending invitations.')
        if membership.team.leader_id != student.pk:
            raise PermissionDenied('Only the team leader can send invitations.')

        serializer = TeamInviteCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        invitee_id = serializer.validated_data.get('invitee_id')
        identifier = serializer.validated_data.get('identifier', '')

        if invitee_id is not None:
            invitee = StudentProfile.objects.select_related('user').filter(pk=invitee_id).first()
        else:
            invitee = (
                StudentProfile.objects.select_related('user')
                .filter(
                    Q(student_id__iexact=identifier) | Q(user__email__iexact=identifier)
                )
                .first()
            )

        if invitee is None:
            raise ValidationError(
                {'invitee': 'No matching student profile was found for that Student ID or email.'}
            )

        invitation = send_invitation(
            team_id=membership.team_id,
            actor=student,
            invitee=invitee,
            message=serializer.validated_data.get('message', ''),
        )
        return Response(
            {'invitation': TeamInvitationSerializer(invitation).data},
            status=status.HTTP_201_CREATED,
        )


class TeamInvitationAcceptView(APIView):
    """Atomically validates and accepts a pending invitation addressed to the student."""

    permission_classes = [IsAuthenticated, IsStudent]

    def post(self, request, pk: int):
        student = get_student_profile_or_error(request.user)
        get_object_or_404(TeamInvitation, pk=pk)
        invitation = accept_invitation(invitation_id=pk, actor=student)
        return Response(
            {
                'invitation': TeamInvitationSerializer(invitation).data,
                'team': TeamDetailSerializer(invitation.team, context={'student': student}).data,
            },
            status=status.HTTP_200_OK,
        )


class TeamInvitationDeclineView(APIView):
    """Allows the invited student to decline a pending invitation."""

    permission_classes = [IsAuthenticated, IsStudent]

    def post(self, request, pk: int):
        student = get_student_profile_or_error(request.user)
        get_object_or_404(TeamInvitation, pk=pk)
        invitation = decline_invitation(invitation_id=pk, actor=student)
        return Response(
            {'invitation': TeamInvitationSerializer(invitation).data},
            status=status.HTTP_200_OK,
        )


class TeamInvitationCancelView(APIView):
    """Allows the team leader to cancel an outgoing pending invitation."""

    permission_classes = [IsAuthenticated, IsStudent]

    def post(self, request, pk: int):
        student = get_student_profile_or_error(request.user)
        get_object_or_404(TeamInvitation, pk=pk)
        invitation = cancel_invitation(invitation_id=pk, actor=student)
        return Response(
            {'invitation': TeamInvitationSerializer(invitation).data},
            status=status.HTTP_200_OK,
        )


class TeamSearchView(APIView):
    """
    GET /api/teams/search/?q=<name> — Search active teams by name, returning team ID,
    name, department, status, leader name, and member_count / max_members.
    """

    permission_classes = [IsAuthenticated, IsStudent]

    def get(self, request):
        student = get_student_profile_or_error(request.user)
        active_membership = get_active_membership(student)
        query = request.query_params.get('q', '').strip()

        qs = (
            Team.objects.select_related('leader__user')
            .exclude(status=TeamStatus.DISBANDED)
            .annotate(
                member_count=Count(
                    'memberships',
                    filter=Q(memberships__is_active=True),
                )
            )
            .order_by('-created_at', '-id')
        )
        if query:
            qs = qs.filter(Q(name__icontains=query) | Q(department__icontains=query))

        teams = list(qs[:30])
        pending_req_map = {
            req.team_id: req.id
            for req in TeamJoinRequest.objects.filter(
                student=student,
                status=TeamJoinRequestStatus.PENDING,
                team_id__in=[t.id for t in teams],
            )
        }
        policy_cache = {}
        payload = []
        for team in teams:
            key = team.normalized_department
            if key not in policy_cache:
                policy_cache[key] = resolve_department_policy(team.department)
            policy = policy_cache[key]
            leader_name = (
                team.leader.user.full_name if team.leader_id and team.leader.user else '—'
            )
            roster_locked = team_has_active_project_or_request(team)
            payload.append(
                {
                    'id': team.id,
                    'name': team.name,
                    'department': team.department,
                    'status': team.status,
                    'status_display': team.get_status_display(),
                    'leader_id': team.leader_id,
                    'leader_name': leader_name,
                    'member_count': int(team.member_count),
                    'min_members': policy.min_team_size,
                    'max_members': policy.max_team_size,
                    'is_roster_locked': roster_locked,
                    'my_pending_join_request_id': pending_req_map.get(team.id),
                }
            )

        return Response(
            {
                'teams': payload,
                'has_active_team': active_membership is not None,
                'active_team_id': active_membership.team_id if active_membership else None,
                'active_team_name': active_membership.team.name if active_membership else None,
            },
            status=status.HTTP_200_OK,
        )


class TeamJoinRequestCreateView(APIView):
    """POST /api/teams/:id/join-requests/ — Student applies to join an active team."""

    permission_classes = [IsAuthenticated, IsStudent]

    def post(self, request, pk: int):
        student = get_student_profile_or_error(request.user)
        serializer = TeamJoinRequestCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        join_request = create_join_request(
            team_id=pk,
            actor=student,
            message=serializer.validated_data.get('message', ''),
        )
        return Response(
            {'join_request': TeamJoinRequestSerializer(join_request).data},
            status=status.HTTP_201_CREATED,
        )


class MyTeamJoinRequestsView(APIView):
    """GET /api/teams/my/join-requests/ — Team leader views incoming join requests."""

    permission_classes = [IsAuthenticated, IsStudent]

    def get(self, request):
        student = get_student_profile_or_error(request.user)
        membership = get_active_membership(student)
        incoming = []
        if membership is not None and membership.team.leader_id == student.pk:
            incoming_qs = (
                TeamJoinRequest.objects.select_related('team', 'student__user')
                .filter(
                    team=membership.team,
                    status=TeamJoinRequestStatus.PENDING,
                )
                .order_by('-created_at', '-id')
            )
            incoming = TeamJoinRequestSerializer(incoming_qs, many=True).data

        outgoing_qs = (
            TeamJoinRequest.objects.select_related('team', 'student__user')
            .filter(student=student)
            .exclude(team__status=TeamStatus.DISBANDED)
            .order_by('-created_at', '-id')[:20]
        )
        outgoing = TeamJoinRequestSerializer(outgoing_qs, many=True).data

        return Response(
            {
                'incoming_join_requests': incoming,
                'outgoing_join_requests': outgoing,
            },
            status=status.HTTP_200_OK,
        )


class TeamJoinRequestRespondView(APIView):
    """POST /api/teams/join-requests/:id/respond/ — Team leader accepts or declines a join request."""

    permission_classes = [IsAuthenticated, IsStudent]

    def post(self, request, pk: int):
        student = get_student_profile_or_error(request.user)
        get_object_or_404(TeamJoinRequest, pk=pk)
        serializer = TeamJoinRequestRespondSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        join_request, team = respond_to_join_request(
            request_id=pk,
            actor=student,
            action=serializer.validated_data['action'],
        )
        return Response(
            {
                'join_request': TeamJoinRequestSerializer(join_request).data,
                'team': TeamDetailSerializer(team, context={'student': student}).data,
            },
            status=status.HTTP_200_OK,
        )
