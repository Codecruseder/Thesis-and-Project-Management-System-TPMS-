from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import BasePermission

from .models import CoordinatorProfile, UserRole


class HasRole(BasePermission):
    """
    Centralized role-based access control permission.

    Subclasses specify `allowed_roles`. Inactive or unauthenticated users are
    always denied, and checks rely on `user.role` rather than `is_staff`.
    """

    allowed_roles: tuple[str, ...] = ()
    message = 'You do not have permission to perform this action for your role.'

    def has_permission(self, request, view) -> bool:
        user = request.user
        if not user or not user.is_authenticated or not user.is_active:
            return False
        return user.role in self.allowed_roles


class IsStudent(HasRole):
    allowed_roles = (UserRole.STUDENT,)
    message = 'Student access is required.'


class IsFaculty(HasRole):
    allowed_roles = (UserRole.FACULTY,)
    message = 'Faculty access is required.'


class IsCoordinator(HasRole):
    allowed_roles = (UserRole.COORDINATOR,)
    message = 'Coordinator access is required.'


class IsAdminRole(HasRole):
    allowed_roles = (UserRole.ADMIN,)
    message = 'Administrator role access is required.'


class IsDefensePanel(HasRole):
    allowed_roles = (UserRole.DEFENSE_PANEL,)
    message = 'Defense panel access is required.'


class IsAdminOrCoordinator(HasRole):
    allowed_roles = (UserRole.ADMIN, UserRole.COORDINATOR)
    message = 'Administrator or Coordinator access is required.'


def get_coordinator_department(user) -> str | None:
    """Return the coordinator's assigned department or None if unassigned."""
    if not user or not user.is_authenticated or user.role != UserRole.COORDINATOR:
        return None
    try:
        profile = user.coordinator_profile
        dept = (profile.department or '').strip()
        if dept:
            return dept
    except CoordinatorProfile.DoesNotExist:
        pass
    db_dept = (
        CoordinatorProfile.objects.filter(user_id=user.pk)
        .values_list('department', flat=True)
        .first()
    )
    return (db_dept or '').strip() or None


def resolve_faculty_management_scope(user, target_department: str | None = None) -> str | None:
    """
    Validate and return the authorized department scope for faculty management.

    - ADMIN returns None (university-wide access).
    - COORDINATOR requires a non-empty CoordinatorProfile.department; otherwise
      fails closed with PermissionDenied rather than granting unrestricted access.
    """
    if user.role == UserRole.ADMIN:
        return None

    if user.role == UserRole.COORDINATOR:
        authorized_dept = get_coordinator_department(user)
        if not authorized_dept:
            raise PermissionDenied(
                'Your coordinator account does not have an assigned department. '
                'Contact an administrator to assign your department before managing faculty.'
            )
        if target_department is not None and target_department.strip().lower() != authorized_dept.lower():
            raise PermissionDenied(
                f'Coordinators can only manage faculty within their authorized department ({authorized_dept}).'
            )
        return authorized_dept

    raise PermissionDenied('Administrator or Coordinator access is required.')


class IsOwnerOrAdminRole(BasePermission):
    """Allow access to the owning user or an application ADMIN role."""

    message = 'You can only access or modify your own profile.'

    def has_object_permission(self, request, view, obj) -> bool:
        user = request.user
        if not user or not user.is_authenticated or not user.is_active:
            return False
        if user.role == UserRole.ADMIN:
            return True
        owner = getattr(obj, 'user', obj)
        return owner == user


def require_roles(*roles: str) -> type[HasRole]:
    """Factory helper for composing multi-role DRF permission classes."""

    class RoleCheck(HasRole):
        allowed_roles = roles

    RoleCheck.__name__ = f'HasRole_{"_".join(roles)}'
    return RoleCheck
