import tempfile
from decimal import Decimal

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from rest_framework import status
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
from apps.teams.models import (
    DepartmentTeamPolicy,
    MembershipRole,
    Team,
    TeamMembership,
    TeamStatus,
)

from .models import (
    AcademicTerm,
    DocumentVersion,
    MilestoneFeedback,
    MilestoneStageKind,
    MilestoneTemplate,
    Project,
    ProjectMilestone,
    SupervisionRequest,
)


class SubmissionsAndMilestoneWorkflowTests(APITestCase):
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

        # Team members (9th semester CSE)
        self.leader_user = User.objects.create_user(
            email='sub.leader@university.edu',
            password='Password123!',
            first_name='Amina',
            last_name='Rahman',
            role=UserRole.STUDENT,
        )
        self.leader = StudentProfile.objects.create(
            user=self.leader_user,
            student_id='SUB-001',
            department='CSE',
            batch_or_semester='9th Semester',
        )

        self.member_user = User.objects.create_user(
            email='sub.member@university.edu',
            password='Password123!',
            first_name='Bilal',
            last_name='Karim',
            role=UserRole.STUDENT,
        )
        self.member = StudentProfile.objects.create(
            user=self.member_user,
            student_id='SUB-002',
            department='CSE',
            batch_or_semester='9th Semester',
        )

        # Unrelated student
        self.other_student_user = User.objects.create_user(
            email='sub.other.student@university.edu',
            password='Password123!',
            first_name='Zara',
            last_name='Khan',
            role=UserRole.STUDENT,
        )
        self.other_student = StudentProfile.objects.create(
            user=self.other_student_user,
            student_id='SUB-099',
            department='CSE',
            batch_or_semester='9th Semester',
        )

        # Assigned supervisor + unrelated faculty
        self.supervisor_user = User.objects.create_user(
            email='sub.supervisor@university.edu',
            password='Password123!',
            first_name='Tariq',
            last_name='Mahmud',
            role=UserRole.FACULTY,
        )
        self.supervisor = self.supervisor_user.faculty_profile
        self.supervisor.department = 'CSE'
        self.supervisor.max_supervision_quota = 5
        self.supervisor.save()

        self.other_faculty_user = User.objects.create_user(
            email='sub.other.faculty@university.edu',
            password='Password123!',
            first_name='Nadia',
            last_name='Islam',
            role=UserRole.FACULTY,
        )
        self.other_faculty = self.other_faculty_user.faculty_profile
        self.other_faculty.department = 'CSE'
        self.other_faculty.max_supervision_quota = 5
        self.other_faculty.save()

        # CSE Coordinator, EEE Coordinator, and Platform Admin
        self.cse_coord_user = User.objects.create_user(
            email='sub.coord.cse@university.edu',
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
            email='sub.coord.eee@university.edu',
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
            email='sub.admin@university.edu',
            password='Password123!',
            first_name='Main',
            last_name='Admin',
            role=UserRole.ADMIN,
        )

        # Formed team & initialized project
        self.team = Team.objects.create(
            name='Quantum Systems Squad',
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
            title='Fault-Tolerant Distributed Consensus Platform',
            problem_summary='Build a Byzantine-resilient consensus runtime for edge clusters.',
            project_type=Project.Type.THESIS,
            status=Project.Status.SUPERVISION_PENDING,
        )
        self.sup_req = SupervisionRequest.objects.create(
            project=self.project,
            faculty=self.supervisor,
            requested_by=self.leader_user,
            status=SupervisionRequest.Status.FACULTY_ACCEPTED,
        )

    def tearDown(self):
        self._override.disable()
        self._media_dir.cleanup()
        super().tearDown()

    def _confirm_supervisor(self):
        self.client.force_authenticate(user=self.cse_coord_user)
        with self.captureOnCommitCallbacks(execute=True):
            resp = self.client.post(
                reverse('coordinator-supervision-confirm', args=[self.sup_req.id]),
                {'note': 'Approved supervision'},
                format='json',
            )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.project.refresh_from_db()
        self.assertEqual(self.project.status, Project.Status.SUPERVISOR_ASSIGNED)

    def test_coordinator_and_admin_milestone_template_management(self):
        list_url = reverse('milestone-template-list-create')

        # CSE Coordinator creates template for CSE
        self.client.force_authenticate(user=self.cse_coord_user)
        create_resp = self.client.post(
            list_url,
            {
                'department': 'CSE',
                'academic_term_id': self.term.id,
                'title': 'Proposal Defense Brief',
                'description': 'Initial architecture proposal.',
                'order': 1,
                'stage_kind': MilestoneStageKind.PROPOSAL,
                'weight_percentage': '25.00',
            },
            format='json',
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        cse_tpl_id = create_resp.data['template']['id']

        # Coordinator cannot create or modify across departments
        cross_resp = self.client.post(
            list_url,
            {
                'department': 'EEE',
                'academic_term_id': self.term.id,
                'title': 'Cross Dept Block',
            },
            format='json',
        )
        self.assertEqual(cross_resp.status_code, status.HTTP_403_FORBIDDEN)

        # EEE Coordinator cannot patch CSE template
        self.client.force_authenticate(user=self.eee_coord_user)
        cross_patch = self.client.patch(
            reverse('milestone-template-detail', args=[cse_tpl_id]),
            {'title': 'Hacked'},
            format='json',
        )
        self.assertEqual(cross_patch.status_code, status.HTTP_403_FORBIDDEN)

        # Admin can create cross-department template & edit weight
        self.client.force_authenticate(user=self.admin_user)
        admin_create = self.client.post(
            list_url,
            {
                'department': 'EEE',
                'academic_term_id': self.term.id,
                'title': 'Hardware Schematic Review',
                'order': 2,
                'stage_kind': MilestoneStageKind.INTERIM,
                'weight_percentage': '30.00',
            },
            format='json',
        )
        self.assertEqual(admin_create.status_code, status.HTTP_201_CREATED)
        eee_tpl_id = admin_create.data['template']['id']

        patch_resp = self.client.patch(
            reverse('milestone-template-detail', args=[cse_tpl_id]),
            {'weight_percentage': '30.00'},
            format='json',
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(Decimal(patch_resp.data['template']['weight_percentage']), Decimal('30.00'))

        del_resp = self.client.delete(reverse('milestone-template-detail', args=[eee_tpl_id]))
        self.assertEqual(del_resp.status_code, status.HTTP_200_OK)
        self.assertFalse(MilestoneTemplate.objects.filter(pk=eee_tpl_id).exists())

    def test_auto_seed_milestones_on_supervisor_assignment(self):
        # Define custom active CSE templates before supervisor confirmation
        MilestoneTemplate.objects.create(
            department='CSE',
            academic_term=self.term,
            title='Custom Proposal',
            order=1,
            stage_kind=MilestoneStageKind.PROPOSAL,
            weight_percentage=Decimal('30.00'),
            is_active=True,
        )
        MilestoneTemplate.objects.create(
            department='CSE',
            academic_term=self.term,
            title='Custom Final Thesis',
            order=2,
            stage_kind=MilestoneStageKind.FINAL,
            weight_percentage=Decimal('70.00'),
            is_active=True,
        )
        MilestoneTemplate.objects.create(
            department='CSE',
            academic_term=self.term,
            title='Paused Unused Stage',
            order=3,
            stage_kind=MilestoneStageKind.INTERIM,
            is_active=False,
        )

        self._confirm_supervisor()

        milestones = list(ProjectMilestone.objects.filter(project=self.project).order_by('order'))
        self.assertEqual(len(milestones), 2)
        self.assertEqual([m.title for m in milestones], ['Custom Proposal', 'Custom Final Thesis'])
        self.assertEqual([m.stage_kind for m in milestones], ['PROPOSAL', 'FINAL'])
        self.assertEqual(milestones[0].status, ProjectMilestone.Status.NOT_STARTED)

    def test_default_milestones_auto_seeded_when_department_has_no_templates(self):
        self.assertFalse(
            MilestoneTemplate.objects.filter(
                normalized_department='cse',
                academic_term=self.term,
            ).exists()
        )
        self._confirm_supervisor()

        milestones = list(ProjectMilestone.objects.filter(project=self.project).order_by('order'))
        self.assertEqual(len(milestones), 4)
        self.assertEqual(milestones[0].stage_kind, MilestoneStageKind.PROPOSAL)
        self.assertEqual(milestones[-1].stage_kind, MilestoneStageKind.FINAL)

    def test_immutable_versioning_validation_lifecycle_review_and_permissions(self):
        self._confirm_supervisor()

        milestones_url = reverse('project-milestones', args=[self.project.id])
        activity_url = reverse('project-my-activity')

        # Baseline activity returns strict 0s with no mock numbers
        self.client.force_authenticate(user=self.leader_user)
        baseline_12w = self.client.get(activity_url, {'range': '12w'}).data
        self.assertEqual(baseline_12w['total_submits'], 0)
        self.assertEqual(baseline_12w['current_streak_weeks'], 0)
        self.assertEqual(baseline_12w['peak_week'], 0)

        ms_resp = self.client.get(milestones_url)
        self.assertEqual(ms_resp.status_code, status.HTTP_200_OK)
        proposal_ms = next(m for m in ms_resp.data['milestones'] if m['stage_kind'] == 'PROPOSAL')
        final_ms = next(m for m in ms_resp.data['milestones'] if m['stage_kind'] == 'FINAL')

        submit_proposal_url = reverse(
            'project-milestone-submit',
            args=[self.project.id, proposal_ms['id']],
        )
        review_proposal_url = reverse(
            'project-milestone-review',
            args=[self.project.id, proposal_ms['id']],
        )

        # Supervisor cannot approve/request revision before any upload exists
        self.client.force_authenticate(user=self.supervisor_user)
        early_approve = self.client.post(
            review_proposal_url,
            {'action': MilestoneFeedback.Action.APPROVE, 'comment': 'Early approve'},
            format='json',
        )
        self.assertEqual(early_approve.status_code, status.HTTP_400_BAD_REQUEST)

        # Reject invalid extension & empty file
        self.client.force_authenticate(user=self.leader_user)
        bad_ext = self.client.post(
            submit_proposal_url,
            {
                'file': SimpleUploadedFile('malware.exe', b'MZ', content_type='application/octet-stream'),
                'change_notes': 'Bad extension',
            },
            format='multipart',
        )
        self.assertEqual(bad_ext.status_code, status.HTTP_400_BAD_REQUEST)

        empty_file = self.client.post(
            submit_proposal_url,
            {
                'file': SimpleUploadedFile('empty.pdf', b'', content_type='application/pdf'),
            },
            format='multipart',
        )
        self.assertEqual(empty_file.status_code, status.HTTP_400_BAD_REQUEST)

        # Submit Proposal v1 -> project transitions SUPERVISOR_ASSIGNED -> PROPOSAL_SUBMITTED
        with self.captureOnCommitCallbacks(execute=True):
            v1_resp = self.client.post(
                submit_proposal_url,
                {
                    'file': SimpleUploadedFile(
                        'proposal_v1.pdf',
                        b'%PDF-1.4 version one payload',
                        content_type='application/pdf',
                    ),
                    'change_notes': 'Initial proposal draft',
                },
                format='multipart',
            )
        self.assertEqual(v1_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(v1_resp.data['version']['version_number'], 1)
        self.assertEqual(v1_resp.data['milestone']['status'], ProjectMilestone.Status.SUBMITTED)
        self.assertEqual(v1_resp.data['project']['status'], Project.Status.PROPOSAL_SUBMITTED)
        v1_id = v1_resp.data['version']['id']

        # Supervisor and Coordinator receive MILESTONE_SUBMITTED notifications & pending-reviews lists it
        self.client.force_authenticate(user=self.supervisor_user)
        sup_notifs = Notification.objects.filter(
            recipient=self.supervisor_user,
            notification_type=NotificationType.MILESTONE_SUBMITTED,
        )
        self.assertTrue(sup_notifs.exists())
        self.assertEqual(sup_notifs.first().link, f'/projects/{self.project.id}/submissions')
        coord_notifs = Notification.objects.filter(
            recipient=self.cse_coord_user,
            notification_type=NotificationType.MILESTONE_SUBMITTED,
        )
        self.assertTrue(coord_notifs.exists())

        pending_revs = self.client.get(reverse('faculty-pending-reviews')).data['pending_reviews']
        self.assertEqual(len(pending_revs), 1)
        self.assertEqual(pending_revs[0]['latest_version']['version_number'], 1)

        # Private download permission checks on v1
        download_v1_url = reverse('document-version-download', args=[v1_id])
        # Unrelated student -> 403
        self.client.force_authenticate(user=self.other_student_user)
        self.assertEqual(self.client.get(download_v1_url).status_code, status.HTTP_403_FORBIDDEN)
        # Unrelated faculty -> 403
        self.client.force_authenticate(user=self.other_faculty_user)
        self.assertEqual(self.client.get(download_v1_url).status_code, status.HTTP_403_FORBIDDEN)
        # Cross-dept coordinator -> 403
        self.client.force_authenticate(user=self.eee_coord_user)
        self.assertEqual(self.client.get(download_v1_url).status_code, status.HTTP_403_FORBIDDEN)
        # Team member -> 200 and bytes intact
        self.client.force_authenticate(user=self.member_user)
        member_dl = self.client.get(download_v1_url)
        try:
            self.assertEqual(member_dl.status_code, status.HTTP_200_OK)
            self.assertIn('attachment', member_dl['Content-Disposition'])
            self.assertEqual(b''.join(member_dl.streaming_content), b'%PDF-1.4 version one payload')
        finally:
            for fh in getattr(member_dl, 'file_to_close', ()):
                fh.close()
        # Assigned supervisor -> 200
        self.client.force_authenticate(user=self.supervisor_user)
        sup_dl = self.client.get(download_v1_url)
        try:
            self.assertEqual(sup_dl.status_code, status.HTTP_200_OK)
            self.assertEqual(b''.join(sup_dl.streaming_content), b'%PDF-1.4 version one payload')
        finally:
            for fh in getattr(sup_dl, 'file_to_close', ()):
                fh.close()

        # DocumentVersion immutability: PUT/PATCH/DELETE not supported
        self.assertEqual(
            self.client.delete(download_v1_url).status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )

        # Request Revision without comment -> 400
        no_comment_rev = self.client.post(
            review_proposal_url,
            {'action': MilestoneFeedback.Action.REQUEST_REVISION, 'comment': '   '},
            format='json',
        )
        self.assertEqual(no_comment_rev.status_code, status.HTTP_400_BAD_REQUEST)

        # Unrelated faculty cannot review -> 403
        self.client.force_authenticate(user=self.other_faculty_user)
        unauth_rev = self.client.post(
            review_proposal_url,
            {'action': MilestoneFeedback.Action.REQUEST_REVISION, 'comment': 'Nope'},
            format='json',
        )
        self.assertEqual(unauth_rev.status_code, status.HTTP_403_FORBIDDEN)

        # Assigned supervisor requests revision -> PROPOSAL_SUBMITTED -> PROPOSAL_REVISION
        self.client.force_authenticate(user=self.supervisor_user)
        with self.captureOnCommitCallbacks(execute=True):
            rev_resp = self.client.post(
                review_proposal_url,
                {
                    'action': MilestoneFeedback.Action.REQUEST_REVISION,
                    'comment': 'Expand architecture diagram in Section 3.',
                },
                format='json',
            )
        self.assertEqual(rev_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(rev_resp.data['milestone']['status'], ProjectMilestone.Status.REVISION_REQUIRED)
        self.assertEqual(rev_resp.data['project']['status'], Project.Status.PROPOSAL_REVISION)
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.member_user,
                notification_type=NotificationType.MILESTONE_REVISION_REQUIRED,
                link='/submissions',
            ).exists()
        )

        # Teammate uploads Proposal v2 -> creates separate v2 row, keeps v1 intact, PROPOSAL_REVISION -> PROPOSAL_SUBMITTED
        self.client.force_authenticate(user=self.member_user)
        with self.captureOnCommitCallbacks(execute=True):
            v2_resp = self.client.post(
                submit_proposal_url,
                {
                    'file': SimpleUploadedFile(
                        'proposal_v2.pdf',
                        b'%PDF-1.4 version two revised payload',
                        content_type='application/pdf',
                    ),
                    'change_notes': 'v2: revised methodology and diagram per supervisor comments',
                },
                format='multipart',
            )
        self.assertEqual(v2_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(v2_resp.data['version']['version_number'], 2)
        self.assertEqual(v2_resp.data['milestone']['status'], ProjectMilestone.Status.SUBMITTED)
        self.assertEqual(v2_resp.data['project']['status'], Project.Status.PROPOSAL_SUBMITTED)
        self.assertEqual(len(v2_resp.data['milestone']['versions']), 2)
        self.assertEqual(
            DocumentVersion.objects.filter(milestone_id=proposal_ms['id']).count(),
            2,
        )
        # Re-download v1 to prove prior version bytes were never overwritten
        v1_recheck = self.client.get(download_v1_url)
        try:
            self.assertEqual(b''.join(v1_recheck.streaming_content), b'%PDF-1.4 version one payload')
        finally:
            for fh in getattr(v1_recheck, 'file_to_close', ()):
                fh.close()

        # Assigned supervisor approves Proposal -> PROPOSAL_SUBMITTED -> IN_PROGRESS
        self.client.force_authenticate(user=self.supervisor_user)
        with self.captureOnCommitCallbacks(execute=True):
            approve_resp = self.client.post(
                review_proposal_url,
                {
                    'action': MilestoneFeedback.Action.APPROVE,
                    'comment': 'Well structured proposal. Cleared for implementation.',
                },
                format='json',
            )
        self.assertEqual(approve_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(approve_resp.data['milestone']['status'], ProjectMilestone.Status.APPROVED)
        self.assertEqual(approve_resp.data['project']['status'], Project.Status.IN_PROGRESS)
        self.assertEqual(
            self.client.get(reverse('faculty-pending-reviews')).data['pending_reviews'],
            [],
        )

        # Student submits Final deliverable -> IN_PROGRESS -> FINAL_SUBMITTED
        submit_final_url = reverse(
            'project-milestone-submit',
            args=[self.project.id, final_ms['id']],
        )
        self.client.force_authenticate(user=self.leader_user)
        with self.captureOnCommitCallbacks(execute=True):
            final_resp = self.client.post(
                submit_final_url,
                {
                    'file': SimpleUploadedFile(
                        'final_thesis.zip',
                        b'PK\x03\x04 final thesis archive bytes',
                        content_type='application/zip',
                    ),
                    'change_notes': 'Final thesis manuscript and codebase archive',
                },
                format='multipart',
            )
        self.assertEqual(final_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(final_resp.data['project']['status'], Project.Status.FINAL_SUBMITTED)

        # Live Student Activity endpoint accurately reflects all 3 immutable DocumentVersions
        live_12w = self.client.get(activity_url, {'range': '12w'}).data
        self.assertEqual(live_12w['total_submits'], 3)
        self.assertEqual(live_12w['current_streak_weeks'], 1)
        self.assertEqual(live_12w['peak_week'], 3)
        self.assertEqual(live_12w['series'][-1]['submissions'], 3)

        live_6m = self.client.get(activity_url, {'range': '6m'}).data
        self.assertEqual(live_6m['total_submits'], 3)
        self.assertEqual(live_6m['series'][-1]['submissions'], 3)

    def test_oversized_file_rejected_and_coordinator_review_scoped(self):
        self._confirm_supervisor()

        ms = ProjectMilestone.objects.filter(project=self.project).order_by('order').first()
        submit_url = reverse('project-milestone-submit', args=[self.project.id, ms.id])
        review_url = reverse('project-milestone-review', args=[self.project.id, ms.id])

        # > 20 MB upload rejected cleanly
        self.client.force_authenticate(user=self.leader_user)
        too_big = SimpleUploadedFile(
            'oversized.pdf',
            b'a' * (20 * 1024 * 1024 + 1),
            content_type='application/pdf',
        )
        big_resp = self.client.post(
            submit_url,
            {'file': too_big},
            format='multipart',
        )
        self.assertEqual(big_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('20 MB', str(big_resp.data))

        # Upload valid interim/proposal doc first
        ok_resp = self.client.post(
            submit_url,
            {
                'file': SimpleUploadedFile(
                    'valid.docx',
                    b'PK valid docx content',
                    content_type='application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                ),
            },
            format='multipart',
        )
        self.assertEqual(ok_resp.status_code, status.HTTP_201_CREATED)

        # EEE Coordinator blocked from reviewing CSE project
        self.client.force_authenticate(user=self.eee_coord_user)
        cross_review = self.client.post(
            review_url,
            {'action': MilestoneFeedback.Action.COMMENT, 'comment': 'Out of scope'},
            format='json',
        )
        self.assertEqual(cross_review.status_code, status.HTTP_403_FORBIDDEN)

        # CSE Coordinator can post review comment in own department
        self.client.force_authenticate(user=self.cse_coord_user)
        with self.captureOnCommitCallbacks(execute=True):
            coord_review = self.client.post(
                review_url,
                {'action': MilestoneFeedback.Action.COMMENT, 'comment': 'Department verified format.'},
                format='json',
            )
        self.assertEqual(coord_review.status_code, status.HTTP_200_OK)
        self.assertEqual(coord_review.data['feedback']['author_name'], 'Imran CSE')
