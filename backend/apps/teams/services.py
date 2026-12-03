from dataclasses import dataclass

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.accounts.models import NotificationType, StudentProfile, UserRole
from apps.accounts.notifications import create_notification

from .models import (
    DepartmentTeamPolicy,
    InvitationStatus,
    MembershipRole,
    Team,
    TeamInvitation,
    TeamJoinRequest,
    TeamJoinRequestStatus,
    TeamMembership,
    TeamStatus,
    normalize_department_display,
    normalize_department_key,
)


@dataclass(frozen=True)
class PolicyBounds:
    department: str
    normalized_department: str
    min_team_size: int
    max_team_size: int
    require_same_department: bool
    is_custom_policy: bool


def resolve_department_policy(department: str | None) -> PolicyBounds:
    """Resolve active policy for a normalized department or fall back cleanly to defaults."""
    display = normalize_department_display(department)
    key = normalize_department_key(display)
    policy = (
        DepartmentTeamPolicy.objects.filter(
            normalized_department=key,
            is_active=True,
        ).first()
        if key
        else None
    )
    if policy is not None:
        return PolicyBounds(
            department=policy.department,
            normalized_department=policy.normalized_department,
            min_team_size=policy.min_team_size,
            max_team_size=policy.max_team_size,
            require_same_department=policy.require_same_department,
            is_custom_policy=True,
        )

    default_min = max(1, int(getattr(settings, 'TPMS_DEFAULT_TEAM_MIN_SIZE', 2)))
    default_max = max(default_min, int(getattr(settings, 'TPMS_DEFAULT_TEAM_MAX_SIZE', 4)))
    return PolicyBounds(
        department=display,
        normalized_department=key,
        min_team_size=default_min,
        max_team_size=default_max,
        require_same_department=True,
        is_custom_policy=False,
    )


def get_student_profile_or_error(user) -> StudentProfile:
    """Ensure the authenticated active user is a student with a complete profile."""
    if not user or not user.is_authenticated or not user.is_active:
        raise PermissionDenied('Active authentication is required.')
    if user.role != UserRole.STUDENT:
        raise PermissionDenied('Student access is required.')

    profile = StudentProfile.objects.select_related('user').filter(user=user).first()
    if profile is None:
        raise ValidationError(
            {'detail': 'A student academic profile is required before joining or creating a team.'}
        )
    if not normalize_department_display(profile.department):
        raise ValidationError(
            {'detail': 'Your student profile must have a valid department assigned.'}
        )
    return profile


def get_active_membership(student: StudentProfile) -> TeamMembership | None:
    return (
        TeamMembership.objects.select_related('team', 'team__leader__user')
        .filter(student=student, is_active=True)
        .exclude(team__status=TeamStatus.DISBANDED)
        .first()
    )


def evaluate_team_compliance(team: Team) -> dict:
    """Evaluate a team's live membership count and department rules without mutating state."""
    bounds = resolve_department_policy(team.department)
    active_memberships = list(
        TeamMembership.objects.select_related('student')
        .filter(team=team, is_active=True)
        .order_by('joined_at', 'id')
    )
    active_count = len(active_memberships)

    department_compliant = True
    if bounds.require_same_department:
        department_compliant = all(
            normalize_department_key(m.student.department) == team.normalized_department
            for m in active_memberships
        )

    is_undersized = active_count < bounds.min_team_size
    is_oversized = active_count > bounds.max_team_size
    is_compliant = (
        team.status != TeamStatus.DISBANDED
        and not is_undersized
        and not is_oversized
        and department_compliant
    )

    policy_warning = None
    if team.status != TeamStatus.DISBANDED:
        if is_oversized:
            policy_warning = (
                f'This team currently has {active_count} confirmed members, exceeding the '
                f'{team.department} maximum of {bounds.max_team_size}. Existing membership '
                'is preserved, but new invitations are blocked and formation-dependent '
                'workflows remain disabled until the team is within policy limits.'
            )
        elif not department_compliant:
            policy_warning = (
                f'Department policy for {team.department} requires all members to belong '
                'to the same department.'
            )

    return {
        'department': team.department,
        'min_team_size': bounds.min_team_size,
        'max_team_size': bounds.max_team_size,
        'require_same_department': bounds.require_same_department,
        'is_custom_policy': bounds.is_custom_policy,
        'current_member_count': active_count,
        'missing_for_formation': max(0, bounds.min_team_size - active_count),
        'remaining_slots': max(0, bounds.max_team_size - active_count),
        'is_undersized': is_undersized,
        'is_oversized': is_oversized,
        'department_compliant': department_compliant,
        'is_compliant': is_compliant,
        'can_invite_more': (
            team.status != TeamStatus.DISBANDED and active_count < bounds.max_team_size
        ),
        'policy_warning': policy_warning,
    }


