import tempfile
from datetime import timedelta
from decimal import Decimal

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import (
    CoordinatorProfile,
    Notification,
    NotificationType,
    StudentProfile,
    User,
    UserRole,
)
from apps.teams.models import (
    DepartmentTeamPolicy,
    MembershipRole,
    Team,
    TeamMembership,
    TeamStatus,
)

from .models import (
    AcademicTerm,
    DefensePanelMember,
    DefenseSession,
    MilestoneFeedback,
    MilestoneStageKind,
    MilestoneTemplate,
    Project,
    ProjectMilestone,
    Rubric,
    RubricCriterion,
    SupervisionAssignment,
)


class Build2RubricsRepliesAndDefenseTests(APITestCase):
    def setUp(self):
        self._media_dir = tempfile.TemporaryDirectory()
        self._override = override_settings(MEDIA_ROOT=self._media_dir.name)
        self._override.enable()

        self.term = AcademicTerm.get_active_term() or AcademicTerm.objects.create(
            name='Fall 2026',
            is_active=True,
        )
        DepartmentTeamPolicy.objects.get_or_create(
            department='CSE',
            defaults={
                'min_team_size': 2,
                'max_team_size': 4,
                'require_same_department': True,
                'is_active': True,
            },
        )

        # Team members (Amina = Leader, Bilal = Member)
        self.leader_user = User.objects.create_user(
            email='b2.leader@university.edu',
            password='Password123!',
            first_name='Amina',
            last_name='Rahman',
            role=UserRole.STUDENT,
        )
        self.leader = StudentProfile.objects.create(
            user=self.leader_user,
            student_id='B2-001',
            department='CSE',
            batch_or_semester='9th Semester',
        )

        self.member_user = User.objects.create_user(
            email='b2.member@university.edu',
            password='Password123!',
            first_name='Bilal',
            last_name='Karim',
            role=UserRole.STUDENT,
        )
        self.member = StudentProfile.objects.create(
            user=self.member_user,
            student_id='B2-002',
            department='CSE',
            batch_or_semester='9th Semester',
        )

        self.other_student_user = User.objects.create_user(
            email='b2.outsider@university.edu',
            password='Password123!',
            first_name='Outsider',
            last_name='Student',
            role=UserRole.STUDENT,
        )
        StudentProfile.objects.create(
            user=self.other_student_user,
            student_id='B2-099',
            department='CSE',
            batch_or_semester='9th Semester',
        )

        # Supervisor + Panel Evaluators (1 DEFENSE_PANEL chair, 1 FACULTY member, 1 unassigned DEFENSE_PANEL)
        self.supervisor_user = User.objects.create_user(
            email='b2.supervisor@university.edu',
            password='Password123!',
            first_name='Radia',
            last_name='Sultana',
            role=UserRole.FACULTY,
        )
        self.supervisor = self.supervisor_user.faculty_profile
        self.supervisor.department = 'CSE'
        self.supervisor.completed_theses_count = 1
        self.supervisor.save()

        self.panel_chair_user = User.objects.create_user(
            email='b2.chair@university.edu',
            password='Password123!',
            first_name='Kamrul',
            last_name='Chair',
            role=UserRole.DEFENSE_PANEL,
        )
        self.panel_faculty_user = User.objects.create_user(
            email='b2.panelfac@university.edu',
            password='Password123!',
            first_name='Elena',
            last_name='Vance',
            role=UserRole.FACULTY,
        )
        self.panel_fac = self.panel_faculty_user.faculty_profile
        self.panel_fac.department = 'CSE'
        self.panel_fac.save()

        self.unassigned_panel_user = User.objects.create_user(
            email='b2.otherpanel@university.edu',
            password='Password123!',
            first_name='Unassigned',
            last_name='Panel',
            role=UserRole.DEFENSE_PANEL,
        )

        # Coordinators (CSE & EEE) + Admin
        self.cse_coord_user = User.objects.create_user(
            email='b2.coord.cse@university.edu',
            password='Password123!',
            first_name='Imran',
            last_name='CSE',
            role=UserRole.COORDINATOR,
        )
        CoordinatorProfile.objects.update_or_create(
            user=self.cse_coord_user,
            defaults={'department': 'CSE'},
        )

        self.eee_coord_user = User.objects.create_user(
            email='b2.coord.eee@university.edu',
            password='Password123!',
            first_name='Farah',
            last_name='EEE',
            role=UserRole.COORDINATOR,
        )
        CoordinatorProfile.objects.update_or_create(
            user=self.eee_coord_user,
            defaults={'department': 'EEE'},
        )

        self.admin_user = User.objects.create_user(
            email='b2.admin@university.edu',
            password='Password123!',
            first_name='Main',
            last_name='Admin',
            role=UserRole.ADMIN,
        )

        # Team + Project + Active Supervisor + Milestones
        self.team = Team.objects.create(
            name='Build2 Research Group',
            department='CSE',
            leader=self.leader,
            status=TeamStatus.FORMED,
        )
        TeamMembership.objects.create(
            team=self.team,
            student=self.leader,
            role=MembershipRole.LEADER,
            is_active=True,
        )
        TeamMembership.objects.create(
            team=self.team,
            student=self.member,
            role=MembershipRole.MEMBER,
            is_active=True,
        )

        self.project = Project.objects.create(
            team=self.team,
            department='CSE',
            academic_term=self.term,
            title='Zero-Knowledge Academic Credential Verifier',
            problem_summary='Privacy-preserving diploma and thesis provenance proofs.',
            project_type=Project.Type.THESIS,
            status=Project.Status.IN_PROGRESS,
        )
        SupervisionAssignment.objects.create(
            project=self.project,
            faculty=self.supervisor,
            confirmed_by=self.cse_coord_user,
            is_active=True,
        )

        self.tpl_proposal = MilestoneTemplate.objects.create(
            department='CSE',
            academic_term=self.term,
            title='Proposal & Design',
            order=1,
            stage_kind=MilestoneStageKind.PROPOSAL,
            weight_percentage=Decimal('20.00'),
        )
        self.tpl_final = MilestoneTemplate.objects.create(
            department='CSE',
            academic_term=self.term,
            title='Final Thesis',
            order=2,
            stage_kind=MilestoneStageKind.FINAL,
            weight_percentage=Decimal('40.00'),
        )

        self.ms_proposal = ProjectMilestone.objects.create(
            project=self.project,
            template=self.tpl_proposal,
            title='Proposal & Design',
            order=1,
            stage_kind=MilestoneStageKind.PROPOSAL,
            weight_percentage=Decimal('20.00'),
            status=ProjectMilestone.Status.APPROVED,
        )
        self.ms_final = ProjectMilestone.objects.create(
            project=self.project,
            template=self.tpl_final,
            title='Final Thesis',
            order=2,
            stage_kind=MilestoneStageKind.FINAL,
            weight_percentage=Decimal('40.00'),
            status=ProjectMilestone.Status.NOT_STARTED,
        )

    def tearDown(self):
        self._override.disable()
        self._media_dir.cleanup()
        super().tearDown()

    def test_inline_feedback_replies_and_permissions(self):
        # Supervisor posts comment on Proposal milestone
        self.client.force_authenticate(user=self.supervisor_user)
        with self.captureOnCommitCallbacks(execute=True):
            comment_resp = self.client.post(
                reverse('project-milestone-review', args=[self.project.id, self.ms_proposal.id]),
                {
                    'action': MilestoneFeedback.Action.COMMENT,
                    'comment': 'Clarify verification latency target in Section 4.',
                },
                format='json',
            )
        self.assertEqual(comment_resp.status_code, status.HTTP_200_OK)
        parent_comment_id = comment_resp.data['milestone']['feedback_entries'][0]['id']

        reply_url = reverse(
            'project-milestone-feedback-reply',
            args=[self.project.id, self.ms_proposal.id],
        )

        # Student replies inline to supervisor comment -> 201 & notifies supervisor
        self.client.force_authenticate(user=self.leader_user)
        with self.captureOnCommitCallbacks(execute=True):
            reply_resp = self.client.post(
                reply_url,
                {
                    'parent_id': parent_comment_id,
                    'comment': 'Updated target is under 45ms per proof.',
                },
                format='json',
            )
        self.assertEqual(reply_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(reply_resp.data['reply']['action'], MilestoneFeedback.Action.REPLY)
        self.assertEqual(reply_resp.data['reply']['parent_id'], parent_comment_id)

        # Check nested reply is returned cleanly inside milestone GET response
        ms_list = self.client.get(reverse('project-milestones', args=[self.project.id])).data['milestones']
        prop = next(m for m in ms_list if m['id'] == self.ms_proposal.id)
        self.assertEqual(len(prop['feedback_entries']), 1)
        self.assertEqual(len(prop['feedback_entries'][0]['replies']), 1)
        self.assertEqual(
            prop['feedback_entries'][0]['replies'][0]['comment'],
            'Updated target is under 45ms per proof.',
        )

        # Supervisor received live notification pointing to /projects/:id/submissions
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.supervisor_user,
                notification_type=NotificationType.MILESTONE_FEEDBACK_REPLY,
                link=f'/projects/{self.project.id}/submissions',
            ).exists()
        )

        # Student attempting APPROVE/REQUEST_REVISION via /review/ -> 403
        bad_approve = self.client.post(
            reverse('project-milestone-review', args=[self.project.id, self.ms_proposal.id]),
            {'action': MilestoneFeedback.Action.APPROVE, 'comment': 'Self approve'},
            format='json',
        )
        self.assertEqual(bad_approve.status_code, status.HTTP_403_FORBIDDEN)

        # Outsider student replying to another team's milestone -> 403
        self.client.force_authenticate(user=self.other_student_user)
        outsider_reply = self.client.post(
            reply_url,
            {'parent_id': parent_comment_id, 'comment': 'Unauthorized'},
            format='json',
        )
        self.assertEqual(outsider_reply.status_code, status.HTTP_403_FORBIDDEN)

    def test_rubric_weight_validation_and_department_scope(self):
        rubrics_url = reverse('rubric-list-create')
        self.client.force_authenticate(user=self.cse_coord_user)

        # Reject criteria weights != 100%
        bad_weight = self.client.post(
            rubrics_url,
            {
                'department': 'CSE',
                'academic_term_id': self.term.id,
                'name': 'Bad Rubric',
                'rubric_type': Rubric.RubricType.MILESTONE,
                'criteria': [
                    {
                        'title': 'Part A',
                        'weight_percentage': '40.00',
                        'max_score': '10.00',
                        'scoring_scope': RubricCriterion.ScoringScope.TEAM,
                    },
                    {
                        'title': 'Part B',
                        'weight_percentage': '40.00',
                        'max_score': '10.00',
                        'scoring_scope': RubricCriterion.ScoringScope.INDIVIDUAL,
                    },
                ],
            },
            format='json',
        )
        self.assertEqual(bad_weight.status_code, status.HTTP_400_BAD_REQUEST)

        # Cross-department creation blocked for coordinator -> 403
        cross_dept = self.client.post(
            rubrics_url,
            {
                'department': 'EEE',
                'academic_term_id': self.term.id,
                'name': 'Cross Dept Rubric',
                'rubric_type': Rubric.RubricType.MILESTONE,
                'criteria': [
                    {
                        'title': 'All',
                        'weight_percentage': '100.00',
                        'max_score': '10.00',
                        'scoring_scope': RubricCriterion.ScoringScope.TEAM,
                    },
                ],
            },
            format='json',
        )
        self.assertEqual(cross_dept.status_code, status.HTTP_403_FORBIDDEN)

        # Valid 100.00% rubric succeeds -> 201
        good_resp = self.client.post(
            rubrics_url,
            {
                'department': 'CSE',
                'academic_term_id': self.term.id,
                'name': 'Valid CSE Milestone Rubric',
                'rubric_type': Rubric.RubricType.MILESTONE,
                'criteria': [
                    {
                        'title': 'Architecture Quality',
                        'weight_percentage': '70.00',
                        'max_score': '10.00',
                        'scoring_scope': RubricCriterion.ScoringScope.TEAM,
                    },
                    {
                        'title': 'Individual Defense of Section',
                        'weight_percentage': '30.00',
                        'max_score': '10.00',
                        'scoring_scope': RubricCriterion.ScoringScope.INDIVIDUAL,
                    },
                ],
            },
            format='json',
        )
        self.assertEqual(good_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(len(good_resp.data['rubric']['criteria']), 2)

    def test_full_grading_defense_scheduling_multi_panel_and_leaderboard(self):
        # Create Milestone Rubric (70% Team, 30% Individual) and Final Defense Rubric (60% Team, 40% Individual)
        ms_rubric = Rubric.objects.create(
            department='CSE',
            academic_term=self.term,
            name='CSE Proposal Rubric',
            rubric_type=Rubric.RubricType.MILESTONE,
            is_active=True,
        )
        ms_c1 = RubricCriterion.objects.create(
            rubric=ms_rubric,
            title='Team Methodology',
            weight_percentage=Decimal('70.00'),
            max_score=Decimal('10.00'),
            scoring_scope=RubricCriterion.ScoringScope.TEAM,
            order=1,
        )
        ms_c2 = RubricCriterion.objects.create(
            rubric=ms_rubric,
            title='Individual Clarity',
            weight_percentage=Decimal('30.00'),
            max_score=Decimal('10.00'),
            scoring_scope=RubricCriterion.ScoringScope.INDIVIDUAL,
            order=2,
        )

        def_rubric = Rubric.objects.create(
            department='CSE',
            academic_term=self.term,
            name='CSE Final Defense Rubric',
            rubric_type=Rubric.RubricType.FINAL_DEFENSE,
            is_active=True,
        )
        def_c1 = RubricCriterion.objects.create(
            rubric=def_rubric,
            title='System Implementation & Demo',
            weight_percentage=Decimal('60.00'),
            max_score=Decimal('10.00'),
            scoring_scope=RubricCriterion.ScoringScope.TEAM,
            order=1,
        )
        def_c2 = RubricCriterion.objects.create(
            rubric=def_rubric,
            title='Individual Q&A Mastery',
            weight_percentage=Decimal('40.00'),
            max_score=Decimal('10.00'),
            scoring_scope=RubricCriterion.ScoringScope.INDIVIDUAL,
            order=2,
        )

        # 1. Supervisor grades Proposal milestone (20% project weight)
        # Team score = 8/10 -> 56.00; Leader = 9/10 -> 27.00 => 83.00%
        # Member = 7/10 -> 21.00 => 77.00%
        self.client.force_authenticate(user=self.supervisor_user)
        with self.captureOnCommitCallbacks(execute=True):
            ms_grade_resp = self.client.post(
                reverse(
                    'project-milestone-evaluate',
                    args=[self.project.id, self.ms_proposal.id],
                ),
                {
                    'rubric_id': ms_rubric.id,
                    'overall_comments': 'Strong technical design.',
                    'scores': [
                        {'criterion_id': ms_c1.id, 'student_id': None, 'score': '8.00'},
                        {
                            'criterion_id': ms_c2.id,
                            'student_id': self.leader_user.id,
                            'score': '9.00',
                        },
                        {
                            'criterion_id': ms_c2.id,
                            'student_id': self.member_user.id,
                            'score': '7.00',
                        },
                    ],
                },
                format='json',
            )
        self.assertEqual(ms_grade_resp.status_code, status.HTTP_200_OK)
        pcts = ms_grade_resp.data['evaluation']['student_percentages']
        self.assertEqual(pcts[str(self.leader_user.id)], '83.00')
        self.assertEqual(pcts[str(self.member_user.id)], '77.00')

        # 2. Coordinator cannot schedule defense while project is still IN_PROGRESS -> 400
        defenses_url = reverse('defense-list-create')
        self.client.force_authenticate(user=self.cse_coord_user)
        not_ready_resp = self.client.post(
            defenses_url,
            {
                'project_id': self.project.id,
                'rubric_id': def_rubric.id,
                'scheduled_at': (timezone.now() + timedelta(days=3)).isoformat(),
                'location_or_link': 'Room 402',
                'defense_weight_percentage': '40.00',
                'panel_members': [
                    {'evaluator_id': self.panel_chair_user.id, 'panel_role': 'CHAIR'},
                ],
            },
            format='json',
        )
        self.assertEqual(not_ready_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # 3. Student submits Final Thesis deliverable -> transitions IN_PROGRESS -> FINAL_SUBMITTED
        self.client.force_authenticate(user=self.leader_user)
        with self.captureOnCommitCallbacks(execute=True):
            final_upload = self.client.post(
                reverse(
                    'project-milestone-submit',
                    args=[self.project.id, self.ms_final.id],
                ),
                {
                    'file': SimpleUploadedFile(
                        'final_zk_thesis.pdf',
                        b'%PDF-1.4 final defense payload',
                        content_type='application/pdf',
                    ),
                    'change_notes': 'Final thesis submission for panel.',
                },
                format='multipart',
            )
        self.assertEqual(final_upload.status_code, status.HTTP_201_CREATED)
        self.assertEqual(final_upload.data['project']['status'], Project.Status.FINAL_SUBMITTED)
        final_doc_id = final_upload.data['version']['id']

        # EEE Coordinator blocked from scheduling CSE defense -> 403
        self.client.force_authenticate(user=self.eee_coord_user)
        eee_sched = self.client.post(
            defenses_url,
            {
                'project_id': self.project.id,
                'rubric_id': def_rubric.id,
                'scheduled_at': (timezone.now() + timedelta(days=3)).isoformat(),
                'location_or_link': 'Room 402',
                'defense_weight_percentage': '40.00',
                'panel_members': [
                    {'evaluator_id': self.panel_chair_user.id, 'panel_role': 'CHAIR'},
                ],
            },
            format='json',
        )
        self.assertEqual(eee_sched.status_code, status.HTTP_403_FORBIDDEN)

        # 4. CSE Coordinator schedules defense with Chair + Faculty panelist -> FINAL_SUBMITTED -> DEFENSE_SCHEDULED
        self.client.force_authenticate(user=self.cse_coord_user)
        with self.captureOnCommitCallbacks(execute=True):
            sched_resp = self.client.post(
                defenses_url,
                {
                    'project_id': self.project.id,
                    'rubric_id': def_rubric.id,
                    'scheduled_at': (timezone.now() + timedelta(days=3)).isoformat(),
                    'location_or_link': 'Auditorium B / https://meet.example.edu/def1',
                    'defense_weight_percentage': '40.00',
                    'panel_members': [
                        {'evaluator_id': self.panel_chair_user.id, 'panel_role': 'CHAIR'},
                        {'evaluator_id': self.panel_faculty_user.id, 'panel_role': 'MEMBER'},
                    ],
                },
                format='json',
            )
        self.assertEqual(sched_resp.status_code, status.HTTP_201_CREATED)
        defense_id = sched_resp.data['defense']['id']
        self.assertEqual(sched_resp.data['defense']['project']['status'], Project.Status.DEFENSE_SCHEDULED)

        # Team, Supervisor, and Panelists received DEFENSE_SCHEDULED notifications
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.panel_chair_user,
                notification_type=NotificationType.DEFENSE_SCHEDULED,
                link=f'/defenses/{defense_id}/evaluate',
            ).exists()
        )
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.leader_user,
                notification_type=NotificationType.DEFENSE_SCHEDULED,
                link='/defense-schedule',
            ).exists()
        )

        # 5. Document download permissions for Defense Panelists
        dl_url = reverse('document-version-download', args=[final_doc_id])
        self.client.force_authenticate(user=self.unassigned_panel_user)
        self.assertEqual(self.client.get(dl_url).status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.panel_chair_user)
        chair_dl = self.client.get(dl_url)
        try:
            self.assertEqual(chair_dl.status_code, status.HTTP_200_OK)
            self.assertEqual(b''.join(chair_dl.streaming_content), b'%PDF-1.4 final defense payload')
        finally:
            for fh in getattr(chair_dl, 'file_to_close', ()):
                fh.close()

        # 6. Multi-panelist evaluations & averaging
        # Panel Chair scores: Team=9 (54.00) + Leader=9 (36.00) = 90.00%, Member=8 (32.00) = 86.00%
        eval_url = reverse('defense-evaluate', args=[defense_id])
        with self.captureOnCommitCallbacks(execute=True):
            ev1 = self.client.post(
                eval_url,
                {
                    'overall_comments': 'Strong cryptography.',
                    'scores': [
                        {'criterion_id': def_c1.id, 'student_id': None, 'score': '9.00'},
                        {
                            'criterion_id': def_c2.id,
                            'student_id': self.leader_user.id,
                            'score': '9.00',
                        },
                        {
                            'criterion_id': def_c2.id,
                            'student_id': self.member_user.id,
                            'score': '8.00',
                        },
                    ],
                },
                format='json',
            )
        self.assertEqual(ev1.status_code, status.HTTP_200_OK)
        self.assertEqual(ev1.data['defense']['status'], DefenseSession.Status.IN_EVALUATION)
        self.assertEqual(ev1.data['defense']['project']['status'], Project.Status.DEFENSE_EVALUATION)

        # Second panelist (Faculty Member) scores: Team=8 (48.00) + Leader=9 (36.00) = 84.00%, Member=7 (28.00) = 76.00%
        # Average Defense Score: Leader = (90+84)/2 = 87.00%, Member = (86+76)/2 = 81.00%
        self.client.force_authenticate(user=self.panel_faculty_user)
        with self.captureOnCommitCallbacks(execute=True):
            ev2 = self.client.post(
                eval_url,
                {
                    'overall_comments': 'Clear live demo.',
                    'scores': [
                        {'criterion_id': def_c1.id, 'student_id': None, 'score': '8.00'},
                        {
                            'criterion_id': def_c2.id,
                            'student_id': self.leader_user.id,
                            'score': '9.00',
                        },
                        {
                            'criterion_id': def_c2.id,
                            'student_id': self.member_user.id,
                            'score': '7.00',
                        },
                    ],
                },
                format='json',
            )
        self.assertEqual(ev2.status_code, status.HTTP_200_OK)

        # Unassigned panelist cannot finalize -> 403
        finalize_url = reverse('defense-finalize', args=[defense_id])
        self.client.force_authenticate(user=self.unassigned_panel_user)
        self.assertEqual(self.client.post(finalize_url).status_code, status.HTTP_403_FORBIDDEN)

        # 7. Baseline leaderboard count before finalizing
        rankings_url = reverse('faculty-rankings')
        before_rankings = self.client.get(rankings_url).data['rankings']
        before_row = next(r for r in before_rankings if r['id'] == self.supervisor.id)
        before_completed = before_row['completed_theses_count']

        # 8. Panel Chair finalizes defense -> DEFENSE_EVALUATION -> COMPLETED
        self.client.force_authenticate(user=self.panel_chair_user)
        with self.captureOnCommitCallbacks(execute=True):
            fin_resp = self.client.post(finalize_url)
        self.assertEqual(fin_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(fin_resp.data['defense']['status'], DefenseSession.Status.COMPLETED)
        self.assertEqual(fin_resp.data['project']['status'], Project.Status.COMPLETED)

        # Check semester grade distribution math:
        # Graded Proposal weight = 20, Graded Defense weight = 40 -> denominator = 60
        # Leader: (83.00 * 20 + 87.00 * 40) / 60 = 5140 / 60 = 85.67% -> A+ (4.00)
        # Member: (77.00 * 20 + 81.00 * 40) / 60 = 4780 / 60 = 79.67% -> A (3.75)
        stud_grades = {
            row['student_user_id']: row
            for row in fin_resp.data['grades']['student_grades']
        }
        leader_g = stud_grades[self.leader_user.id]
        member_g = stud_grades[self.member_user.id]
        self.assertEqual(leader_g['milestone_weighted_average'], '83.00')
        self.assertEqual(leader_g['defense_average'], '87.00')
        self.assertEqual(leader_g['final_percentage'], '85.67')
        self.assertEqual(leader_g['letter_grade'], 'A+')
        self.assertEqual(leader_g['gpa_points'], '4.00')

        self.assertEqual(member_g['milestone_weighted_average'], '77.00')
        self.assertEqual(member_g['defense_average'], '81.00')
        self.assertEqual(member_g['final_percentage'], '79.67')
        self.assertEqual(member_g['letter_grade'], 'A')
        self.assertEqual(member_g['gpa_points'], '3.75')

        # Team and supervisor notified on completion
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.leader_user,
                notification_type=NotificationType.DEFENSE_COMPLETED,
                link='/defense-schedule',
            ).exists()
        )
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.supervisor_user,
                notification_type=NotificationType.DEFENSE_COMPLETED,
                link=f'/projects/{self.project.id}/submissions',
            ).exists()
        )

        # Leaderboard reflects newly completed supervised project!
        after_rankings = self.client.get(rankings_url).data['rankings']
        after_row = next(r for r in after_rankings if r['id'] == self.supervisor.id)
        self.assertEqual(after_row['completed_theses_count'], before_completed + 1)

    def test_faculty_running_projects_filters_and_enrichment(self):
        running_url = reverse('faculty-running-projects')
        self.client.force_authenticate(user=self.supervisor_user)

        resp = self.client.get(running_url)
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data['summary']['total_count'], 1)
        self.assertEqual(resp.data['summary']['confirmed_count'], 1)
        item = resp.data['supervised_projects'][0]
        self.assertEqual(item['milestone_summary']['total_count'], 2)
        self.assertEqual(item['milestone_summary']['approved_count'], 1)
        self.assertEqual(item['milestone_summary']['pending_review_count'], 0)
        self.assertIsNone(item['defense_session'])
        self.assertFalse(item['can_schedule_defense'])
        self.assertEqual(
            item['team']['members'][0]['student']['batch_or_semester'],
            '9th Semester',
        )

        # Student uploads final deliverable -> transitions IN_PROGRESS -> FINAL_SUBMITTED
        # Also mark ms_final status to SUBMITTED for pending review count check? Uploading FINAL transitions project to FINAL_SUBMITTED
        self.client.force_authenticate(user=self.leader_user)
        with self.captureOnCommitCallbacks(execute=True):
            up_resp = self.client.post(
                reverse(
                    'project-milestone-submit',
                    args=[self.project.id, self.ms_final.id],
                ),
                {
                    'file': SimpleUploadedFile(
                        'final_thesis_v1.pdf',
                        b'%PDF-1.4 payload',
                        content_type='application/pdf',
                    ),
                    'change_notes': 'Ready for defense',
                },
                format='multipart',
            )
        self.assertEqual(up_resp.status_code, status.HTTP_201_CREATED)

        self.client.force_authenticate(user=self.supervisor_user)
        # Filter by ?q=Amina and ?q=B2-002 and ?status=FINAL_SUBMITTED
        resp_final = self.client.get(
            running_url,
            {'status': 'FINAL_SUBMITTED', 'q': 'B2-002'},
        )
        self.assertEqual(resp_final.status_code, status.HTTP_200_OK)
        self.assertEqual(len(resp_final.data['supervised_projects']), 1)
        enriched = resp_final.data['supervised_projects'][0]
        self.assertTrue(enriched['can_schedule_defense'])
        self.assertEqual(enriched['milestone_summary']['pending_review_count'], 1)
        self.assertIsNotNone(enriched['milestone_summary']['latest_submission_at'])

        # NEEDS_REVIEW filter hits too while ?status=COMPLETED returns []
        self.assertEqual(
            len(self.client.get(running_url, {'status': 'NEEDS_REVIEW'}).data['supervised_projects']),
            1,
        )
        completed_filter_resp = self.client.get(running_url, {'status': 'COMPLETED'})
        self.assertEqual(len(completed_filter_resp.data['supervised_projects']), 0)
        # Summary counts remain unfiltered!
        self.assertEqual(completed_filter_resp.data['summary']['final_submitted_count'], 1)

        # Non-matching search query returns []
        self.assertEqual(
            len(self.client.get(running_url, {'q': 'NonExistentTeamXYZ'}).data['supervised_projects']),
            0,
        )

    def test_supervisor_faculty_scheduling_permissions_and_notifications(self):
        options_url = reverse('defense-scheduler-options')
        defenses_url = reverse('defense-list-create')

        # Unassigned faculty cannot see self.project in scheduler options and gets 403 on POST
        self.client.force_authenticate(user=self.panel_faculty_user)
        other_opts = self.client.get(options_url)
        self.assertEqual(other_opts.status_code, status.HTTP_200_OK)
        self.assertEqual(other_opts.data['eligible_projects'], [])

        # Submit final deliverable -> FINAL_SUBMITTED
        self.client.force_authenticate(user=self.leader_user)
        self.client.post(
            reverse(
                'project-milestone-submit',
                args=[self.project.id, self.ms_final.id],
            ),
            {
                'file': SimpleUploadedFile(
                    'final_thesis.pdf',
                    b'%PDF-1.4 payload',
                    content_type='application/pdf',
                ),
            },
            format='multipart',
        )

        # Unassigned faculty still blocked from scheduling this project -> 403
        self.client.force_authenticate(user=self.panel_faculty_user)
        unassigned_sched = self.client.post(
            defenses_url,
            {
                'project_id': self.project.id,
                'scheduled_at': (timezone.now() + timedelta(days=4)).isoformat(),
                'location_or_link': 'Room 301',
                'panel_members': [
                    {'evaluator_id': self.panel_chair_user.id, 'panel_role': 'CHAIR'},
                ],
            },
            format='json',
        )
        self.assertEqual(unassigned_sched.status_code, status.HTTP_403_FORBIDDEN)

        # Assigned supervisor sees eligible project + auto-seeded FINAL_DEFENSE rubrics
        self.client.force_authenticate(user=self.supervisor_user)
        sup_opts = self.client.get(options_url)
        self.assertEqual(sup_opts.status_code, status.HTTP_200_OK)
        self.assertEqual(len(sup_opts.data['eligible_projects']), 1)
        self.assertGreaterEqual(len(sup_opts.data['defense_rubrics']), 1)
        self.assertGreaterEqual(len(sup_opts.data['available_evaluators']), 2)

        # Supervisor schedules defense WITHOUT explicit rubric_id -> auto-picks default rubric
        with self.captureOnCommitCallbacks(execute=True):
            sched_resp = self.client.post(
                defenses_url,
                {
                    'project_id': self.project.id,
                    'scheduled_at': (timezone.now() + timedelta(days=5)).isoformat(),
                    'location_or_link': 'Room 405 / https://meet.example.edu/defense-sup',
                    'defense_weight_percentage': '40.00',
                    'panel_members': [
                        {'evaluator_id': self.panel_faculty_user.id, 'panel_role': 'MEMBER'},
                    ],
                },
                format='json',
            )
        self.assertEqual(sched_resp.status_code, status.HTTP_201_CREATED)
        defense_id = sched_resp.data['defense']['id']
        self.assertTrue(sched_resp.data['defense']['is_supervisor'])
        self.assertFalse(sched_resp.data['defense']['is_panel_member'])
        self.assertEqual(
            sched_resp.data['defense']['project']['status'],
            Project.Status.DEFENSE_SCHEDULED,
        )

        # Notifications reached Team, Panelist, Department Coordinator, AND Active Admin
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.leader_user,
                notification_type=NotificationType.DEFENSE_SCHEDULED,
                link='/defense-schedule',
            ).exists()
        )
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.panel_faculty_user,
                notification_type=NotificationType.DEFENSE_SCHEDULED,
                link=f'/defenses/{defense_id}/evaluate',
            ).exists()
        )
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.cse_coord_user,
                notification_type=NotificationType.DEFENSE_SCHEDULED,
                link='/coordinator/defenses',
            ).exists()
        )
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.admin_user,
                notification_type=NotificationType.DEFENSE_SCHEDULED,
                link='/admin/defenses',
            ).exists()
        )

        # Supervisor can reschedule / update room; unassigned faculty gets 403
        detail_url = reverse('defense-detail', args=[defense_id])
        self.client.force_authenticate(user=self.panel_faculty_user)
        self.assertEqual(
            self.client.patch(
                detail_url,
                {'location_or_link': 'Blocked Room'},
                format='json',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.client.force_authenticate(user=self.supervisor_user)
        patch_resp = self.client.patch(
            detail_url,
            {'location_or_link': 'Updated Hall B'},
            format='json',
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_resp.data['defense']['location_or_link'], 'Updated Hall B')

        # Assigned faculty panel member evaluates using the auto-seeded rubric criteria
        rubric_criteria = sched_resp.data['defense']['rubric']['criteria']
        eval_scores = []
        for crit in rubric_criteria:
            if crit['scoring_scope'] == 'TEAM':
                eval_scores.append(
                    {'criterion_id': crit['id'], 'student_id': None, 'score': '8.50'}
                )
            else:
                eval_scores.append(
                    {
                        'criterion_id': crit['id'],
                        'student_id': self.leader_user.id,
                        'score': '9.00',
                    }
                )
                eval_scores.append(
                    {
                        'criterion_id': crit['id'],
                        'student_id': self.member_user.id,
                        'score': '8.00',
                    }
                )

        self.client.force_authenticate(user=self.panel_faculty_user)
        ev_resp = self.client.post(
            reverse('defense-evaluate', args=[defense_id]),
            {'overall_comments': 'Solid live demo.', 'scores': eval_scores},
            format='json',
        )
        self.assertEqual(ev_resp.status_code, status.HTTP_200_OK)

        # Assigned supervisor sees can_finalize == True and can finalize & complete project
        self.client.force_authenticate(user=self.supervisor_user)
        self.assertTrue(self.client.get(detail_url).data['can_finalize'])
        with self.captureOnCommitCallbacks(execute=True):
            fin_resp = self.client.post(reverse('defense-finalize', args=[defense_id]))
        self.assertEqual(fin_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(fin_resp.data['project']['status'], Project.Status.COMPLETED)

    def test_admin_defense_scheduler_options_and_flags(self):
        # Move project to FINAL_SUBMITTED
        self.client.force_authenticate(user=self.leader_user)
        self.client.post(
            reverse(
                'project-milestone-submit',
                args=[self.project.id, self.ms_final.id],
            ),
            {
                'file': SimpleUploadedFile(
                    'admin_ready_thesis.pdf',
                    b'%PDF-1.4 payload',
                    content_type='application/pdf',
                ),
            },
            format='multipart',
        )

        # Admin sees eligible project regardless of department and can schedule
        self.client.force_authenticate(user=self.admin_user)
        opts_resp = self.client.get(reverse('defense-scheduler-options'))
        self.assertEqual(opts_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(opts_resp.data['eligible_projects']), 1)
        self.assertIsNone(opts_resp.data['authorized_department'])

        with self.captureOnCommitCallbacks(execute=True):
            create_resp = self.client.post(
                reverse('defense-list-create'),
                {
                    'project_id': self.project.id,
                    'scheduled_at': (timezone.now() + timedelta(days=2)).isoformat(),
                    'location_or_link': 'Main Senate Auditorium',
                    'panel_members': [
                        {'evaluator_id': self.panel_chair_user.id, 'panel_role': 'CHAIR'},
                    ],
                },
                format='json',
            )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        self.assertFalse(create_resp.data['defense']['is_supervisor'])
        self.assertFalse(create_resp.data['defense']['is_panel_member'])

        list_resp = self.client.get(reverse('defense-list-create'))
        self.assertEqual(list_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(list_resp.data['defenses']), 1)
