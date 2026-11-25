from rest_framework.permissions import BasePermission

from apps.accounts.models import UserRole


class IsOpportunityOwner(BasePermission):
    """Allow access only to the active faculty member who published the opportunity."""

    message = 'You can only view or modify research opportunities that you published.'

    def has_object_permission(self, request, view, obj) -> bool:
        user = request.user
        if not user or not user.is_authenticated or not user.is_active:
            return False
        if user.role != UserRole.FACULTY:
            return False
        return obj.faculty.user_id == user.id