def _assert_leader_invariant(team: Team) -> None:
    """Verify Team.leader and active TeamMembership(role='LEADER') remain strictly synchronized."""
    active_leaders = list(
        TeamMembership.objects.filter(
            team=team,
            is_active=True,
            role=MembershipRole.LEADER,
        )
    )
    if team.status == TeamStatus.DISBANDED:
        if team.leader_id is not None or active_leaders:
            raise ValidationError(
                {'detail': 'Disbanded teams cannot have active leaders.'}
            )
        return

    if len(active_leaders) != 1 or team.leader_id != active_leaders[0].student_id:
        raise ValidationError(
            {'detail': 'Team leadership invariant violated: active team must have one leader.'}
        )


def sync_team_formation_state(team: Team) -> Team:
    """Synchronize Team.status (DRAFT / FORMED / DISBANDED) inside an active transaction."""
    active_memberships = list(
        TeamMembership.objects.select_related('student')
        .filter(team=team, is_active=True)
        .order_by('joined_at', 'id')
    )
    active_count = len(active_memberships)

    if active_count == 0:
        now = timezone.now()
        team.status = TeamStatus.DISBANDED
        team.leader = None
        team.formed_at = None
        if team.disbanded_at is None:
            team.disbanded_at = now
        team.save(update_fields=['status', 'leader', 'formed_at', 'disbanded_at', 'updated_at'])
        TeamInvitation.objects.filter(
            team=team,
            status=InvitationStatus.PENDING,
        ).update(status=InvitationStatus.CANCELLED, responded_at=now, updated_at=now)
        TeamJoinRequest.objects.filter(
            team=team,
            status=TeamJoinRequestStatus.PENDING,
        ).update(status=TeamJoinRequestStatus.CANCELLED, responded_at=now, updated_at=now)
        return team

    evaluation = evaluate_team_compliance(team)
    if evaluation['is_compliant']:
        if team.status != TeamStatus.FORMED:
            team.status = TeamStatus.FORMED
            team.formed_at = timezone.now()
            team.save(update_fields=['status', 'formed_at', 'updated_at'])
    else:
        if team.status != TeamStatus.DRAFT or team.formed_at is not None:
            team.status = TeamStatus.DRAFT
            team.formed_at = None
            team.save(update_fields=['status', 'formed_at', 'updated_at'])

    _assert_leader_invariant(team)
    return team


@transaction.atomic
def sync_teams_for_department_policy(normalized_department: str) -> None:
    """Re-evaluate all active teams in a department after policy creation or update."""
    team_ids = list(
        Team.objects.filter(
            normalized_department=normalized_department,
        )
        .exclude(status=TeamStatus.DISBANDED)
        .values_list('id', flat=True)
    )
    for team_id in team_ids:
        locked_team = Team.objects.select_for_update().get(pk=team_id)
        sync_team_formation_state(locked_team)


