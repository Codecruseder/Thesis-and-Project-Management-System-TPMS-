from django.db.models.signals import post_save
from django.dispatch import receiver

from .models import DepartmentTeamPolicy
from .services import sync_teams_for_department_policy


@receiver(post_save, sender=DepartmentTeamPolicy)
def sync_department_teams_on_policy_change(sender, instance: DepartmentTeamPolicy, **kwargs):
    """
    Re-evaluate active teams in this department whenever a policy is saved.

    Existing members are never removed if max_team_size shrinks; instead,
    oversized teams revert from FORMED to DRAFT until compliant.
    """
    sync_teams_for_department_policy(instance.normalized_department)
