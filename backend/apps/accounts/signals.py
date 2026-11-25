from django.db.models.signals import post_save
from django.dispatch import receiver

from .models import CoordinatorProfile, FacultyProfile, User, UserRole


@receiver(post_save, sender=User)
def ensure_role_profiles(sender, instance: User, **kwargs):
    """
    Automatically ensure role-specific profiles exist when privileged
    FACULTY or COORDINATOR accounts are created or assigned those roles.
    """
    if instance.role == UserRole.FACULTY:
        FacultyProfile.objects.get_or_create(user=instance)
    elif instance.role == UserRole.COORDINATOR:
        CoordinatorProfile.objects.get_or_create(user=instance)