@transaction.atomic
def create_team(student: StudentProfile, name: str) -> Team:
    """Create a team with the creator as active LEADER, enforcing single-team membership."""
    cleaned_name = ' '.join((name or '').strip().split())
    if not cleaned_name:
        raise ValidationError({'name': 'Team name is required.'})

    # Lock StudentProfile row to prevent concurrent double team creation.
    locked_student = StudentProfile.objects.select_for_update().get(pk=student.pk)
    if get_active_membership(locked_student) is not None:
        raise ValidationError(
            {'detail': 'You are already a member of an active team.'}
        )

    dept_display = normalize_department_display(locked_student.department)
    if not dept_display:
        raise ValidationError(
            {'detail': 'Your profile must include a valid department before creating a team.'}
        )

    team = Team.objects.create(
        name=cleaned_name,
        department=dept_display,
        leader=locked_student,
        status=TeamStatus.DRAFT,
    )
    try:
        TeamMembership.objects.create(
            team=team,
            student=locked_student,
            role=MembershipRole.LEADER,
            is_active=True,
        )
    except IntegrityError as exc:
        raise ValidationError(
            {'detail': 'You are already a member of an active team.'}
        ) from exc

    return sync_team_formation_state(team)


def _lock_team_for_leader(team_id: int, actor: StudentProfile) -> Team:
    team = Team.objects.select_for_update().filter(pk=team_id).first()
    if team is None or team.status == TeamStatus.DISBANDED:
        raise ValidationError({'detail': 'Active team not found.'})
    if team.leader_id != actor.pk:
        raise PermissionDenied('Only the team leader can perform this action.')
    return team


@transaction.atomic
def rename_team(team_id: int, actor: StudentProfile, name: str) -> Team:
    team = _lock_team_for_leader(team_id, actor)
    cleaned_name = ' '.join((name or '').strip().split())
    if not cleaned_name:
        raise ValidationError({'name': 'Team name cannot be blank.'})
    team.name = cleaned_name
    team.save(update_fields=['name', 'updated_at'])
    return team


@transaction.atomic
def send_invitation(
    team_id: int,
    actor: StudentProfile,
    invitee: StudentProfile,
    message: str = '',
) -> TeamInvitation:
    """Create a PENDING team invitation after strict leader, capacity, and eligibility checks."""
    team = _lock_team_for_leader(team_id, actor)
    _ensure_team_roster_unlocked(team)

    if invitee.pk == actor.pk:
        raise ValidationError({'invitee': 'You cannot invite yourself to your own team.'})

    if not invitee.user.is_active or invitee.user.role != UserRole.STUDENT:
        raise ValidationError({'invitee': 'Only active student accounts can be invited.'})

    evaluation = evaluate_team_compliance(team)
    if not evaluation['can_invite_more']:
        if evaluation['is_oversized']:
            raise ValidationError(
                {
                    'detail': (
                        f'Team already exceeds the {team.department} maximum limit of '
                        f'{evaluation["max_team_size"]} members. No additional invitations can be sent.'
                    )
                }
            )
        raise ValidationError(
            {
                'detail': (
                    f'Team has reached the {team.department} maximum limit of '
                    f'{evaluation["max_team_size"]} confirmed members.'
                )
            }
        )

    if evaluation['require_same_department']:
        invitee_dept_key = normalize_department_key(invitee.department)
        if not invitee_dept_key or invitee_dept_key != team.normalized_department:
            raise ValidationError(
                {
                    'invitee': (
                        f'Invitee must belong to the {team.department} department.'
                    )
                }
            )

    if TeamMembership.objects.filter(
        team=team,
        student=invitee,
        is_active=True,
    ).exists():
        raise ValidationError({'invitee': 'This student is already a member of your team.'})

    if get_active_membership(invitee) is not None:
        raise ValidationError(
            {'invitee': 'This student is already a member of another active team.'}
        )

    if TeamInvitation.objects.filter(
        team=team,
        invitee=invitee,
        status=InvitationStatus.PENDING,
    ).exists():
        raise ValidationError(
            {'invitee': 'A pending invitation has already been sent to this student.'}
        )

    cleaned_message = (message or '').strip()[:300]
    try:
        invitation = TeamInvitation.objects.create(
            team=team,
            invited_by=actor,
            invitee=invitee,
            status=InvitationStatus.PENDING,
            message=cleaned_message,
        )
    except IntegrityError as exc:
        raise ValidationError(
            {'invitee': 'A pending invitation already exists for this student.'}
        ) from exc

    create_notification(
        recipient=invitee.user,
        actor=actor.user,
        notification_type=NotificationType.TEAM_INVITE,
        title=f'Team Invitation: {team.name}',
        message=f'{actor.user.full_name} invited you to join team "{team.name}" ({team.department}).',
        link='/team',
    )
    return invitation


