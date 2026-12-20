from django.db import IntegrityError, transaction
from django.urls import reverse
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.test import APITestCase

from apps.accounts.models import (
    CoordinatorProfile,
    FacultyProfile,
    Notification,
    NotificationType,
    StudentProfile,
    User,
    UserRole,
)
from apps.research.models import OpportunityStatus, PosterRole, ResearchOpportunity
from apps.teams.models import (
    DepartmentTeamPolicy,
    MembershipRole,
    Team,
    TeamMembership,
    TeamStatus,
)

from .models import (
    AcademicTerm,
    Project,
    SupervisionAssignment,
    SupervisionRequest,
)
from .services import transition_project


class ProjectSupervisionLifecycleTests(APITestCase):
    def setUp(self):
        self.term = AcademicTerm.get_active_term() or AcademicTerm.objects.create(
            name='Fall 2026',
            is_active=True,
        )
        DepartmentTeamPolicy.objects.create(
            department='CSE',
            min_team_size=2,
            max_team_size=4,
            require_same_department=True,
            is_active=True,
        )
        DepartmentTeamPolicy.objects.create(
            department='EEE',
            min_team_size=2,
            max_team_size=4,
            require_same_department=True,
            is_active=True,
        )

        # Students (CSE & EEE)
        self.s1_user = User.objects.create_user(
            email='s1@uni.edu',
            password='Password!123',
            first_name='Alice',
            last_name='Ninth',
            role=UserRole.STUDENT,
        )
        self.s1 = StudentProfile.objects.create(
            user=self.s1_user,
            student_id='CS-9001',
            department='CSE',
            batch_or_semester='9th',
        )

        self.s2_user = User.objects.create_user(
            email='s2@uni.edu',
            password='Password!123',
            first_name='Bob',
            last_name='Tenth',
            role=UserRole.STUDENT,
        )
        self.s2 = StudentProfile.objects.create(
            user=self.s2_user,
            student_id='CS-9002',
            department='CSE',
            batch_or_semester='10th',
        )

        self.s3_user = User.objects.create_user(
            email='s3@uni.edu',
            password='Password!123',
            first_name='Charlie',
            last_name='Seventh',
            role=UserRole.STUDENT,
        )
        self.s3 = StudentProfile.objects.create(
            user=self.s3_user,
            student_id='CS-7003',
            department='CSE',
            batch_or_semester='7th',
        )

        self.s4_user = User.objects.create_user(
            email='s4@uni.edu',
            password='Password!123',
            first_name='Diana',
            last_name='Ninth',
            role=UserRole.STUDENT,
        )
        self.s4 = StudentProfile.objects.create(
            user=self.s4_user,
            student_id='CS-9004',
            department='CSE',
            batch_or_semester='9th',
        )

        self.s5_user = User.objects.create_user(
            email='s5@uni.edu',
            password='Password!123',
            first_name='Evan',
            last_name='Ninth',
            role=UserRole.STUDENT,
        )
        self.s5 = StudentProfile.objects.create(
            user=self.s5_user,
            student_id='CS-9005',
            department='CSE',
            batch_or_semester='9th',
        )

        # Faculty
        self.f1_user = User.objects.create_user(
            email='prof.one@uni.edu',
            password='Password!123',
            first_name='Dr.Tariq',
            last_name='Karim',
            role=UserRole.FACULTY,
        )
        self.f1, _ = FacultyProfile.objects.update_or_create(
            user=self.f1_user,
            defaults={
                'department': 'CSE',
                'designation': 'Professor',
                'max_supervision_quota': 2,
            },
        )

        self.f2_user = User.objects.create_user(
            email='prof.two@uni.edu',
            password='Password!123',
            first_name='Dr.Nadia',
            last_name='Islam',
            role=UserRole.FACULTY,
        )
        self.f2, _ = FacultyProfile.objects.update_or_create(
            user=self.f2_user,
            defaults={
                'department': 'CSE',
                'designation': 'Associate Professor',
                'max_supervision_quota': 1,
            },
        )

        self.faculty_opp = ResearchOpportunity.objects.create(
            poster_role=PosterRole.FACULTY,
            faculty=self.f1,
            title='Verifiable Clinical RAG Pipelines',
            description='Build verifiable RAG systems.',
            research_area='Artificial Intelligence',
            required_skills=['Python', 'PyTorch'],
            max_teams=2,
            status=OpportunityStatus.OPEN,
        )
        self.student_opp = ResearchOpportunity.objects.create(
            poster_role=PosterRole.STUDENT,
            student=self.s1,
            title='Peer Study Assistant',
            description='Looking for teammates.',
            research_area='Web',
            required_skills=['React'],
            max_teams=1,
            status=OpportunityStatus.OPEN,
        )

        # Coordinators
        self.cse_coord = User.objects.create_user(
            email='coord.cse@uni.edu',
            password='Password!123',
            first_name='CSE',
            last_name='Coordinator',
            role=UserRole.COORDINATOR,
        )
        cse_coord_profile = self.cse_coord.coordinator_profile
        cse_coord_profile.department = 'CSE'
        cse_coord_profile.save(update_fields=['department', 'updated_at'])

        self.eee_coord = User.objects.create_user(
            email='coord.eee@uni.edu',
            password='Password!123',
            first_name='EEE',
            last_name='Coordinator',
            role=UserRole.COORDINATOR,
        )
        eee_coord_profile = self.eee_coord.coordinator_profile
        eee_coord_profile.department = 'EEE'
        eee_coord_profile.save(update_fields=['department', 'updated_at'])

        self.projects_url = reverse('project-create')
        self.my_project_url = reverse('project-my')
        self.sup_requests_url = reverse('supervision-request-list-create')
        self.coord_pending_url = reverse('coordinator-pending-assignments')

    def _create_formed_team(self, leader: StudentProfile, member: StudentProfile, name='Alpha'):
        team = Team.objects.create(
            name=name,
            department='CSE',
            leader=leader,
            status=TeamStatus.FORMED,
        )
        TeamMembership.objects.create(
            team=team,
            student=leader,
            role=MembershipRole.LEADER,
            is_active=True,
        )
        TeamMembership.objects.create(
            team=team,
            student=member,
            role=MembershipRole.MEMBER,
            is_active=True,
        )
        return team

    def test_draft_team_and_non_leader_cannot_create_project(self):
        # DRAFT single-member team blocked
        draft_team = Team.objects.create(
            name='Draft Squad',
            department='CSE',
            leader=self.s1,
            status=TeamStatus.DRAFT,
        )
        TeamMembership.objects.create(
            team=draft_team,
            student=self.s1,
            role=MembershipRole.LEADER,
            is_active=True,
        )
        self.client.force_authenticate(user=self.s1_user)
        resp = self.client.post(
            self.projects_url,
            {
                'title': 'Draft Project',
                'problem_summary': 'Summary text',
                'project_type': 'CAPSTONE',
            },
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Promote team to FORMED -> non-leader s2 gets 403
        TeamMembership.objects.create(
            team=draft_team,
            student=self.s2,
            role=MembershipRole.MEMBER,
            is_active=True,
        )
        draft_team.status = TeamStatus.FORMED
        draft_team.save(update_fields=['status'])

        self.client.force_authenticate(user=self.s2_user)
        non_leader_resp = self.client.post(
            self.projects_url,
            {
                'title': 'Hijack Project',
                'problem_summary': 'Summary text',
                'project_type': 'CAPSTONE',
            },
            format='json',
        )
        self.assertEqual(non_leader_resp.status_code, status.HTTP_403_FORBIDDEN)

        # Leader s1 succeeds with CAPSTONE and notifies teammate s2
        self.client.force_authenticate(user=self.s1_user)
        with self.captureOnCommitCallbacks(execute=True):
            ok_resp = self.client.post(
                self.projects_url,
                {
                    'title': 'Approved Capstone',
                    'problem_summary': 'Valid summary.',
                    'keywords': ['ML', 'Python'],
                    'project_type': 'CAPSTONE',
                },
                format='json',
            )
        self.assertEqual(ok_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(ok_resp.data['project']['status'], Project.Status.TOPIC_PROPOSED)
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.s2_user,
                notification_type=NotificationType.PROJECT_CREATED,
            ).exists()
        )

    def test_team_wide_ninth_semester_thesis_bouncer(self):
        # Leader is 9th sem (s1), teammate is 7th sem (s3)
        self._create_formed_team(self.s1, self.s3, name='Mixed Sem Squad')
        self.client.force_authenticate(user=self.s1_user)

        my_info = self.client.get(self.my_project_url)
        self.assertEqual(my_info.status_code, status.HTTP_200_OK)
        self.assertFalse(my_info.data['thesis_eligibility']['eligible'])
        self.assertEqual(
            my_info.data['thesis_eligibility']['ineligible_members'][0]['full_name'],
            'Charlie Seventh',
        )

        # Blocked for THESIS with clear 400 naming Charlie Seventh
        thesis_resp = self.client.post(
            self.projects_url,
            {
                'title': 'Early Thesis Attempt',
                'problem_summary': 'Attempting thesis with 7th sem teammate.',
                'project_type': 'THESIS',
            },
            format='json',
        )
        self.assertEqual(thesis_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('Charlie Seventh', str(thesis_resp.data))

        # Allowed for CAPSTONE
        capstone_resp = self.client.post(
            self.projects_url,
            {
                'title': 'Valid Mixed Semester Capstone',
                'problem_summary': 'Building capstone project cleanly.',
                'project_type': 'CAPSTONE',
            },
            format='json',
        )
        self.assertEqual(capstone_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(capstone_resp.data['project']['project_type'], Project.Type.CAPSTONE)

    def test_team_roster_freeze_blocks_leave_and_remove_when_project_active(self):
        team = self._create_formed_team(self.s1, self.s2, name='Locked Roster')
        member_membership = TeamMembership.objects.get(
            team=team,
            student=self.s2,
            is_active=True,
        )
        self.client.force_authenticate(user=self.s1_user)
        self.client.post(
            self.projects_url,
            {
                'title': 'Active Project',
                'problem_summary': 'Locks team roster.',
                'project_type': 'THESIS',
            },
            format='json',
        )

        # Leader cannot remove member
        rem_resp = self.client.post(
            reverse('team-remove-member', args=[member_membership.id]),
            {},
            format='json',
        )
        self.assertEqual(rem_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('locked', str(rem_resp.data).lower())

        # Member cannot leave
        self.client.force_authenticate(user=self.s2_user)
        leave_resp = self.client.post(reverse('team-leave'), {}, format='json')
        self.assertEqual(leave_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('locked', str(leave_resp.data).lower())

    def test_full_supervision_workflow_confirm_expires_competing_and_notifies(self):
        self._create_formed_team(self.s1, self.s2, name='Thesis Pioneers')
        self.client.force_authenticate(user=self.s1_user)

        with self.captureOnCommitCallbacks(execute=True):
            proj_resp = self.client.post(
                self.projects_url,
                {
                    'title': 'Verifiable Clinical RAG',
                    'problem_summary': 'Citation-grounded hospital RAG pipeline.',
                    'project_type': 'THESIS',
                    'source_opportunity_id': self.faculty_opp.id,
                },
                format='json',
            )
        self.assertEqual(proj_resp.status_code, status.HTTP_201_CREATED)
        project_id = proj_resp.data['project']['id']

        # Student-posted opportunity cannot be attached to supervision request
        bad_req = self.client.post(
            self.sup_requests_url,
            {
                'project_id': project_id,
                'faculty_id': self.f1.id,
                'opportunity_id': self.student_opp.id,
                'pitch_message': 'Invalid opp link.',
            },
            format='json',
        )
        self.assertEqual(bad_req.status_code, status.HTTP_400_BAD_REQUEST)

        # Team sends requests to BOTH f1 (linked to faculty_opp) and f2
        with self.captureOnCommitCallbacks(execute=True):
            req1_resp = self.client.post(
                self.sup_requests_url,
                {
                    'project_id': project_id,
                    'faculty_id': self.f1.id,
                    'opportunity_id': self.faculty_opp.id,
                    'pitch_message': 'We would love to join your lab!',
                },
                format='json',
            )
            req2_resp = self.client.post(
                self.sup_requests_url,
                {
                    'project_id': project_id,
                    'faculty_id': self.f2.id,
                    'pitch_message': 'Backup request.',
                },
                format='json',
            )
        self.assertEqual(req1_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(req2_resp.status_code, status.HTTP_201_CREATED)
        req1_id = req1_resp.data['supervision_request']['id']
        req2_id = req2_resp.data['supervision_request']['id']
        self.assertEqual(
            Project.objects.get(pk=project_id).status,
            Project.Status.SUPERVISION_PENDING,
        )
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.f1_user,
                notification_type=NotificationType.SUPERVISION_REQUEST_SENT,
            ).exists()
        )

        # Faculty f1 accepts req1 -> notifies team AND CSE coordinator
        self.client.force_authenticate(user=self.f1_user)
        with self.captureOnCommitCallbacks(execute=True):
            accept_resp = self.client.post(
                reverse('supervision-request-respond', args=[req1_id]),
                {'action': 'accept', 'note': 'Great pitch, ready to supervise.'},
                format='json',
            )
        self.assertEqual(accept_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            accept_resp.data['supervision_request']['status'],
            SupervisionRequest.Status.FACULTY_ACCEPTED,
        )
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.cse_coord,
                notification_type=NotificationType.SUPERVISION_FACULTY_ACCEPTED,
            ).exists()
        )

        # Coordinator checks pending queue and confirms req1
        self.client.force_authenticate(user=self.cse_coord)
        pending_resp = self.client.get(self.coord_pending_url)
        self.assertEqual(pending_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(pending_resp.data['pending_assignments']), 1)

        with self.captureOnCommitCallbacks(execute=True):
            confirm_resp = self.client.post(
                reverse('coordinator-supervision-confirm', args=[req1_id]),
                {'note': 'Approved within CSE faculty quota.'},
                format='json',
            )
        self.assertEqual(confirm_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(
            SupervisionAssignment.objects.filter(
                project_id=project_id,
                faculty=self.f1,
                is_active=True,
            ).exists()
        )
        self.assertEqual(
            Project.objects.get(pk=project_id).status,
            Project.Status.SUPERVISOR_ASSIGNED,
        )
        # Competing req2 auto-expired
        self.assertEqual(
            SupervisionRequest.objects.get(pk=req2_id).status,
            SupervisionRequest.Status.EXPIRED,
        )
        # Notifications fired for both students & faculty
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.s1_user,
                notification_type=NotificationType.SUPERVISION_CONFIRMED,
            ).exists()
        )
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.f1_user,
                notification_type=NotificationType.SUPERVISION_CONFIRMED,
            ).exists()
        )

        # Faculty directory reflects dynamic 1 / 2 load (1 available)
        self.client.force_authenticate(user=self.s1_user)
        dir_resp = self.client.get(reverse('faculty-detail', args=[self.f1.id]))
        self.assertEqual(dir_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(dir_resp.data['faculty']['active_load'], 1)
        self.assertEqual(dir_resp.data['faculty']['max_supervision_quota'], 2)
        self.assertEqual(dir_resp.data['faculty']['available_slots'], 1)

    def test_quota_lock_prevents_over_allocation_at_confirm(self):
        # f2 has max_supervision_quota=1
        team_a = self._create_formed_team(self.s1, self.s2, name='Team One')
        team_b = self._create_formed_team(self.s4, self.s5, name='Team Two')

        proj_a = Project.objects.create(
            team=team_a,
            department='CSE',
            academic_term=self.term,
            title='Project A',
            problem_summary='A',
            project_type=Project.Type.THESIS,
            status=Project.Status.SUPERVISION_PENDING,
        )
        proj_b = Project.objects.create(
            team=team_b,
            department='CSE',
            academic_term=self.term,
            title='Project B',
            problem_summary='B',
            project_type=Project.Type.THESIS,
            status=Project.Status.SUPERVISION_PENDING,
        )

        # Both accepted concurrently BEFORE assignment is confirmed
        req_a = SupervisionRequest.objects.create(
            project=proj_a,
            faculty=self.f2,
            requested_by=self.s1_user,
            status=SupervisionRequest.Status.FACULTY_ACCEPTED,
        )
        req_b = SupervisionRequest.objects.create(
            project=proj_b,
            faculty=self.f2,
            requested_by=self.s4_user,
            status=SupervisionRequest.Status.FACULTY_ACCEPTED,
        )

        # Confirming req_a fills f2 quota (1/1)
        self.client.force_authenticate(user=self.cse_coord)
        ok_confirm = self.client.post(
            reverse('coordinator-supervision-confirm', args=[req_a.id]),
            {'note': 'First slot assigned'},
            format='json',
        )
        self.assertEqual(ok_confirm.status_code, status.HTTP_200_OK)

        # Confirming req_b MUST fail under lock (quota full 1/1)
        blocked_confirm = self.client.post(
            reverse('coordinator-supervision-confirm', args=[req_b.id]),
            {'note': 'Over quota'},
            format='json',
        )
        self.assertEqual(blocked_confirm.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('quota', str(blocked_confirm.data).lower())
        self.assertEqual(
            SupervisionAssignment.objects.filter(faculty=self.f2, is_active=True).count(),
            1,
        )

    def test_department_isolation_for_coordinator_approval_and_rejection(self):
        team = self._create_formed_team(self.s1, self.s2, name='CSE Cohort')
        proj = Project.objects.create(
            team=team,
            department='CSE',
            academic_term=self.term,
            title='CSE Isolated Project',
            problem_summary='Details',
            project_type=Project.Type.THESIS,
            status=Project.Status.SUPERVISION_PENDING,
        )
        req = SupervisionRequest.objects.create(
            project=proj,
            faculty=self.f1,
            requested_by=self.s1_user,
            status=SupervisionRequest.Status.FACULTY_ACCEPTED,
        )

        # EEE coordinator cannot see CSE request in queue or confirm/reject it
        self.client.force_authenticate(user=self.eee_coord)
        eee_queue = self.client.get(self.coord_pending_url)
        self.assertEqual(eee_queue.status_code, status.HTTP_200_OK)
        self.assertEqual(len(eee_queue.data['pending_assignments']), 0)

        cross_confirm = self.client.post(
            reverse('coordinator-supervision-confirm', args=[req.id]),
            {'note': 'Cross-dept'},
            format='json',
        )
        self.assertEqual(cross_confirm.status_code, status.HTTP_403_FORBIDDEN)

        cross_reject = self.client.post(
            reverse('coordinator-supervision-reject', args=[req.id]),
            {'note': 'Cross-dept'},
            format='json',
        )
        self.assertEqual(cross_reject.status_code, status.HTTP_403_FORBIDDEN)

        # Empty note rejected on CSE coordinator reject; non-empty succeeds
        self.client.force_authenticate(user=self.cse_coord)
        blank_reject = self.client.post(
            reverse('coordinator-supervision-reject', args=[req.id]),
            {'note': '   '},
            format='json',
        )
        self.assertEqual(blank_reject.status_code, status.HTTP_400_BAD_REQUEST)

        with self.captureOnCommitCallbacks(execute=True):
            valid_reject = self.client.post(
                reverse('coordinator-supervision-reject', args=[req.id]),
                {'note': 'Faculty overloaded in lab section.'},
                format='json',
            )
        self.assertEqual(valid_reject.status_code, status.HTTP_200_OK)
        self.assertEqual(
            SupervisionRequest.objects.get(pk=req.id).status,
            SupervisionRequest.Status.COORDINATOR_REJECTED,
        )
        self.assertEqual(
            Project.objects.get(pk=proj.id).status,
            Project.Status.TOPIC_PROPOSED,
        )

    def test_state_machine_and_db_constraints(self):
        team = self._create_formed_team(self.s1, self.s2, name='Constraint Checkers')
        proj = Project.objects.create(
            team=team,
            department='CSE',
            academic_term=self.term,
            title='Constraint Test Project',
            problem_summary='Testing transitions',
            project_type=Project.Type.THESIS,
            status=Project.Status.TOPIC_PROPOSED,
        )

        # Invalid jump TOPIC_PROPOSED -> COMPLETED raises ValidationError
        with self.assertRaises(ValidationError):
            transition_project(proj, Project.Status.COMPLETED)

        # Duplicate active project for same team+term blocked by DB UniqueConstraint
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Project.objects.create(
                    team=team,
                    department='CSE',
                    academic_term=self.term,
                    title='Second Concurrent Project',
                    problem_summary='Should fail constraint',
                    project_type=Project.Type.CAPSTONE,
                )

        # Valid chain
        transition_project(proj, Project.Status.SUPERVISION_PENDING)
        transition_project(proj, Project.Status.SUPERVISOR_ASSIGNED)
        transition_project(proj, Project.Status.PROPOSAL_SUBMITTED)
        transition_project(proj, Project.Status.IN_PROGRESS)
        transition_project(proj, Project.Status.FINAL_SUBMITTED)
        transition_project(proj, Project.Status.DEFENSE_SCHEDULED)
        transition_project(proj, Project.Status.DEFENSE_EVALUATION)
        transition_project(proj, Project.Status.COMPLETED)
        self.assertEqual(proj.status, Project.Status.COMPLETED)

        # Completed is terminal
        with self.assertRaises(ValidationError):
            transition_project(proj, Project.Status.IN_PROGRESS)

    def test_withdraw_decline_access_control_and_ranking_counts(self):
        team = self._create_formed_team(self.s1, self.s2, name='Withdraw Cohort')
        self.client.force_authenticate(user=self.s1_user)
        proj_id = self.client.post(
            self.projects_url,
            {
                'title': 'Withdraw & Ranking Project',
                'problem_summary': 'Testing withdraw and decline reversions.',
                'project_type': 'THESIS',
            },
            format='json',
        ).data['project']['id']

        # Unrelated student s4 gets 403 on project detail
        self.client.force_authenticate(user=self.s4_user)
        self.assertEqual(
            self.client.get(reverse('project-detail', args=[proj_id])).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Leader sends request to f1 and withdraws -> reverts SUPERVISION_PENDING -> TOPIC_PROPOSED
        self.client.force_authenticate(user=self.s1_user)
        req_id = self.client.post(
            self.sup_requests_url,
            {'project_id': proj_id, 'faculty_id': self.f1.id, 'pitch_message': 'First'},
            format='json',
        ).data['supervision_request']['id']
        w_resp = self.client.post(
            reverse('supervision-request-withdraw', args=[req_id]),
            {},
            format='json',
        )
        self.assertEqual(w_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            Project.objects.get(pk=proj_id).status,
            Project.Status.TOPIC_PROPOSED,
        )

        # Send to f2 -> f2 declines -> reverts to TOPIC_PROPOSED
        req2_id = self.client.post(
            self.sup_requests_url,
            {'project_id': proj_id, 'faculty_id': self.f2.id, 'pitch_message': 'Second'},
            format='json',
        ).data['supervision_request']['id']
        self.client.force_authenticate(user=self.f2_user)
        dec_resp = self.client.post(
            reverse('supervision-request-respond', args=[req2_id]),
            {'action': 'decline', 'note': 'Outside research area.'},
            format='json',
        )
        self.assertEqual(dec_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            Project.objects.get(pk=proj_id).status,
            Project.Status.TOPIC_PROPOSED,
        )

        # Assign f1 and transition project -> COMPLETED; leaderboard picks it up dynamically
        proj = Project.objects.get(pk=proj_id)
        req3 = SupervisionRequest.objects.create(
            project=proj,
            faculty=self.f1,
            requested_by=self.s1_user,
            status=SupervisionRequest.Status.FACULTY_ACCEPTED,
        )
        proj.status = Project.Status.SUPERVISION_PENDING
        proj.save(update_fields=['status'])
        self.client.force_authenticate(user=self.cse_coord)
        conf_resp = self.client.post(
            reverse('coordinator-supervision-confirm', args=[req3.id]),
            {'note': 'Confirmed'},
            format='json',
        )
        self.assertEqual(conf_resp.status_code, status.HTTP_200_OK)
        proj.refresh_from_db()
        for next_st in (
            Project.Status.PROPOSAL_SUBMITTED,
            Project.Status.IN_PROGRESS,
            Project.Status.FINAL_SUBMITTED,
            Project.Status.DEFENSE_SCHEDULED,
            Project.Status.DEFENSE_EVALUATION,
            Project.Status.COMPLETED,
        ):
            transition_project(proj, next_st)

        rank_resp = self.client.get(reverse('faculty-rankings'))
        self.assertEqual(rank_resp.status_code, status.HTTP_200_OK)
        f1_rank = next(r for r in rank_resp.data['rankings'] if r['id'] == self.f1.id)
        self.assertEqual(f1_rank['completed_projects_count'], 1)
        self.assertGreaterEqual(f1_rank['completed_theses_count'], 1)

    def test_reserved_slot_math_faculty_supervisions_and_student_directory_team_status(self):
        # f2 has max_supervision_quota=1
        team_a = self._create_formed_team(self.s1, self.s2, name='Reserve Alpha')
        team_b = self._create_formed_team(self.s4, self.s5, name='Reserve Beta')

        proj_a = Project.objects.create(
            team=team_a,
            department='CSE',
            academic_term=self.term,
            title='Project Reserve A',
            problem_summary='Reserve slot math A',
            project_type=Project.Type.THESIS,
            status=Project.Status.SUPERVISION_PENDING,
        )
        proj_b = Project.objects.create(
            team=team_b,
            department='CSE',
            academic_term=self.term,
            title='Project Reserve B',
            problem_summary='Reserve slot math B',
            project_type=Project.Type.THESIS,
            status=Project.Status.SUPERVISION_PENDING,
        )

        req_a = SupervisionRequest.objects.create(
            project=proj_a,
            faculty=self.f2,
            requested_by=self.s1_user,
            status=SupervisionRequest.Status.PENDING_FACULTY,
        )
        req_b = SupervisionRequest.objects.create(
            project=proj_b,
            faculty=self.f2,
            requested_by=self.s4_user,
            status=SupervisionRequest.Status.PENDING_FACULTY,
        )

        # Faculty f2 accepts req_a -> consumes 1 reserved slot immediately (used=1, avail=0)
        self.client.force_authenticate(user=self.f2_user)
        acc_a = self.client.post(
            reverse('supervision-request-respond', args=[req_a.id]),
            {'action': 'accept', 'note': 'Slot reserved'},
            format='json',
        )
        self.assertEqual(acc_a.status_code, status.HTTP_200_OK)
        self.assertEqual(acc_a.data['quota']['confirmed_load'], 0)
        self.assertEqual(acc_a.data['quota']['reserved_load'], 1)
        self.assertEqual(acc_a.data['quota']['used_slots'], 1)
        self.assertEqual(acc_a.data['quota']['available_slots'], 0)

        # Faculty f2 CANNOT accept req_b while reserved slot fills max_supervision_quota=1
        blocked_b = self.client.post(
            reverse('supervision-request-respond', args=[req_b.id]),
            {'action': 'accept', 'note': 'Double book attempt'},
            format='json',
        )
        self.assertEqual(blocked_b.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('quota', str(blocked_b.data).lower())

        # /api/faculty/my-supervisions/ shows PENDING_COORDINATOR project & reserved load
        my_sups = self.client.get(reverse('faculty-my-supervisions')).data
        self.assertEqual(my_sups['quota']['reserved_load'], 1)
        self.assertEqual(len(my_sups['supervised_projects']), 1)
        self.assertEqual(
            my_sups['supervised_projects'][0]['supervision_state'],
            'PENDING_COORDINATOR',
        )

        # Student /api/projects/my/ reflects PENDING_COORDINATOR & live supervisor quota
        self.client.force_authenticate(user=self.s1_user)
        s1_proj = self.client.get(self.my_project_url).data['project']
        self.assertEqual(s1_proj['supervision_state'], 'PENDING_COORDINATOR')
        self.assertEqual(s1_proj['supervisor']['id'], self.f2.id)
        self.assertEqual(s1_proj['supervisor']['reserved_load'], 1)
        self.assertEqual(s1_proj['supervisor']['available_slots'], 0)

        # Coordinator confirms req_a -> reserved converts cleanly to confirmed
        self.client.force_authenticate(user=self.cse_coord)
        conf_a = self.client.post(
            reverse('coordinator-supervision-confirm', args=[req_a.id]),
            {'note': 'Confirmed'},
            format='json',
        )
        self.assertEqual(conf_a.status_code, status.HTTP_200_OK)

        self.client.force_authenticate(user=self.f2_user)
        my_sups_after = self.client.get(reverse('faculty-my-supervisions')).data
        self.assertEqual(my_sups_after['quota']['confirmed_load'], 1)
        self.assertEqual(my_sups_after['quota']['reserved_load'], 0)
        self.assertEqual(my_sups_after['quota']['used_slots'], 1)
        self.assertEqual(
            my_sups_after['supervised_projects'][0]['supervision_state'],
            'CONFIRMED',
        )

        # Student Directory & Detail include current_team & team_status filter & pending_invitation
        self.client.force_authenticate(user=self.s1_user)
        in_team_res = self.client.get(reverse('student-list'), {'team_status': 'in_team'}).data
        avail_res = self.client.get(reverse('student-list'), {'team_status': 'available'}).data
        self.assertEqual(
            {item['id'] for item in in_team_res['students']},
            {self.s1.id, self.s2.id, self.s4.id, self.s5.id},
        )
        self.assertEqual(
            [item['id'] for item in avail_res['students']],
            [self.s3.id],
        )
        s1_entry = next(item for item in in_team_res['students'] if item['id'] == self.s1.id)
        self.assertEqual(s1_entry['current_team']['name'], 'Reserve Alpha')
        self.assertEqual(s1_entry['current_team']['status'], TeamStatus.FORMED)
        self.assertEqual(s1_entry['current_team']['role'], MembershipRole.LEADER)
        self.assertEqual(s1_entry['current_team']['member_count'], 2)
        self.assertEqual(s1_entry['current_team']['max_members'], 4)

        s3_entry = avail_res['students'][0]
        self.assertIsNone(s3_entry['current_team'])

        # Test direct profile invite state on /api/students/:id/ (using a separate unlocked FORMED/DRAFT leader -> s3)
        unlocked_team = Team.objects.create(
            name='Invite Ready Squad',
            department='CSE',
            leader=self.s3,
            status=TeamStatus.DRAFT,
        )
        TeamMembership.objects.create(
            team=unlocked_team,
            student=self.s3,
            role=MembershipRole.LEADER,
            is_active=True,
        )
        avail_user = User.objects.create_user(
            email='solo@uni.edu',
            password='Password!123',
            first_name='Solo',
            last_name='Student',
            role=UserRole.STUDENT,
        )
        solo_profile = StudentProfile.objects.create(
            user=avail_user,
            student_id='CS-9999',
            department='CSE',
            batch_or_semester='9th',
        )
        self.client.force_authenticate(user=self.s3_user)
        inv = self.client.post(
            reverse('team-invitation-list-create'),
            {'invitee_id': solo_profile.id, 'message': 'Join us!'},
            format='json',
        )
        self.assertEqual(inv.status_code, status.HTTP_201_CREATED)
        solo_detail = self.client.get(reverse('student-detail', args=[solo_profile.id])).data['student']
        self.assertIsNone(solo_detail['current_team'])
        self.assertEqual(solo_detail['pending_invitation']['id'], inv.data['invitation']['id'])

    def test_faculty_self_confirm_admin_approval_queue_and_admin_notifications(self):
        from apps.accounts.models import NotificationType

        admin_user = User.objects.create_user(
            email='platform.admin@uni.edu',
            password='Password!123',
            first_name='Main',
            last_name='Admin',
            role=UserRole.ADMIN,
        )

        # Case 1: Faculty self-confirms directly from PENDING_FACULTY -> SUPERVISOR_ASSIGNED
        team_a = self._create_formed_team(self.s1, self.s2, name='Direct Confirm Squad')
        proj_a = Project.objects.create(
            team=team_a,
            department='CSE',
            academic_term=self.term,
            title='Self-Confirmed Research Thesis',
            problem_summary='Direct faculty self-confirmation.',
            project_type=Project.Type.THESIS,
            status=Project.Status.SUPERVISION_PENDING,
        )
        req_direct = SupervisionRequest.objects.create(
            project=proj_a,
            faculty=self.f1,
            requested_by=self.s1_user,
            status=SupervisionRequest.Status.PENDING_FACULTY,
        )
        req_competing = SupervisionRequest.objects.create(
            project=proj_a,
            faculty=self.f2,
            requested_by=self.s1_user,
            status=SupervisionRequest.Status.PENDING_FACULTY,
        )

        self.client.force_authenticate(user=self.f1_user)
        with self.captureOnCommitCallbacks(execute=True):
            direct_resp = self.client.post(
                reverse('supervision-request-respond', args=[req_direct.id]),
                {'action': 'accept', 'self_confirm': True, 'note': 'Direct lab slot.'},
                format='json',
            )
        self.assertEqual(direct_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            direct_resp.data['supervision_request']['status'],
            SupervisionRequest.Status.COORDINATOR_CONFIRMED,
        )
        self.assertEqual(
            direct_resp.data['project']['status'],
            Project.Status.SUPERVISOR_ASSIGNED,
        )
        self.assertEqual(
            direct_resp.data['project']['supervision_state'],
            'CONFIRMED',
        )
        self.assertEqual(direct_resp.data['quota']['confirmed_load'], 1)
        self.assertEqual(
            SupervisionRequest.objects.get(pk=req_competing.id).status,
            SupervisionRequest.Status.EXPIRED,
        )
        self.assertEqual(
            SupervisionAssignment.objects.get(project=proj_a, is_active=True).confirmed_by_id,
            self.f1_user.id,
        )

        self.client.force_authenticate(user=self.s1_user)
        s1_notifs = self.client.get(reverse('notification-list')).data['notifications']
        self.assertTrue(
            any(n['notification_type'] == NotificationType.SUPERVISION_CONFIRMED for n in s1_notifs)
        )

        # Case 2: Faculty accepts via wait-approval -> Admin receives notification + sees queue across depts -> Admin confirms
        eee_user1 = User.objects.create_user(
            email='eee.leader@uni.edu',
            password='Password!123',
            first_name='Nabil',
            last_name='EEE',
            role=UserRole.STUDENT,
        )
        eee_s1 = StudentProfile.objects.create(
            user=eee_user1,
            student_id='EEE-101',
            department='EEE',
            batch_or_semester='9th',
        )
        eee_team = Team.objects.create(
            name='EEE Power Cohort',
            department='EEE',
            leader=eee_s1,
            status=TeamStatus.FORMED,
        )
        TeamMembership.objects.create(
            team=eee_team,
            student=eee_s1,
            role=MembershipRole.LEADER,
            is_active=True,
        )
        proj_eee = Project.objects.create(
            team=eee_team,
            department='EEE',
            academic_term=self.term,
            title='Smart Grid Fault Isolation',
            problem_summary='Cross-department Admin approval verification.',
            project_type=Project.Type.THESIS,
            status=Project.Status.SUPERVISION_PENDING,
        )
        req_wait = SupervisionRequest.objects.create(
            project=proj_eee,
            faculty=self.f1,
            requested_by=eee_user1,
            status=SupervisionRequest.Status.PENDING_FACULTY,
        )

        self.client.force_authenticate(user=self.f1_user)
        with self.captureOnCommitCallbacks(execute=True):
            wait_resp = self.client.post(
                reverse('supervision-request-respond', args=[req_wait.id]),
                {'action': 'accept', 'self_confirm': False, 'note': 'Awaiting approval.'},
                format='json',
            )
        self.assertEqual(wait_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            wait_resp.data['supervision_request']['status'],
            SupervisionRequest.Status.FACULTY_ACCEPTED,
        )

        # Admin receives live notification linking to /dashboard/admin?tab=approvals & sees request across departments
        self.client.force_authenticate(user=admin_user)
        admin_notifs = self.client.get(reverse('notification-list')).data
        self.assertEqual(admin_notifs['unread_count'], 1)
        self.assertEqual(
            admin_notifs['notifications'][0]['notification_type'],
            NotificationType.SUPERVISION_FACULTY_ACCEPTED,
        )
        self.assertEqual(
            admin_notifs['notifications'][0]['link'],
            '/dashboard/admin?tab=approvals',
        )

        admin_queue = self.client.get(self.coord_pending_url).data
        self.assertIsNone(admin_queue['authorized_department'])
        self.assertEqual(len(admin_queue['pending_assignments']), 1)
        self.assertEqual(admin_queue['pending_assignments'][0]['id'], req_wait.id)

        # Case 2b: Admin confirms cross-department supervision request cleanly
        with self.captureOnCommitCallbacks(execute=True):
            admin_conf = self.client.post(
                reverse('coordinator-supervision-confirm', args=[req_wait.id]),
                {'note': 'Approved by Platform Admin'},
                format='json',
            )
        self.assertEqual(admin_conf.status_code, status.HTTP_200_OK)
        self.assertEqual(
            admin_conf.data['project']['status'],
            Project.Status.SUPERVISOR_ASSIGNED,
        )
        self.assertEqual(
            admin_conf.data['assignment']['confirmed_by_name'],
            'Main Admin',
        )

        # Case 3: Faculty directly confirms an existing FACULTY_ACCEPTED request via /api/faculty/supervision-requests/:id/confirm/
        team_b = self._create_formed_team(self.s4, self.s5, name='Later Self Confirm Squad')
        proj_b = Project.objects.create(
            team=team_b,
            department='CSE',
            academic_term=self.term,
            title='Later Confirmed Project',
            problem_summary='Confirming existing FACULTY_ACCEPTED slot.',
            project_type=Project.Type.CAPSTONE,
            status=Project.Status.SUPERVISION_PENDING,
        )
        req_accepted = SupervisionRequest.objects.create(
            project=proj_b,
            faculty=self.f2,
            requested_by=self.s4_user,
            status=SupervisionRequest.Status.FACULTY_ACCEPTED,
        )
        self.client.force_authenticate(user=self.f2_user)
        with self.captureOnCommitCallbacks(execute=True):
            later_conf = self.client.post(
                reverse('faculty-supervision-confirm', args=[req_accepted.id]),
                {'note': 'Self-confirmed now'},
                format='json',
            )
        self.assertEqual(later_conf.status_code, status.HTTP_200_OK)
        self.assertEqual(
            later_conf.data['project']['supervision_state'],
            'CONFIRMED',
        )
        self.assertEqual(later_conf.data['quota']['confirmed_load'], 1)
        self.assertEqual(later_conf.data['quota']['reserved_load'], 0)

    def test_leader_can_edit_proposed_project_and_blocks_invalid_cases(self):
        self._create_formed_team(self.s1, self.s3, name='Proposal Edit Team')
        self.client.force_authenticate(user=self.s1_user)
        create_resp = self.client.post(
            self.projects_url,
            {
                'title': 'Initial Capstone Draft',
                'problem_summary': 'Initial summary text.',
                'keywords': ['Draft'],
                'project_type': 'CAPSTONE',
            },
            format='json',
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        project_id = create_resp.data['project']['id']
        detail_url = reverse('project-detail', args=[project_id])

        # Non-leader cannot PATCH
        self.client.force_authenticate(user=self.s3_user)
        non_leader_patch = self.client.patch(
            detail_url,
            {'title': 'Hijack Title'},
            format='json',
        )
        self.assertEqual(non_leader_patch.status_code, status.HTTP_403_FORBIDDEN)

        # Leader cannot switch CAPSTONE -> THESIS while 7th-semester member is present
        self.client.force_authenticate(user=self.s1_user)
        bad_thesis_patch = self.client.patch(
            detail_url,
            {'project_type': 'THESIS'},
            format='json',
        )
        self.assertEqual(bad_thesis_patch.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('Charlie Seventh', str(bad_thesis_patch.data))

        # Send a supervision request so we also verify pending faculty receives update alert
        req_resp = self.client.post(
            self.sup_requests_url,
            {'faculty_id': self.f1.pk, 'pitch_message': 'Please supervise us.'},
            format='json',
        )
        self.assertEqual(req_resp.status_code, status.HTTP_201_CREATED)
        req_id = req_resp.data['supervision_request']['id']

        with self.captureOnCommitCallbacks(execute=True):
            ok_patch = self.client.patch(
                detail_url,
                {
                    'title': 'Refined Capstone Title',
                    'problem_summary': 'Updated problem statement with evaluation scope.',
                    'keywords': ['Edge AI', 'Healthcare', 'PyTorch'],
                },
                format='json',
            )
        self.assertEqual(ok_patch.status_code, status.HTTP_200_OK)
        self.assertEqual(ok_patch.data['project']['title'], 'Refined Capstone Title')
        self.assertEqual(
            ok_patch.data['project']['keywords'],
            ['Edge AI', 'Healthcare', 'PyTorch'],
        )
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.s3_user,
                notification_type=NotificationType.PROJECT_STATUS_UPDATED,
                title__startswith='Project Proposal Updated:',
            ).exists()
        )
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.f1_user,
                notification_type=NotificationType.PROJECT_STATUS_UPDATED,
                title__startswith='Proposal Updated:',
            ).exists()
        )

        # Faculty confirms directly -> post-assignment editing must be blocked with 400
        self.client.force_authenticate(user=self.f1_user)
        accept_resp = self.client.post(
            reverse('supervision-request-respond', args=[req_id]),
            {'action': 'accept', 'self_confirm': True, 'note': 'Confirmed!'},
            format='json',
        )
        self.assertEqual(accept_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            accept_resp.data['project']['status'],
            Project.Status.SUPERVISOR_ASSIGNED,
        )

        self.client.force_authenticate(user=self.s1_user)
        post_assign_patch = self.client.patch(
            detail_url,
            {'title': 'Should Not Edit After Assignment'},
            format='json',
        )
        self.assertEqual(post_assign_patch.status_code, status.HTTP_400_BAD_REQUEST)

    def test_withdraw_proposed_project_releases_quota_unlocks_roster_and_allows_reinit(self):
        self._create_formed_team(self.s1, self.s2, name='Withdraw Reset Team')
        self.client.force_authenticate(user=self.s1_user)
        create_resp = self.client.post(
            self.projects_url,
            {
                'title': 'Proposal To Withdraw',
                'problem_summary': 'Will be withdrawn before coordinator approval.',
                'project_type': 'CAPSTONE',
            },
            format='json',
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        project_id = create_resp.data['project']['id']
        withdraw_url = reverse('project-withdraw', args=[project_id])

        # Submit supervision request and have faculty accept (reserving 1 slot)
        req_resp = self.client.post(
            self.sup_requests_url,
            {'faculty_id': self.f1.pk, 'pitch_message': 'Requesting review.'},
            format='json',
        )
        self.assertEqual(req_resp.status_code, status.HTTP_201_CREATED)
        req_id = req_resp.data['supervision_request']['id']

        self.client.force_authenticate(user=self.f1_user)
        acc_resp = self.client.post(
            reverse('supervision-request-respond', args=[req_id]),
            {'action': 'accept', 'note': 'Reserved slot'},
            format='json',
        )
        self.assertEqual(acc_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(acc_resp.data['quota']['reserved_load'], 1)

        # Team roster is locked while proposal is active
        self.client.force_authenticate(user=self.s2_user)
        locked_leave = self.client.post(reverse('team-leave'), format='json')
        self.assertEqual(locked_leave.status_code, status.HTTP_400_BAD_REQUEST)

        # Non-leader cannot withdraw the project
        non_leader_withdraw = self.client.post(withdraw_url, format='json')
        self.assertEqual(non_leader_withdraw.status_code, status.HTTP_403_FORBIDDEN)

        # Leader withdraws project -> releases faculty slot, notifies s2 & f1, unlocks roster
        self.client.force_authenticate(user=self.s1_user)
        with self.captureOnCommitCallbacks(execute=True):
            withdraw_resp = self.client.post(withdraw_url, format='json')
        self.assertEqual(withdraw_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(withdraw_resp.data['project']['status'], Project.Status.WITHDRAWN)

        sup_req = SupervisionRequest.objects.get(pk=req_id)
        self.assertEqual(sup_req.status, SupervisionRequest.Status.WITHDRAWN)

        # Faculty reserved quota released immediately
        self.client.force_authenticate(user=self.f1_user)
        faculty_state = self.client.get(reverse('faculty-my-supervisions'))
        self.assertEqual(faculty_state.status_code, status.HTTP_200_OK)
        self.assertEqual(faculty_state.data['quota']['reserved_load'], 0)

        # Teammate and faculty notified
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.s2_user,
                notification_type=NotificationType.PROJECT_STATUS_UPDATED,
                title__startswith='Project Proposal Withdrawn:',
            ).exists()
        )
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.f1_user,
                notification_type=NotificationType.PROJECT_STATUS_UPDATED,
                title__startswith='Supervision Request Closed:',
            ).exists()
        )

        # Student my-project returns null + can_initialize=True -> can re-initialize new topic
        self.client.force_authenticate(user=self.s1_user)
        my_after = self.client.get(self.my_project_url)
        self.assertEqual(my_after.status_code, status.HTTP_200_OK)
        self.assertIsNone(my_after.data['project'])
        self.assertTrue(my_after.data['can_initialize'])

        reinit_resp = self.client.post(
            self.projects_url,
            {
                'title': 'Fresh New Thesis Topic',
                'problem_summary': 'Clean topic after withdrawal.',
                'project_type': 'THESIS',
            },
            format='json',
        )
        self.assertEqual(reinit_resp.status_code, status.HTTP_201_CREATED)

        # Now test roster unlock in another fresh team (after withdrawing without reinit)
        team2 = self._create_formed_team(self.s4, self.s5, name='Roster Unlock Team')
        self.client.force_authenticate(user=self.s4_user)
        p2 = self.client.post(
            self.projects_url,
            {
                'title': 'Temporary Proposal',
                'problem_summary': 'Withdraw to unlock.',
                'project_type': 'CAPSTONE',
            },
            format='json',
        )
        self.assertEqual(p2.status_code, status.HTTP_201_CREATED)
        w2 = self.client.post(
            reverse('project-withdraw', args=[p2.data['project']['id']]),
            format='json',
        )
        self.assertEqual(w2.status_code, status.HTTP_200_OK)

        self.client.force_authenticate(user=self.s5_user)
        unlocked_leave = self.client.post(reverse('team-leave'), format='json')
        self.assertEqual(unlocked_leave.status_code, status.HTTP_200_OK)
        team2.refresh_from_db()
        self.assertEqual(team2.status, TeamStatus.DRAFT)
