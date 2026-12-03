from rest_framework.permissions import BasePermission

from apps.accounts.models import StudentProfile, UserRole

from .models import InvitationStatus, Team, TeamInvitation, TeamMembership, TeamStatus


class CanAccessTeamDetail(BasePermission):
    """Allow an active student who is a confirmed member or pending invitee of the team."""

    message = 'You do not have permission to view this team.'

    def has_object_permission(self, request, view, obj: Team) -> bool:
        user = request.user
        if not user or not user.is_authenticated or not user.is_active or user.role != UserRole.STUDENT:
            return False
        if obj.status == TeamStatus.DISBANDED:
            return False
        student = StudentProfile.objects.filter(user=user).first()
        if student is None:
            return False
        is_member = TeamMembership.objects.filter(
            team=obj,
            student=student,
            is_active=True,
        ).exists()
        if is_member:
            return True
        return TeamInvitation.objects.filter(
            team=obj,
            invitee=student,
            status=InvitationStatus.PENDING,
        ).exists()


class IsActiveTeamLeader(BasePermission):
    """Allow only the active leader of the target team."""

    message = 'Only the team leader can perform this action.'

    def has_object_permission(self, request, view, obj: Team) -> bool:
        user = request.user
        if not user or not user.is_authenticated or not user.is_active or user.role != UserRole.STUDENT:
            return False
        if obj.status == TeamStatus.DISBANDED:
            return False
        student = StudentProfile.objects.filter(user=user).first()
        return student is not None and obj.leader_id == student.pk