@transaction.atomic
def accept_invitation(invitation_id: int, actor: StudentProfile) -> TeamInvitation:
    """
    Atomically validate and accept a PENDING invitation.

    Locks the Team first (canonical lock order), verifies invitation state,
    department eligibility, team capacity, and single active membership,
    preventing race conditions cleanly.
    """
    invitation_stub = (
        TeamInvitation.objects.filter(pk=invitation_id)
        .values('id', 'team_id', 'invitee_id')
        .first()
    )
    if invitation_stub is None:
        raise ValidationError({'detail': 'Invitation not found.'})
    if invitation_stub['invitee_id'] != actor.pk:
        raise PermissionDenied('You can only respond to invitations addressed to you.')

    team = (
        Team.objects.select_for_update()
        .filter(pk=invitation_stub['team_id'])
        .first()
    )
    if team is None or team.status == TeamStatus.DISBANDED:
        raise ValidationError({'detail': 'This team is no longer active.'})
    _ensure_team_roster_unlocked(team)

    invitation = (
        TeamInvitation.objects.select_for_update()
        .select_related('team', 'invitee', 'invited_by')
        .get(pk=invitation_id)
    )
    if invitation.status != InvitationStatus.PENDING:
        raise ValidationError(
            {'detail': f'This invitation has already been {invitation.status.lower()}.'}
        )

    if not actor.user.is_active or actor.user.role != UserRole.STUDENT:
        raise PermissionDenied('Only active students can accept team invitations.')

    evaluation = evaluate_team_compliance(team)
    if evaluation['require_same_department']:
        if normalize_department_key(actor.department) != team.normalized_department:
            raise ValidationError(
                {'detail': f'You are no longer eligible for {team.department} team membership.'}
            )

    if evaluation['current_member_count'] >= evaluation['max_team_size']:
        raise ValidationError(
            {
                'detail': (
                    f'Cannot join "{team.name}" because it has reached the '
                    f'{team.department} maximum of {evaluation["max_team_size"]} members.'
                )
            }
        )

    if get_active_membership(actor) is not None:
        raise ValidationError(
            {'detail': 'You are already a member of an active team.'}
        )

    try:
        TeamMembership.objects.create(
            team=team,
            student=actor,
            role=MembershipRole.MEMBER,
            is_active=True,
        )
    except IntegrityError as exc:
        raise ValidationError(
            {'detail': 'You are already a member of an active team.'}
        ) from exc

    now = timezone.now()
    invitation.status = InvitationStatus.ACCEPTED
    invitation.responded_at = now
    invitation.save(update_fields=['status', 'responded_at', 'updated_at'])

    # Auto-cancel any other pending invitations or join requests for this student.
    TeamInvitation.objects.filter(
        invitee=actor,
        status=InvitationStatus.PENDING,
    ).exclude(pk=invitation.pk).update(
        status=InvitationStatus.CANCELLED,
        responded_at=now,
        updated_at=now,
    )
    TeamJoinRequest.objects.filter(
        student=actor,
        status=TeamJoinRequestStatus.PENDING,
    ).update(
        status=TeamJoinRequestStatus.CANCELLED,
        responded_at=now,
        updated_at=now,
    )

    sync_team_formation_state(team)
    invitation.refresh_from_db()

    recipients = {}
    if invitation.invited_by_id and invitation.invited_by.user_id != actor.user_id:
        recipients[invitation.invited_by.user_id] = invitation.invited_by.user
    if team.leader_id and team.leader.user_id != actor.user_id:
        recipients[team.leader.user_id] = team.leader.user
    for recipient_user in recipients.values():
        create_notification(
            recipient=recipient_user,
            actor=actor.user,
            notification_type=NotificationType.TEAM_INVITE_ACCEPTED,
            title=f'Invitation Accepted: {team.name}',
            message=f'{actor.user.full_name} joined team "{team.name}".',
            link='/team',
        )

    return invitation


