from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import FacultyProfile, StudentProfile, UserRole

from .models import (
    DepartmentTeamPolicy,
    InvitationStatus,
    MembershipRole,
    Team,
    TeamInvitation,
    TeamMembership,
    TeamStatus,
)
from .services import _assert_leader_invariant

User = get_user_model()


class TeamFormationTests(APITestCase):
    def setUp(self):
        self.my_team_url = reverse('team-my-team')
        self.create_team_url = reverse('team-create')
        self.leave_url = reverse('team-leave')
        self.transfer_url = reverse('team-transfer-leadership')
        self.eligible_url = reverse('team-eligible-students')
        self.invitations_url = reverse('team-invitation-list-create')

        # Department policies: Computer Science (3-4), Solo Lab (1-2), Strict Pair (2-2)
        self.cs_policy = DepartmentTeamPolicy.objects.create(
            department='Computer   Science',
            min_team_size=3,
            max_team_size=4,
            require_same_department=True,
        )
        self.solo_policy = DepartmentTeamPolicy.objects.create(
            department='Robotics',
            min_team_size=1,
            max_team_size=2,
            require_same_department=True,
        )
        self.cse_policy = DepartmentTeamPolicy.objects.create(
            department='CSE',
            min_team_size=2,
            max_team_size=3,
            require_same_department=True,
        )

        # Students in Computer Science (testing whitespace/capitalization normalization)
        self.cs_s1, self.cs_p1 = self._make_student(
            'cs1@university.edu', 'CS-001', 'Computer Science', 'Fall 2026', 'Amina', 'Rahman'
        )
        self.cs_s2, self.cs_p2 = self._make_student(
            'cs2@university.edu', 'CS-002', '  computer   science ', 'Fall 2026', 'Bilal', 'Hossain'
        )
        self.cs_s3, self.cs_p3 = self._make_student(
            'cs3@university.edu', 'CS-003', 'COMPUTER SCIENCE', 'Fall 2026', 'Chaiti', 'Das'
        )
        self.cs_s4, self.cs_p4 = self._make_student(
            'cs4@university.edu', 'CS-004', 'Computer Science', 'Fall 2026', 'Dipta', 'Roy'
        )
        self.cs_s5, self.cs_p5 = self._make_student(
            'cs5@university.edu', 'CS-005', 'Computer Science', 'Fall 2026', 'Eshan', 'Karim'
        )

        # Separate CSE student (must NOT be treated as alias of Computer Science)
        self.cse_s1, self.cse_p1 = self._make_student(
            'cse1@university.edu', 'CSE-001', 'cse', 'Fall 2026', 'Farhan', 'Ahmed'
        )

        # Robotics student (min_team_size=1)
        self.robo_s1, self.robo_p1 = self._make_student(
            'robo1@university.edu', 'ROB-001', 'Robotics', 'Fall 2026', 'Gazi', 'Tariq'
        )

        # Non-student role
        self.faculty = User.objects.create_user(
            email='faculty.team@university.edu',
            password='StrongPassword!2026',
            first_name='Dr',
            last_name='Faculty',
            role=UserRole.FACULTY,
        )
        FacultyProfile.objects.update_or_create(
            user=self.faculty,
            defaults={'department': 'Computer Science', 'designation': 'Professor'},
        )

    def _make_student(
        self,
        email: str,
        student_id: str,
        department: str,
        batch: str,
        first_name: str,
        last_name: str,
    ):
        user = User.objects.create_user(
            email=email,
            password='StrongPassword!2026',
            first_name=first_name,
            last_name=last_name,
            role=UserRole.STUDENT,
        )
        profile = StudentProfile.objects.create(
            user=user,
            student_id=student_id,
            department=department,
            batch_or_semester=batch,
        )
        return user, profile

    def test_permissions_restrict_team_endpoints_to_students(self):
        self.assertEqual(
            self.client.get(self.my_team_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.client.force_authenticate(user=self.faculty)
        self.assertEqual(
            self.client.get(self.my_team_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post(self.create_team_url, {'name': 'Faculty Team'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_department_normalization_does_not_alias_cse_to_computer_science(self):
        # Whitespace & capitalization collapsed cleanly without aliasing CSE <-> Computer Science
        self.assertEqual(self.cs_policy.department, 'Computer Science')
        self.assertEqual(self.cs_policy.normalized_department, 'computer science')
        self.assertEqual(self.cse_policy.normalized_department, 'cse')

        self.client.force_authenticate(user=self.cs_s1)
        create_resp = self.client.post(
            self.create_team_url,
            {'name': 'Vision Capstone'},
            format='json',
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        team_data = create_resp.data['team']
        self.assertEqual(team_data['status'], TeamStatus.DRAFT)
        self.assertEqual(team_data['department_policy']['min_team_size'], 3)
        self.assertEqual(team_data['department_policy']['max_team_size'], 4)

        # Inviting same department with differing case & extra whitespace succeeds
        ok_invite = self.client.post(
            self.invitations_url,
            {'invitee_id': self.cs_p2.id},
            format='json',
        )
        self.assertEqual(ok_invite.status_code, status.HTTP_201_CREATED)

        # Inviting a 'cse' student to a 'Computer Science' team is rejected
        alias_invite = self.client.post(
            self.invitations_url,
            {'invitee_id': self.cse_p1.id},
            format='json',
        )
        self.assertEqual(alias_invite.status_code, status.HTTP_400_BAD_REQUEST)

    def test_solo_policy_team_forms_immediately_upon_creation(self):
        self.client.force_authenticate(user=self.robo_s1)
        resp = self.client.post(
            self.create_team_url,
            {'name': 'Autonomous Rover'},
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(resp.data['team']['status'], TeamStatus.FORMED)
        self.assertTrue(resp.data['team']['department_policy']['is_compliant'])

    def test_full_team_formation_lifecycle_invitations_and_permissions(self):
        # 1. cs_s1 creates team -> DRAFT (1/3)
        self.client.force_authenticate(user=self.cs_s1)
        create_resp = self.client.post(
            self.create_team_url,
            {'name': 'AI Systems Group'},
            format='json',
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        team_id = create_resp.data['team']['id']

        # Student cannot create a second active team
        dup_team = self.client.post(
            self.create_team_url,
            {'name': 'Second Group'},
            format='json',
        )
        self.assertEqual(dup_team.status_code, status.HTTP_400_BAD_REQUEST)

        # Eligible search returns cs2/cs3 but NOT cs_s1 or cse_p1
        search_resp = self.client.get(self.eligible_url, {'search': 'CS-'})
        self.assertEqual(search_resp.status_code, status.HTTP_200_OK)
        returned_ids = {s['id'] for s in search_resp.data['students']}
        self.assertIn(self.cs_p2.id, returned_ids)
        self.assertNotIn(self.cs_p1.id, returned_ids)
        self.assertNotIn(self.cse_p1.id, returned_ids)

        # Invite cs2 & cs3; duplicate pending to cs2 fails
        inv2 = self.client.post(
            self.invitations_url,
            {'identifier': 'CS-002', 'message': 'Join our team!'},
            format='json',
        )
        self.assertEqual(inv2.status_code, status.HTTP_201_CREATED)
        inv2_id = inv2.data['invitation']['id']

        dup_inv = self.client.post(
            self.invitations_url,
            {'invitee_id': self.cs_p2.id},
            format='json',
        )
        self.assertEqual(dup_inv.status_code, status.HTTP_400_BAD_REQUEST)

        inv3 = self.client.post(
            self.invitations_url,
            {'identifier': self.cs_s3.email},
            format='json',
        )
        self.assertEqual(inv3.status_code, status.HTTP_201_CREATED)
        inv3_id = inv3.data['invitation']['id']

        # Unrelated student cs_s4 cannot view team or accept cs_s2's invitation
        self.client.force_authenticate(user=self.cs_s4)
        self.assertEqual(
            self.client.get(reverse('team-detail', args=[team_id])).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post(reverse('team-invitation-accept', args=[inv2_id])).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # cs_s2 (pending invitee) can view team preview and accept -> still DRAFT (2/3)
        self.client.force_authenticate(user=self.cs_s2)
        self.assertEqual(
            self.client.get(reverse('team-detail', args=[team_id])).status_code,
            status.HTTP_200_OK,
        )
        acc2 = self.client.post(reverse('team-invitation-accept', args=[inv2_id]))
        self.assertEqual(acc2.status_code, status.HTTP_200_OK)
        self.assertEqual(acc2.data['team']['status'], TeamStatus.DRAFT)
        self.assertEqual(acc2.data['team']['department_policy']['missing_for_formation'], 1)

        # Non-leader cs_s2 cannot invite or cancel invitations
        self.assertEqual(
            self.client.post(
                self.invitations_url,
                {'invitee_id': self.cs_p4.id},
                format='json',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post(reverse('team-invitation-cancel', args=[inv3_id])).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # cs_s3 accepts -> 3 members reached -> automatic transition DRAFT -> FORMED
        self.client.force_authenticate(user=self.cs_s3)
        acc3 = self.client.post(reverse('team-invitation-accept', args=[inv3_id]))
        self.assertEqual(acc3.status_code, status.HTTP_200_OK)
        self.assertEqual(acc3.data['team']['status'], TeamStatus.FORMED)
        self.assertIsNotNone(acc3.data['team']['formed_at'])

        # Invite cs4 & cs5 -> cs4 accepts (4/4 max), cs5 invite blocked by max capacity
        self.client.force_authenticate(user=self.cs_s1)
        inv4 = self.client.post(
            self.invitations_url,
            {'invitee_id': self.cs_p4.id},
            format='json',
        )
        self.assertEqual(inv4.status_code, status.HTTP_201_CREATED)
        inv4_id = inv4.data['invitation']['id']

        self.client.force_authenticate(user=self.cs_s4)
        acc4 = self.client.post(reverse('team-invitation-accept', args=[inv4_id]))
        self.assertEqual(acc4.status_code, status.HTTP_200_OK)
        self.assertEqual(acc4.data['team']['department_policy']['current_member_count'], 4)
        self.assertFalse(acc4.data['team']['department_policy']['can_invite_more'])

        self.client.force_authenticate(user=self.cs_s1)
        over_inv = self.client.post(
            self.invitations_url,
            {'invitee_id': self.cs_p5.id},
            format='json',
        )
        self.assertEqual(over_inv.status_code, status.HTTP_400_BAD_REQUEST)

    def test_leadership_transfer_succession_and_final_member_disband(self):
        # Create 3-member FORMED team: cs1 (leader), cs2, cs3
        self.client.force_authenticate(user=self.cs_s1)
        team_id = self.client.post(
            self.create_team_url,
            {'name': 'Security Team'},
            format='json',
        ).data['team']['id']
        inv2 = self.client.post(self.invitations_url, {'invitee_id': self.cs_p2.id}, format='json').data['invitation']['id']
        inv3 = self.client.post(self.invitations_url, {'invitee_id': self.cs_p3.id}, format='json').data['invitation']['id']

        self.client.force_authenticate(user=self.cs_s2)
        self.client.post(reverse('team-invitation-accept', args=[inv2]))
        self.client.force_authenticate(user=self.cs_s3)
        self.client.post(reverse('team-invitation-accept', args=[inv3]))

        team = Team.objects.get(pk=team_id)
        _assert_leader_invariant(team)

        # Explicit leadership transfer cs1 -> cs3
        self.client.force_authenticate(user=self.cs_s1)
        xfer_resp = self.client.post(
            self.transfer_url,
            {'new_leader_id': self.cs_p3.id},
            format='json',
        )
        self.assertEqual(xfer_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(xfer_resp.data['team']['leader']['id'], self.cs_p3.id)

        team.refresh_from_db()
        _assert_leader_invariant(team)
        self.assertEqual(
            TeamMembership.objects.get(team=team, student=self.cs_p1, is_active=True).role,
            MembershipRole.MEMBER,
        )
        self.assertEqual(
            TeamMembership.objects.get(team=team, student=self.cs_p3, is_active=True).role,
            MembershipRole.LEADER,
        )

        # New leader cs3 leaves -> automatic leadership succession to longest-tenured member (cs1),
        # and member count drops 3 -> 2 (< min 3), reverting FORMED -> DRAFT
        self.client.force_authenticate(user=self.cs_s3)
        leave_resp = self.client.post(self.leave_url, {}, format='json')
        self.assertEqual(leave_resp.status_code, status.HTTP_200_OK)
        self.assertFalse(leave_resp.data['disbanded'])
        team.refresh_from_db()
        _assert_leader_invariant(team)
        self.assertEqual(team.leader_id, self.cs_p1.id)
        self.assertEqual(team.status, TeamStatus.DRAFT)

        # cs2 leaves -> cs1 remains solo leader; pending invite added before cs1 leaves
        self.client.force_authenticate(user=self.cs_s2)
        self.client.post(self.leave_url, {}, format='json')

        self.client.force_authenticate(user=self.cs_s1)
        pending_inv = self.client.post(
            self.invitations_url,
            {'invitee_id': self.cs_p4.id},
            format='json',
        ).data['invitation']['id']

        # Final member (cs1) leaves -> team DISBANDED, leader=None, pending invite CANCELLED
        final_leave = self.client.post(self.leave_url, {}, format='json')
        self.assertEqual(final_leave.status_code, status.HTTP_200_OK)
        self.assertTrue(final_leave.data['disbanded'])
        self.assertIsNone(final_leave.data['team'])

        team.refresh_from_db()
        self.assertEqual(team.status, TeamStatus.DISBANDED)
        self.assertIsNone(team.leader)
        _assert_leader_invariant(team)
        self.assertEqual(
            TeamInvitation.objects.get(pk=pending_inv).status,
            InvitationStatus.CANCELLED,
        )

        # cs1 can now create a new team immediately
        new_team_resp = self.client.post(
            self.create_team_url,
            {'name': 'Reformed Team'},
            format='json',
        )
        self.assertEqual(new_team_resp.status_code, status.HTTP_201_CREATED)

    def test_policy_max_size_reduction_preserves_members_and_flags_non_compliance(self):
        # Create 3-member FORMED team in CS (min=3, max=4) + send 1 pending invite to cs4
        self.client.force_authenticate(user=self.cs_s1)
        team_id = self.client.post(
            self.create_team_url,
            {'name': 'Distributed Systems'},
            format='json',
        ).data['team']['id']
        inv2 = self.client.post(self.invitations_url, {'invitee_id': self.cs_p2.id}, format='json').data['invitation']['id']
        inv3 = self.client.post(self.invitations_url, {'invitee_id': self.cs_p3.id}, format='json').data['invitation']['id']
        inv4 = self.client.post(self.invitations_url, {'invitee_id': self.cs_p4.id}, format='json').data['invitation']['id']

        self.client.force_authenticate(user=self.cs_s2)
        self.client.post(reverse('team-invitation-accept', args=[inv2]))
        self.client.force_authenticate(user=self.cs_s3)
        acc3 = self.client.post(reverse('team-invitation-accept', args=[inv3]))
        self.assertEqual(acc3.data['team']['status'], TeamStatus.FORMED)

        # Admin reduces CS policy max_team_size to 2 (min=2, max=2)
        self.cs_policy.min_team_size = 2
        self.cs_policy.max_team_size = 2
        self.cs_policy.save()

        # Existing 3 members MUST be preserved; team reverts to DRAFT with clear warning
        self.client.force_authenticate(user=self.cs_s1)
        my_team = self.client.get(self.my_team_url)
        self.assertEqual(my_team.status_code, status.HTTP_200_OK)
        team_payload = my_team.data['team']
        self.assertEqual(len(team_payload['members']), 3)
        self.assertEqual(team_payload['status'], TeamStatus.DRAFT)
        self.assertFalse(team_payload['department_policy']['is_compliant'])
        self.assertTrue(team_payload['department_policy']['is_oversized'])
        self.assertFalse(team_payload['department_policy']['can_invite_more'])
        self.assertIn('exceeding', team_payload['department_policy']['policy_warning'])

        # New invitation blocked
        blocked_inv = self.client.post(
            self.invitations_url,
            {'invitee_id': self.cs_p5.id},
            format='json',
        )
        self.assertEqual(blocked_inv.status_code, status.HTTP_400_BAD_REQUEST)

        # Pre-existing pending invitation acceptance also blocked atomically (DB unchanged)
        self.client.force_authenticate(user=self.cs_s4)
        blocked_acc = self.client.post(reverse('team-invitation-accept', args=[inv4]))
        self.assertEqual(blocked_acc.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(TeamInvitation.objects.get(pk=inv4).status, InvitationStatus.PENDING)
        self.assertFalse(TeamMembership.objects.filter(student=self.cs_p4, is_active=True).exists())

        # When one member leaves (3 -> 2), team becomes compliant and FORMED automatically
        self.client.force_authenticate(user=self.cs_s3)
        leave_resp = self.client.post(self.leave_url, {}, format='json')
        self.assertEqual(leave_resp.status_code, status.HTTP_200_OK)
        team = Team.objects.get(pk=team_id)
        self.assertEqual(team.status, TeamStatus.FORMED)

    def test_failed_invitation_accept_rolls_back_cleanly_and_constraints_hold(self):
        # Team A & Team B both invite cs_s3
        self.client.force_authenticate(user=self.cs_s1)
        self.client.post(self.create_team_url, {'name': 'Team Alpha'}, format='json')
        inv_a = self.client.post(self.invitations_url, {'invitee_id': self.cs_p3.id}, format='json').data['invitation']['id']

        self.client.force_authenticate(user=self.cs_s2)
        team_b_id = self.client.post(self.create_team_url, {'name': 'Team Beta'}, format='json').data['team']['id']
        inv_b = self.client.post(self.invitations_url, {'invitee_id': self.cs_p3.id}, format='json').data['invitation']['id']

        # cs_s3 accepts Team A -> inv_b automatically cancelled, cs_s3 only in Team A
        self.client.force_authenticate(user=self.cs_s3)
        self.assertEqual(
            self.client.post(reverse('team-invitation-accept', args=[inv_a])).status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(TeamInvitation.objects.get(pk=inv_b).status, InvitationStatus.CANCELLED)

        # Accepting cancelled inv_b fails cleanly leaving membership unchanged
        bad_acc = self.client.post(reverse('team-invitation-accept', args=[inv_b]))
        self.assertEqual(bad_acc.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            TeamMembership.objects.filter(student=self.cs_p3, is_active=True).count(),
            1,
        )

        # Direct DB constraint checks: cannot insert second active membership or second active leader
        team_b = Team.objects.get(pk=team_b_id)
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                TeamMembership.objects.create(
                    team=team_b,
                    student=self.cs_p3,
                    role=MembershipRole.MEMBER,
                    is_active=True,
                )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                TeamMembership.objects.create(
                    team=team_b,
                    student=self.cs_p4,
                    role=MembershipRole.LEADER,
                    is_active=True,
                )

    def test_decline_cancel_rename_and_remove_member_flow(self):
        self.client.force_authenticate(user=self.cs_s1)
        team_id = self.client.post(
            self.create_team_url,
            {'name': 'Original Name'},
            format='json',
        ).data['team']['id']

        # Leader renames team; non-leader cannot rename
        inv2 = self.client.post(self.invitations_url, {'invitee_id': self.cs_p2.id}, format='json').data['invitation']['id']
        inv3 = self.client.post(self.invitations_url, {'invitee_id': self.cs_p3.id}, format='json').data['invitation']['id']
        inv4 = self.client.post(self.invitations_url, {'invitee_id': self.cs_p4.id}, format='json').data['invitation']['id']
        inv5 = self.client.post(self.invitations_url, {'invitee_id': self.cs_p5.id}, format='json').data['invitation']['id']

        rename_resp = self.client.patch(
            reverse('team-detail', args=[team_id]),
            {'name': 'Renamed Team'},
            format='json',
        )
        self.assertEqual(rename_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(rename_resp.data['team']['name'], 'Renamed Team')

        # Cancel inv5 by leader
        cancel_resp = self.client.post(reverse('team-invitation-cancel', args=[inv5]))
        self.assertEqual(cancel_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(cancel_resp.data['invitation']['status'], InvitationStatus.CANCELLED)

        # Decline inv4 by cs4
        self.client.force_authenticate(user=self.cs_s4)
        decline_resp = self.client.post(reverse('team-invitation-decline', args=[inv4]))
        self.assertEqual(decline_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(decline_resp.data['invitation']['status'], InvitationStatus.DECLINED)

        # cs2 and cs3 accept -> FORMED (3 members)
        self.client.force_authenticate(user=self.cs_s2)
        self.client.post(reverse('team-invitation-accept', args=[inv2]))
        self.client.force_authenticate(user=self.cs_s3)
        acc3 = self.client.post(reverse('team-invitation-accept', args=[inv3]))
        self.assertEqual(acc3.data['team']['status'], TeamStatus.FORMED)

        # cs2 (member) cannot rename or remove members
        self.client.force_authenticate(user=self.cs_s2)
        self.assertEqual(
            self.client.patch(
                reverse('team-detail', args=[team_id]),
                {'name': 'Hijacked Name'},
                format='json',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        cs3_membership_id = TeamMembership.objects.get(
            team_id=team_id,
            student=self.cs_p3,
            is_active=True,
        ).id
        self.assertEqual(
            self.client.post(reverse('team-remove-member', args=[cs3_membership_id])).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Leader cs1 removes cs3 -> reverts FORMED -> DRAFT (2/3)
        self.client.force_authenticate(user=self.cs_s1)
        rem_resp = self.client.post(reverse('team-remove-member', args=[cs3_membership_id]))
        self.assertEqual(rem_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(rem_resp.data['team']['status'], TeamStatus.DRAFT)
        self.assertEqual(len(rem_resp.data['team']['members']), 2)

        # Leader cannot remove themselves via remove-member
        cs1_membership_id = TeamMembership.objects.get(
            team_id=team_id,
            student=self.cs_p1,
            is_active=True,
        ).id
        self.assertEqual(
            self.client.post(reverse('team-remove-member', args=[cs1_membership_id])).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

    def test_team_invite_accept_decline_and_remove_trigger_notifications(self):
        notif_url = reverse('notification-list')

        self.client.force_authenticate(user=self.cs_s1)
        self.client.post(
            self.create_team_url,
            {'name': 'Notify Squad'},
            format='json',
        )

        # Sending invitations notifies invitees
        inv2 = self.client.post(
            self.invitations_url,
            {'invitee_id': self.cs_p2.id},
            format='json',
        ).data['invitation']['id']
        inv3 = self.client.post(
            self.invitations_url,
            {'invitee_id': self.cs_p3.id},
            format='json',
        ).data['invitation']['id']

        self.client.force_authenticate(user=self.cs_s2)
        s2_notifs = self.client.get(notif_url).data
        self.assertEqual(s2_notifs['unread_count'], 1)
        self.assertEqual(s2_notifs['notifications'][0]['notification_type'], 'TEAM_INVITE')
        self.assertIn('Notify Squad', s2_notifs['notifications'][0]['title'])

        # cs2 accepts, cs3 declines -> leader cs1 receives 2 notifications
        self.client.post(reverse('team-invitation-accept', args=[inv2]))
        self.client.force_authenticate(user=self.cs_s3)
        self.client.post(reverse('team-invitation-decline', args=[inv3]))

        self.client.force_authenticate(user=self.cs_s1)
        s1_notifs = self.client.get(notif_url).data
        self.assertEqual(s1_notifs['unread_count'], 2)
        types = {n['notification_type'] for n in s1_notifs['notifications']}
        self.assertEqual(types, {'TEAM_INVITE_ACCEPTED', 'TEAM_INVITE_DECLINED'})

        # Leader transfers leadership to cs2 -> cs2 notified
        self.client.post(
            reverse('team-transfer-leadership'),
            {'new_leader_id': self.cs_p2.id},
            format='json',
        )
        self.client.force_authenticate(user=self.cs_s2)
        s2_after = self.client.get(notif_url).data
        self.assertTrue(
            any(n['notification_type'] == 'TEAM_LEADERSHIP_TRANSFERRED' for n in s2_after['notifications'])
        )

    def test_roster_freeze_blocks_send_and_accept_invitations_when_project_active(self):
        from apps.projects.models import AcademicTerm, Project

        # Team A forms with cs1, cs2, cs3; leaves pending invite to cs4 before project initializes
        self.client.force_authenticate(user=self.cs_s1)
        team_id = self.client.post(
            self.create_team_url,
            {'name': 'Frozen Squad'},
            format='json',
        ).data['team']['id']
        inv2 = self.client.post(self.invitations_url, {'invitee_id': self.cs_p2.id}, format='json').data['invitation']['id']
        inv3 = self.client.post(self.invitations_url, {'invitee_id': self.cs_p3.id}, format='json').data['invitation']['id']
        inv4 = self.client.post(self.invitations_url, {'invitee_id': self.cs_p4.id}, format='json').data['invitation']['id']

        self.client.force_authenticate(user=self.cs_s2)
        self.client.post(reverse('team-invitation-accept', args=[inv2]))
        self.client.force_authenticate(user=self.cs_s3)
        self.client.post(reverse('team-invitation-accept', args=[inv3]))

        team = Team.objects.get(pk=team_id)
        term = AcademicTerm.get_active_term() or AcademicTerm.objects.create(
            name='Fall 2026',
            is_active=True,
        )
        Project.objects.create(
            team=team,
            department=team.department,
            academic_term=term,
            title='Frozen Roster Thesis',
            problem_summary='Locks invites and removals.',
            project_type=Project.Type.CAPSTONE,
            status=Project.Status.TOPIC_PROPOSED,
        )

        # Sending new invite to cs5 blocked (400)
        self.client.force_authenticate(user=self.cs_s1)
        self.assertTrue(self.client.get(self.my_team_url).data['team']['is_roster_locked'])
        blocked_send = self.client.post(
            self.invitations_url,
            {'invitee_id': self.cs_p5.id},
            format='json',
        )
        self.assertEqual(blocked_send.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('locked', str(blocked_send.data).lower())

        # Accepting leftover pending invite inv4 also blocked (400)
        self.client.force_authenticate(user=self.cs_s4)
        blocked_accept = self.client.post(reverse('team-invitation-accept', args=[inv4]))
        self.assertEqual(blocked_accept.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('locked', str(blocked_accept.data).lower())

    def test_search_teams_join_requests_block_teamed_students_and_upgrade_to_formed(self):
        from apps.accounts.models import NotificationType
        from .models import TeamJoinRequestStatus

        # cs1 creates Team Alpha (Computer Science: min 3, max 4); cs4 creates Team Omega
        self.client.force_authenticate(user=self.cs_s1)
        alpha_id = self.client.post(
            self.create_team_url,
            {'name': 'Quantum Search Alpha'},
            format='json',
        ).data['team']['id']

        self.client.force_authenticate(user=self.cs_s4)
        omega_id = self.client.post(
            self.create_team_url,
            {'name': 'Omega Cohort'},
            format='json',
        ).data['team']['id']

        # cs2 (unattached) searches for "Quantum" and finds Alpha cleanly
        self.client.force_authenticate(user=self.cs_s2)
        search_resp = self.client.get(reverse('team-search'), {'q': 'Quantum'})
        self.assertEqual(search_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(search_resp.data['teams']), 1)
        alpha_summary = search_resp.data['teams'][0]
        self.assertEqual(alpha_summary['id'], alpha_id)
        self.assertEqual(alpha_summary['status'], TeamStatus.DRAFT)
        self.assertEqual(alpha_summary['leader_name'], 'Amina Rahman')
        self.assertEqual(alpha_summary['member_count'], 1)
        self.assertEqual(alpha_summary['max_members'], 4)

        # cs4 (already in Omega) is blocked from applying to Alpha with exact message
        self.client.force_authenticate(user=self.cs_s4)
        blocked_apply = self.client.post(
            reverse('team-join-request-create', args=[alpha_id]),
            {'message': 'Want to switch'},
            format='json',
        )
        self.assertEqual(blocked_apply.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            blocked_apply.data['detail'],
            'You must leave your current team before applying to join another team.',
        )

        # cs2, cs3, and cs5 apply to join Alpha; duplicate request for cs2 blocked
        self.client.force_authenticate(user=self.cs_s2)
        req2_resp = self.client.post(
            reverse('team-join-request-create', args=[alpha_id]),
            {'message': 'Strong Python and ML background.'},
            format='json',
        )
        self.assertEqual(req2_resp.status_code, status.HTTP_201_CREATED)
        req2_id = req2_resp.data['join_request']['id']

        dup_req2 = self.client.post(
            reverse('team-join-request-create', args=[alpha_id]),
            {'message': 'Again'},
            format='json',
        )
        self.assertEqual(dup_req2.status_code, status.HTTP_400_BAD_REQUEST)

        self.client.force_authenticate(user=self.cs_s3)
        req3_id = self.client.post(
            reverse('team-join-request-create', args=[alpha_id]),
            {'message': 'Systems research interest.'},
            format='json',
        ).data['join_request']['id']

        self.client.force_authenticate(user=self.cs_s5)
        req5_id = self.client.post(
            reverse('team-join-request-create', args=[alpha_id]),
            {'message': 'Distributed systems interest.'},
            format='json',
        ).data['join_request']['id']

        # Different-department student (cse_s1) cannot join Computer Science team
        self.client.force_authenticate(user=self.cse_s1)
        cross_dept_req = self.client.post(
            reverse('team-join-request-create', args=[alpha_id]),
            {'message': 'Cross dept'},
            format='json',
        )
        self.assertEqual(cross_dept_req.status_code, status.HTTP_400_BAD_REQUEST)

        # Leader cs1 receives notifications & views incoming join requests
        self.client.force_authenticate(user=self.cs_s1)
        leader_notifs = self.client.get(reverse('notification-list')).data['notifications']
        self.assertTrue(
            any(n['notification_type'] == NotificationType.TEAM_JOIN_REQUEST for n in leader_notifs)
        )
        incoming = self.client.get(reverse('team-my-join-requests')).data
        self.assertEqual(len(incoming['incoming_join_requests']), 3)

        # Non-leader cannot respond to join requests
        self.client.force_authenticate(user=self.cs_s2)
        self.assertEqual(
            self.client.post(
                reverse('team-join-request-respond', args=[req2_id]),
                {'action': 'accept'},
                format='json',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Leader accepts cs2 (2/3 -> stays DRAFT), declines cs3, then accepts cs5 (3/3 -> FORMED!)
        self.client.force_authenticate(user=self.cs_s1)
        acc2 = self.client.post(
            reverse('team-join-request-respond', args=[req2_id]),
            {'action': 'accept'},
            format='json',
        )
        self.assertEqual(acc2.status_code, status.HTTP_200_OK)
        self.assertEqual(
            acc2.data['join_request']['status'],
            TeamJoinRequestStatus.ACCEPTED,
        )
        self.assertEqual(acc2.data['team']['status'], TeamStatus.DRAFT)
        self.assertEqual(len(acc2.data['team']['members']), 2)

        dec3 = self.client.post(
            reverse('team-join-request-respond', args=[req3_id]),
            {'action': 'decline'},
            format='json',
        )
        self.assertEqual(dec3.status_code, status.HTTP_200_OK)
        self.assertEqual(
            dec3.data['join_request']['status'],
            TeamJoinRequestStatus.DECLINED,
        )

        acc5 = self.client.post(
            reverse('team-join-request-respond', args=[req5_id]),
            {'action': 'accept'},
            format='json',
        )
        self.assertEqual(acc5.status_code, status.HTTP_200_OK)
        self.assertEqual(acc5.data['team']['status'], TeamStatus.FORMED)
        self.assertEqual(len(acc5.data['team']['members']), 3)

        self.client.force_authenticate(user=self.cs_s2)
        cs2_notifs = self.client.get(reverse('notification-list')).data['notifications']
        self.assertTrue(
            any(n['notification_type'] == NotificationType.TEAM_JOIN_REQUEST_ACCEPTED for n in cs2_notifs)
        )
        self.client.force_authenticate(user=self.cs_s3)
        cs3_notifs = self.client.get(reverse('notification-list')).data['notifications']
        self.assertTrue(
            any(n['notification_type'] == NotificationType.TEAM_JOIN_REQUEST_DECLINED for n in cs3_notifs)
        )
        # Keep omega_id team healthy in assertions
        self.assertTrue(Team.objects.filter(pk=omega_id).exists())
