from django.urls import path

from .views import (
    EligibleStudentsSearchView,
    MyTeamJoinRequestsView,
    MyTeamLeaveView,
    MyTeamRemoveMemberView,
    MyTeamTransferLeadershipView,
    MyTeamView,
    TeamCreateView,
    TeamDetailView,
    TeamInvitationAcceptView,
    TeamInvitationCancelView,
    TeamInvitationDeclineView,
    TeamInvitationListCreateView,
    TeamJoinRequestCreateView,
    TeamJoinRequestRespondView,
    TeamSearchView,
)

urlpatterns = [
    path('teams/', TeamCreateView.as_view(), name='team-create'),
    path('teams/search/', TeamSearchView.as_view(), name='team-search'),
    path('teams/my-team/', MyTeamView.as_view(), name='team-my-team'),
    path(
        'teams/my/join-requests/',
        MyTeamJoinRequestsView.as_view(),
        name='team-my-join-requests',
    ),
    path('teams/my-team/leave/', MyTeamLeaveView.as_view(), name='team-leave'),
    path(
        'teams/my-team/transfer-leadership/',
        MyTeamTransferLeadershipView.as_view(),
        name='team-transfer-leadership',
    ),
    path(
        'teams/my-team/members/<int:membership_id>/remove/',
        MyTeamRemoveMemberView.as_view(),
        name='team-remove-member',
    ),
    path(
        'teams/eligible-students/',
        EligibleStudentsSearchView.as_view(),
        name='team-eligible-students',
    ),
    path(
        'teams/invitations/',
        TeamInvitationListCreateView.as_view(),
        name='team-invitation-list-create',
    ),
    path(
        'teams/invitations/<int:pk>/accept/',
        TeamInvitationAcceptView.as_view(),
        name='team-invitation-accept',
    ),
    path(
        'teams/invitations/<int:pk>/decline/',
        TeamInvitationDeclineView.as_view(),
        name='team-invitation-decline',
    ),
    path(
        'teams/invitations/<int:pk>/cancel/',
        TeamInvitationCancelView.as_view(),
        name='team-invitation-cancel',
    ),
    path(
        'teams/join-requests/<int:pk>/respond/',
        TeamJoinRequestRespondView.as_view(),
        name='team-join-request-respond',
    ),
    path(
        'teams/<int:pk>/join-requests/',
        TeamJoinRequestCreateView.as_view(),
        name='team-join-request-create',
    ),
    path('teams/<int:pk>/', TeamDetailView.as_view(), name='team-detail'),
]