@transaction.atomic
def decline_invitation(invitation_id: int, actor: StudentProfile) -> TeamInvitation:
    invitation = (
        TeamInvitation.objects.select_for_update()
        .select_related('team', 'invitee', 'invited_by')
        .filter(pk=invitation_id)
        .first()
    )
    if invitation is None:
        raise ValidationError({'detail': 'Invitation not found.'})
    if invitation.invitee_id != actor.pk:
        raise PermissionDenied('You can only respond to invitations addressed to you.')
    if invitation.status != InvitationStatus.PENDING:
        raise ValidationError(
            {'detail': f'This invitation has already been {invitation.status.lower()}.'}
        )

    invitation.status = InvitationStatus.DECLINED
    invitation.responded_at = timezone.now()
    invitation.save(update_fields=['status', 'responded_at', 'updated_at'])

    if invitation.invited_by_id and invitation.invited_by.user_id != actor.user_id:
        create_notification(
            recipient=invitation.invited_by.user,
            actor=actor.user,
            notification_type=NotificationType.TEAM_INVITE_DECLINED,
            title=f'Invitation Declined: {invitation.team.name}',
            message=f'{actor.user.full_name} declined the invitation to join "{invitation.team.name}".',
            link='/team',
        )

    return invitation


@transaction.atomic
def cancel_invitation(invitation_id: int, actor: StudentProfile) -> TeamInvitation:
    invitation_stub = (
        TeamInvitation.objects.filter(pk=invitation_id).values('id', 'team_id').first()
    )
    if invitation_stub is None:
        raise ValidationError({'detail': 'Invitation not found.'})

    team = _lock_team_for_leader(invitation_stub['team_id'], actor)
    invitation = (
        TeamInvitation.objects.select_for_update()
        .select_related('team', 'invitee', 'invited_by')
        .get(pk=invitation_id)
    )
    if invitation.team_id != team.pk:
        raise PermissionDenied('Only the team leader can cancel this invitation.')
    if invitation.status != InvitationStatus.PENDING:
        raise ValidationError(
            {'detail': f'This invitation has already been {invitation.status.lower()}.'}
        )

    invitation.status = InvitationStatus.CANCELLED
    invitation.responded_at = timezone.now()
    invitation.save(update_fields=['status', 'responded_at', 'updated_at'])
    return invitation


def _apply_leadership_promotion(
    team: Team,
    old_leader_membership: TeamMembership | None,
    new_leader_membership: TeamMembership,
    demote_old_to_member: bool,
) -> None:
    """
    Atomically synchronize Team.leader and TeamMembership.role.

    Demotes or deactivates the outgoing leader row before promoting the incoming
    leader row so unique_active_leader_per_team constraint is never violated.
    """
    if old_leader_membership is not None:
        if demote_old_to_member:
            old_leader_membership.role = MembershipRole.MEMBER
            old_leader_membership.save(update_fields=['role'])
        else:
            old_leader_membership.role = MembershipRole.MEMBER
            old_leader_membership.is_active = False
            old_leader_membership.left_at = timezone.now()
            old_leader_membership.save(update_fields=['role', 'is_active', 'left_at'])

    new_leader_membership.role = MembershipRole.LEADER
    new_leader_membership.save(update_fields=['role'])

    team.leader = new_leader_membership.student
    team.save(update_fields=['leader', 'updated_at'])


