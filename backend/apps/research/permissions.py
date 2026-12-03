from rest_framework.permissions import BasePermission

from apps.accounts.models import UserRole

from .models import PosterRole


class IsOpportunityOwner(BasePermission):
    """Allow access to the active publishing owner or a university Admin."""

    message = 'You can only view or modify research opportunities that you published.'

    def has_object_permission(self, request, view, obj) -> bool:
        user = request.user
        if not user or not user.is_authenticated or not user.is_active:
            return False
        if user.role == UserRole.ADMIN:
            return True
        if user.role == UserRole.FACULTY and obj.poster_role == PosterRole.FACULTY:
            return bool(obj.faculty_id and obj.faculty.user_id == user.id)
        if user.role == UserRole.STUDENT and obj.poster_role == PosterRole.STUDENT:
            return bool(obj.student_id and obj.student.user_id == user.id)
        return False