@transaction.atomic
def transfer_leadership(
    team_id: int,
    actor: StudentProfile,
    new_leader_student_profile_id: int,
) -> Team:
    """Explicitly transfer team leadership to another active confirmed team member."""
    team = _lock_team_for_leader(team_id, actor)
    if new_leader_student_profile_id == actor.pk:
        raise ValidationError({'new_leader_id': 'You are already the team leader.'})

    current_leader_membership = TeamMembership.objects.select_for_update().get(
        team=team,
        student=actor,
        is_active=True,
    )
    target_membership = (
        TeamMembership.objects.select_for_update()
        .select_related('student__user')
        .filter(
            team=team,
            student_id=new_leader_student_profile_id,
            is_active=True,
        )
        .first()
    )
    if target_membership is None:
        raise ValidationError(
            {'new_leader_id': 'Selected student is not an active confirmed member of this team.'}
        )
    if not target_membership.student.user.is_active:
        raise ValidationError(
            {'new_leader_id': 'Leadership can only be transferred to an active student account.'}
        )

    _apply_leadership_promotion(
        team=team,
        old_leader_membership=current_leader_membership,
        new_leader_membership=target_membership,
        demote_old_to_member=True,
    )
    updated_team = sync_team_formation_state(team)
    create_notification(
        recipient=target_membership.student.user,
        actor=actor.user,
        notification_type=NotificationType.TEAM_LEADERSHIP_TRANSFERRED,
        title=f'Team Leadership Assigned: {team.name}',
        message=f'{actor.user.full_name} transferred leadership of "{team.name}" to you.',
        link='/team',
    )
    return updated_team


def team_has_active_project_or_request(team: Team) -> bool:
    """Return True if the team has an active (non-completed, non-withdrawn) project or open request."""
    from apps.projects.models import Project, SupervisionRequest

    has_active_project = (
        Project.objects.filter(team=team)
        .exclude(status__in=[Project.Status.COMPLETED, Project.Status.WITHDRAWN])
        .exists()
    )
    has_open_request = SupervisionRequest.objects.filter(
        project__team=team,
        status__in=SupervisionRequest.OPEN_STATUSES,
    ).exists()
    return has_active_project or has_open_request


def _ensure_team_roster_unlocked(team: Team) -> None:
    """Block member removal or leaving while a project or open supervision request is active."""
    if team_has_active_project_or_request(team):
        raise ValidationError(
            {
                'detail': (
                    'Team roster is locked while an active project or supervision request '
                    'workflow is in progress.'
                )
            }
        )


@transaction.atomic
def remove_member(team_id: int, actor: StudentProfile, membership_id: int) -> Team:
    """Remove a non-leader confirmed member from the team and re-evaluate formation state."""
    team = _lock_team_for_leader(team_id, actor)
    _ensure_team_roster_unlocked(team)
    target = (
        TeamMembership.objects.select_for_update()
        .filter(pk=membership_id, team=team, is_active=True)
        .first()
    )
    if target is None:
        raise ValidationError({'detail': 'Active team member not found.'})
    if target.student_id == actor.pk or target.role == MembershipRole.LEADER:
        raise ValidationError(
            {'detail': 'Team leaders cannot remove themselves. Use Leave Team instead.'}
        )

    target.is_active = False
    target.left_at = timezone.now()
    target.save(update_fields=['is_active', 'left_at'])

    updated_team = sync_team_formation_state(team)
    create_notification(
        recipient=target.student.user,
        actor=actor.user,
        notification_type=NotificationType.TEAM_MEMBER_REMOVED,
        title=f'Removed from Team: {team.name}',
        message=f'You were removed from team "{team.name}" by team leader {actor.user.full_name}.',
        link='/team',
    )
    return updated_team


@transaction.atomic
def leave_team(
    actor: StudentProfile,
    new_leader_student_profile_id: int | None = None,
) -> tuple[Team, bool]:
    """
    Remove actor from their active team.

    - If remaining members exist and actor was leader, atomically transfers leadership
      to the requested confirmed member or the longest-tenured active member.
    - If actor was the final member, transitions the team to DISBANDED and cancels
      all pending invitations.
    """
    active_membership = get_active_membership(actor)
    if active_membership is None:
        raise ValidationError({'detail': 'You do not currently belong to an active team.'})

    team = Team.objects.select_for_update().get(pk=active_membership.team_id)
    if team.status == TeamStatus.DISBANDED:
        raise ValidationError({'detail': 'This team has already been disbanded.'})
    _ensure_team_roster_unlocked(team)

    membership = TeamMembership.objects.select_for_update().get(
        pk=active_membership.pk,
        is_active=True,
    )
    remaining_members = list(
        TeamMembership.objects.select_for_update()
        .select_related('student__user')
        .filter(team=team, is_active=True)
        .exclude(pk=membership.pk)
        .order_by('joined_at', 'id')
    )

    if not remaining_members:
        now = timezone.now()
        membership.role = MembershipRole.MEMBER
        membership.is_active = False
        membership.left_at = now
        membership.save(update_fields=['role', 'is_active', 'left_at'])
        sync_team_formation_state(team)
        return team, True

    is_leaving_leader = (
        membership.role == MembershipRole.LEADER or team.leader_id == actor.pk
    )
    if is_leaving_leader:
        eligible_candidates = [m for m in remaining_members if m.student.user.is_active]
        if not eligible_candidates:
            eligible_candidates = remaining_members

        if new_leader_student_profile_id is not None:
            successor = next(
                (m for m in eligible_candidates if m.student_id == new_leader_student_profile_id),
                None,
            )
            if successor is None:
                raise ValidationError(
                    {
                        'new_leader_id': (
                            'Selected successor must be an active confirmed member of this team.'
                        )
                    }
                )
        else:
            successor = eligible_candidates[0]

        _apply_leadership_promotion(
            team=team,
            old_leader_membership=membership,
            new_leader_membership=successor,
            demote_old_to_member=False,
        )
    else:
        if new_leader_student_profile_id is not None:
            raise ValidationError(
                {'new_leader_id': 'Only the departing team leader can designate a successor.'}
            )
        membership.is_active = False
        membership.left_at = timezone.now()
        membership.save(update_fields=['is_active', 'left_at'])

    sync_team_formation_state(team)
    return team, False


@transaction.atomic
def create_join_request(
    team_id: int,
    actor: StudentProfile,
    message: str = '',
) -> TeamJoinRequest:
    """Allow an un-teamed eligible student to submit a request to join an active team."""
    team = (
        Team.objects.select_for_update(of=('self',))
        .select_related('leader__user')
        .filter(pk=team_id)
        .first()
    )
    if team is None or team.status == TeamStatus.DISBANDED:
        raise ValidationError({'detail': 'Team not found or no longer active.'})

    if get_active_membership(actor) is not None:
        raise ValidationError(
            {'detail': 'You must leave your current team before applying to join another team.'}
        )

    _ensure_team_roster_unlocked(team)

    evaluation = evaluate_team_compliance(team)
    if evaluation['require_same_department']:
        actor_dept_key = normalize_department_key(actor.department)
        if not actor_dept_key or actor_dept_key != team.normalized_department:
            raise ValidationError(
                {'detail': f'Only students in {team.department} can apply to join "{team.name}".'}
            )

    if evaluation['current_member_count'] >= evaluation['max_team_size']:
        raise ValidationError(
            {
                'detail': (
                    f'Team "{team.name}" has already reached its maximum size of '
                    f'{evaluation["max_team_size"]} members.'
                )
            }
        )

    if TeamJoinRequest.objects.filter(
        team=team,
        student=actor,
        status=TeamJoinRequestStatus.PENDING,
    ).exists():
        raise ValidationError(
            {'detail': f'You already have a pending join request for "{team.name}".'}
        )

    cleaned_message = (message or '').strip()[:500]
    try:
        join_request = TeamJoinRequest.objects.create(
            team=team,
            student=actor,
            message=cleaned_message,
            status=TeamJoinRequestStatus.PENDING,
        )
    except IntegrityError as exc:
        raise ValidationError(
            {'detail': f'You already have a pending join request for "{team.name}".'}
        ) from exc

    if team.leader_id and team.leader.user.is_active:
        create_notification(
            recipient=team.leader.user,
            actor=actor.user,
            notification_type=NotificationType.TEAM_JOIN_REQUEST,
            title=f'New Join Request: {team.name}',
            message=f'{actor.user.full_name} ({actor.student_id}) applied to join your team "{team.name}".',
            link='/team',
        )
    return join_request


@transaction.atomic
def respond_to_join_request(
    request_id: int,
    actor: StudentProfile,
    action: str,
) -> tuple[TeamJoinRequest, Team]:
    """Allow the team leader to accept or decline a pending TeamJoinRequest atomically."""
    stub = (
        TeamJoinRequest.objects.filter(pk=request_id)
        .values('id', 'team_id', 'student_id')
        .first()
    )
    if stub is None:
        raise ValidationError({'detail': 'Join request not found.'})

    team = _lock_team_for_leader(stub['team_id'], actor)
    join_request = (
        TeamJoinRequest.objects.select_for_update(of=('self',))
        .select_related('team', 'student__user')
        .get(pk=request_id)
    )
    if join_request.status != TeamJoinRequestStatus.PENDING:
        raise ValidationError(
            {'detail': f'This join request has already been {join_request.status.lower()}.'}
        )

    normalized_action = (action or '').strip().lower()
    if normalized_action not in ('accept', 'decline'):
        raise ValidationError({'action': 'Action must be "accept" or "decline".'})

    now = timezone.now()
    applicant = join_request.student

    if normalized_action == 'decline':
        join_request.status = TeamJoinRequestStatus.DECLINED
        join_request.responded_at = now
        join_request.save(update_fields=['status', 'responded_at', 'updated_at'])

        create_notification(
            recipient=applicant.user,
            actor=actor.user,
            notification_type=NotificationType.TEAM_JOIN_REQUEST_DECLINED,
            title=f'Join Request Declined: {team.name}',
            message=f'Your request to join team "{team.name}" was declined by {actor.user.full_name}.',
            link='/team',
        )
        return join_request, team

    _ensure_team_roster_unlocked(team)

    if not applicant.user.is_active or applicant.user.role != UserRole.STUDENT:
        raise ValidationError({'detail': 'Only active student accounts can join teams.'})

    evaluation = evaluate_team_compliance(team)
    if evaluation['require_same_department']:
        if normalize_department_key(applicant.department) != team.normalized_department:
            raise ValidationError(
                {'detail': f'Student is no longer eligible for {team.department} team membership.'}
            )

    if evaluation['current_member_count'] >= evaluation['max_team_size']:
        raise ValidationError(
            {
                'detail': (
                    f'Cannot approve join request because "{team.name}" has reached '
                    f'the maximum size of {evaluation["max_team_size"]} members.'
                )
            }
        )

    if get_active_membership(applicant) is not None:
        raise ValidationError(
            {'detail': 'This student is already a member of another active team.'}
        )

    try:
        TeamMembership.objects.create(
            team=team,
            student=applicant,
            role=MembershipRole.MEMBER,
            is_active=True,
        )
    except IntegrityError as exc:
        raise ValidationError(
            {'detail': 'This student is already a member of an active team.'}
        ) from exc

    join_request.status = TeamJoinRequestStatus.ACCEPTED
    join_request.responded_at = now
    join_request.save(update_fields=['status', 'responded_at', 'updated_at'])

    TeamJoinRequest.objects.filter(
        student=applicant,
        status=TeamJoinRequestStatus.PENDING,
    ).exclude(pk=join_request.pk).update(
        status=TeamJoinRequestStatus.CANCELLED,
        responded_at=now,
        updated_at=now,
    )
    TeamInvitation.objects.filter(
        invitee=applicant,
        status=InvitationStatus.PENDING,
    ).update(
        status=InvitationStatus.CANCELLED,
        responded_at=now,
        updated_at=now,
    )

    updated_team = sync_team_formation_state(team)
    join_request.refresh_from_db()

    create_notification(
        recipient=applicant.user,
        actor=actor.user,
        notification_type=NotificationType.TEAM_JOIN_REQUEST_ACCEPTED,
        title=f'Join Request Accepted: {updated_team.name}',
        message=f'You have been accepted into team "{updated_team.name}" by {actor.user.full_name}.',
        link='/team',
    )
    return join_request, updated_team
