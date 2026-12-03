from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import StudentProfile, UserRole

from .models import OpportunityStatus, PosterRole, ResearchOpportunity

User = get_user_model()


class ResearchOpportunityTests(APITestCase):
    def setUp(self):
        self.student_list_url = reverse('research-opportunity-list')
        self.faculty_list_url = reverse('faculty-opportunity-list')

        self.student = User.objects.create_user(
            email='research.student@university.edu',
            password='StudentPassword!2026',
            first_name='Sadia',
            last_name='Ahmed',
            role=UserRole.STUDENT,
        )
        StudentProfile.objects.create(
            user=self.student,
            student_id='CSE-RES-01',
            department='Computer Science',
            batch_or_semester='Fall 2026',
        )

        self.faculty1 = User.objects.create_user(
            email='dr.karim.res@university.edu',
            password='FacultyPassword!2026',
            first_name='Tariq',
            last_name='Karim',
            role=UserRole.FACULTY,
        )
        p1 = self.faculty1.faculty_profile
        p1.department = 'Computer Science'
        p1.designation = 'Associate Professor'
        p1.save()

        self.faculty2 = User.objects.create_user(
            email='dr.nasrin.res@university.edu',
            password='FacultyPassword!2026',
            first_name='Nasrin',
            last_name='Sultana',
            role=UserRole.FACULTY,
        )
        p2 = self.faculty2.faculty_profile
        p2.department = 'Electrical Engineering'
        p2.designation = 'Assistant Professor'
        p2.save()

    def _opportunity_payload(self, **overrides):
        data = {
            'title': 'Fault-Tolerant Distributed Consensus',
            'description': 'Explore Raft and Paxos optimizations for edge clusters.',
            'research_area': 'Distributed Systems',
            'required_skills': ['Go', 'Python', 'Networking'],
            'max_teams': 2,
        }
        data.update(overrides)
        return data

    def test_faculty_can_create_multiple_opportunities_and_validates_inputs(self):
        self.client.force_authenticate(user=self.faculty1)

        resp1 = self.client.post(
            self.faculty_list_url,
            self._opportunity_payload(),
            format='json',
        )
        self.assertEqual(resp1.status_code, status.HTTP_201_CREATED)
        self.assertEqual(resp1.data['opportunity']['status'], OpportunityStatus.OPEN)
        self.assertEqual(
            resp1.data['opportunity']['faculty']['id'],
            self.faculty1.faculty_profile.id,
        )

        resp2 = self.client.post(
            self.faculty_list_url,
            self._opportunity_payload(
                title='Serverless Cold-Start Mitigation',
                research_area='Cloud Computing',
                required_skills=['Docker', 'Linux'],
                max_teams=3,
            ),
            format='json',
        )
        self.assertEqual(resp2.status_code, status.HTTP_201_CREATED)

        list_resp = self.client.get(self.faculty_list_url)
        self.assertEqual(list_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(list_resp.data['opportunities']), 2)

        # Invalid max_teams (0 or negative) rejected
        bad_teams = self.client.post(
            self.faculty_list_url,
            self._opportunity_payload(max_teams=0),
            format='json',
        )
        self.assertEqual(bad_teams.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('max_teams', bad_teams.data)

        # Empty required_skills or blank title rejected
        bad_skills = self.client.post(
            self.faculty_list_url,
            self._opportunity_payload(required_skills=[]),
            format='json',
        )
        self.assertEqual(bad_skills.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('required_skills', bad_skills.data)

        bad_title = self.client.post(
            self.faculty_list_url,
            self._opportunity_payload(title='   '),
            format='json',
        )
        self.assertEqual(bad_title.status_code, status.HTTP_400_BAD_REQUEST)

    def test_faculty_ownership_restrictions_for_edit_and_status(self):
        opp = ResearchOpportunity.objects.create(
            faculty=self.faculty1.faculty_profile,
            title='Original Topic',
            description='Original description.',
            research_area='Systems',
            required_skills=['C++'],
            max_teams=2,
        )

        detail_url = reverse('faculty-opportunity-detail', args=[opp.id])
        status_url = reverse('faculty-opportunity-status', args=[opp.id])

        # Another faculty member is blocked (403)
        self.client.force_authenticate(user=self.faculty2)
        self.assertEqual(self.client.get(detail_url).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            self.client.patch(detail_url, {'title': 'Hijacked'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.patch(
                status_url,
                {'status': OpportunityStatus.CLOSED},
                format='json',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Publishing owner can edit, close, and reopen
        self.client.force_authenticate(user=self.faculty1)
        edit_resp = self.client.patch(
            detail_url,
            {'title': 'Updated Topic', 'max_teams': 4},
            format='json',
        )
        self.assertEqual(edit_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(edit_resp.data['opportunity']['title'], 'Updated Topic')
        self.assertEqual(edit_resp.data['opportunity']['max_teams'], 4)

        close_resp = self.client.patch(
            status_url,
            {'status': OpportunityStatus.CLOSED},
            format='json',
        )
        self.assertEqual(close_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(close_resp.data['opportunity']['status'], OpportunityStatus.CLOSED)

        reopen_resp = self.client.patch(
            status_url,
            {'status': OpportunityStatus.OPEN},
            format='json',
        )
        self.assertEqual(reopen_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(reopen_resp.data['opportunity']['status'], OpportunityStatus.OPEN)

    def test_student_read_only_access_and_open_closed_visibility(self):
        open_opp = ResearchOpportunity.objects.create(
            faculty=self.faculty1.faculty_profile,
            title='Open AI Project',
            description='Open project.',
            research_area='Machine Learning',
            required_skills=['PyTorch'],
            max_teams=2,
            status=OpportunityStatus.OPEN,
        )
        closed_opp = ResearchOpportunity.objects.create(
            faculty=self.faculty1.faculty_profile,
            title='Closed Hardware Project',
            description='Closed project.',
            research_area='Embedded Systems',
            required_skills=['Verilog'],
            max_teams=1,
            status=OpportunityStatus.CLOSED,
        )

        # Unauthenticated blocked
        self.assertEqual(
            self.client.get(self.student_list_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.client.force_authenticate(user=self.student)

        # Students cannot create/edit/delete opportunities
        self.assertEqual(
            self.client.post(
                self.faculty_list_url,
                self._opportunity_payload(),
                format='json',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post(
                self.student_list_url,
                self._opportunity_payload(),
                format='json',
            ).status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )
        self.assertEqual(
            self.client.patch(
                reverse('faculty-opportunity-detail', args=[open_opp.id]),
                {'title': 'Tamper'},
                format='json',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.delete(
                reverse('research-opportunity-detail', args=[open_opp.id])
            ).status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )

        # Only OPEN opportunities appear in student discovery & detail
        list_resp = self.client.get(self.student_list_url)
        self.assertEqual(list_resp.status_code, status.HTTP_200_OK)
        ids = [item['id'] for item in list_resp.data['opportunities']]
        self.assertEqual(ids, [open_opp.id])

        open_detail = self.client.get(
            reverse('research-opportunity-detail', args=[open_opp.id])
        )
        self.assertEqual(open_detail.status_code, status.HTTP_200_OK)
        self.assertEqual(open_detail.data['opportunity']['title'], 'Open AI Project')
        self.assertEqual(
            open_detail.data['opportunity']['faculty']['full_name'],
            'Tariq Karim',
        )

        closed_detail = self.client.get(
            reverse('research-opportunity-detail', args=[closed_opp.id])
        )
        self.assertEqual(closed_detail.status_code, status.HTTP_404_NOT_FOUND)

    def test_search_department_filter_and_bidirectional_faculty_detail_link(self):
        opp1 = ResearchOpportunity.objects.create(
            faculty=self.faculty1.faculty_profile,
            title='Cloud Native Telemetry',
            description='Build observability pipelines.',
            research_area='Distributed Systems',
            required_skills=['Go', 'Kubernetes'],
            max_teams=2,
            status=OpportunityStatus.OPEN,
        )
        opp2 = ResearchOpportunity.objects.create(
            faculty=self.faculty2.faculty_profile,
            title='Low-Power Edge Vision',
            description='Optimize CNNs for microcontrollers.',
            research_area='Computer Vision',
            required_skills=['PyTorch', 'C++'],
            max_teams=1,
            status=OpportunityStatus.OPEN,
        )
        ResearchOpportunity.objects.create(
            faculty=self.faculty1.faculty_profile,
            title='Archived Topic',
            description='Should not show on faculty detail.',
            research_area='Legacy',
            required_skills=['Java'],
            max_teams=1,
            status=OpportunityStatus.CLOSED,
        )

        self.client.force_authenticate(user=self.student)

        # Search by title
        by_title = self.client.get(self.student_list_url, {'search': 'Telemetry'})
        self.assertEqual([o['id'] for o in by_title.data['opportunities']], [opp1.id])

        # Search by research_area
        by_area = self.client.get(self.student_list_url, {'search': 'Computer Vision'})
        self.assertEqual([o['id'] for o in by_area.data['opportunities']], [opp2.id])

        # Search by required_skills
        by_skill = self.client.get(self.student_list_url, {'search': 'kubernetes'})
        self.assertEqual([o['id'] for o in by_skill.data['opportunities']], [opp1.id])

        # Search by faculty name
        by_faculty = self.client.get(self.student_list_url, {'search': 'Nasrin Sultana'})
        self.assertEqual([o['id'] for o in by_faculty.data['opportunities']], [opp2.id])

        # Filter by faculty department
        by_dept = self.client.get(
            self.student_list_url,
            {'department': 'Electrical Engineering'},
        )
        self.assertEqual([o['id'] for o in by_dept.data['opportunities']], [opp2.id])

        # Bidirectional check: Faculty Detail includes only OPEN opportunities for that faculty
        faculty_detail = self.client.get(
            reverse('faculty-detail', args=[self.faculty1.faculty_profile.id])
        )
        self.assertEqual(faculty_detail.status_code, status.HTTP_200_OK)
        open_ids = [
            o['id'] for o in faculty_detail.data['faculty']['open_opportunities']
        ]
        self.assertEqual(open_ids, [opp1.id])

    def test_student_can_publish_manage_own_opportunities_and_filter_by_poster_role(self):
        self.student2 = User.objects.create_user(
            email='other.student@university.edu',
            password='StudentPassword!2026',
            first_name='Bilal',
            last_name='Hossain',
            role=UserRole.STUDENT,
        )
        StudentProfile.objects.create(
            user=self.student2,
            student_id='EEE-RES-02',
            department='Electrical Engineering',
            batch_or_semester='Spring 2027',
        )

        faculty_opp = ResearchOpportunity.objects.create(
            poster_role=PosterRole.FACULTY,
            faculty=self.faculty1.faculty_profile,
            title='Faculty Quantum Networking Study',
            description='Faculty supervised network research.',
            research_area='Networking',
            required_skills=['Python', 'NS-3'],
            max_teams=2,
            status=OpportunityStatus.OPEN,
        )

        # Student creates their own research opportunity
        self.client.force_authenticate(user=self.student)
        student_list_create = reverse('student-opportunity-list')
        create_resp = self.client.post(
            student_list_create,
            {
                'title': 'Student-Led Edge Vision Prototype',
                'description': 'Looking for co-researchers for real-time edge inference.',
                'research_area': 'Computer Vision',
                'required_skills': ['Python', 'ONNX', 'OpenCV'],
                'max_teams': 1,
            },
            format='json',
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        stud_opp_id = create_resp.data['opportunity']['id']
        self.assertEqual(create_resp.data['opportunity']['poster_role'], PosterRole.STUDENT)
        self.assertIsNone(create_resp.data['opportunity']['faculty'])
        self.assertEqual(
            create_resp.data['opportunity']['student']['full_name'],
            'Sadia Ahmed',
        )

        # Immutable poster_role tampering blocked
        spoof_resp = self.client.post(
            student_list_create,
            self._opportunity_payload(poster_role=PosterRole.FACULTY),
            format='json',
        )
        self.assertEqual(spoof_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Unified discovery supports All / Faculty / Student filters & search
        all_resp = self.client.get(self.student_list_url)
        self.assertEqual(all_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(all_resp.data['counts'], {'all': 2, 'faculty': 1, 'student': 1})
        self.assertEqual(
            {o['id'] for o in all_resp.data['opportunities']},
            {faculty_opp.id, stud_opp_id},
        )

        faculty_only = self.client.get(self.student_list_url, {'poster_role': 'FACULTY'})
        self.assertEqual([o['id'] for o in faculty_only.data['opportunities']], [faculty_opp.id])

        student_only = self.client.get(self.student_list_url, {'poster_role': 'STUDENT'})
        self.assertEqual([o['id'] for o in student_only.data['opportunities']], [stud_opp_id])

        by_student_name = self.client.get(self.student_list_url, {'search': 'Sadia Ahmed'})
        self.assertEqual([o['id'] for o in by_student_name.data['opportunities']], [stud_opp_id])

        # Faculty or another student cannot edit/close/delete this student's opportunity
        student_detail_url = reverse('student-opportunity-detail', args=[stud_opp_id])
        student_status_url = reverse('student-opportunity-status', args=[stud_opp_id])
        for unauthorized in (self.student2, self.faculty1):
            self.client.force_authenticate(user=unauthorized)
            self.assertEqual(
                self.client.patch(student_detail_url, {'title': 'Hijack'}, format='json').status_code,
                status.HTTP_403_FORBIDDEN,
            )
            self.assertEqual(
                self.client.delete(student_detail_url).status_code,
                status.HTTP_403_FORBIDDEN,
            )

        # Owning student can edit, close, reopen, and delete
        self.client.force_authenticate(user=self.student)
        self.assertEqual(
            self.client.patch(student_detail_url, {'max_teams': 3}, format='json').status_code,
            status.HTTP_200_OK,
        )
        close_resp = self.client.patch(
            student_status_url,
            {'status': OpportunityStatus.CLOSED},
            format='json',
        )
        self.assertEqual(close_resp.data['opportunity']['status'], OpportunityStatus.CLOSED)

        # Closed student post is hidden from other users on discovery/detail
        self.client.force_authenticate(user=self.faculty1)
        self.assertEqual(
            self.client.get(reverse('research-opportunity-detail', args=[stud_opp_id])).status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # Owning student can delete their post
        self.client.force_authenticate(user=self.student)
        self.assertEqual(
            self.client.delete(student_detail_url).status_code,
            status.HTTP_204_NO_CONTENT,
        )

    def test_opportunity_applications_9th_semester_thesis_rule_and_notifications(self):
        junior_student = User.objects.create_user(
            email='junior.8th@university.edu',
            password='StudentPassword!2026',
            first_name='Tariq',
            last_name='Junior',
            role=UserRole.STUDENT,
        )
        StudentProfile.objects.create(
            user=junior_student,
            student_id='CSE-JUN-08',
            department='Computer Science',
            batch_or_semester='8th',
        )

        senior_student = User.objects.create_user(
            email='senior.9th@university.edu',
            password='StudentPassword!2026',
            first_name='Nabila',
            last_name='Senior',
            role=UserRole.STUDENT,
        )
        StudentProfile.objects.create(
            user=senior_student,
            student_id='CSE-SEN-09',
            department='Computer Science',
            batch_or_semester='9th',
        )

        opp = ResearchOpportunity.objects.create(
            poster_role=PosterRole.FACULTY,
            faculty=self.faculty1.faculty_profile,
            title='Confidential Computing for Cloud Inference',
            description='Thesis/Project research track.',
            research_area='Security',
            required_skills=['Rust', 'SGX'],
            max_teams=2,
            status=OpportunityStatus.OPEN,
        )
        apply_url = reverse('research-opportunity-apply', args=[opp.id])

        # self.student ('Fall 2026') & junior_student ('8th') cannot apply for THESIS
        for ineligible_user in (self.student, junior_student):
            self.client.force_authenticate(user=ineligible_user)
            bad_thesis = self.client.post(
                apply_url,
                {'application_type': 'THESIS', 'cover_message': 'Interested in thesis.'},
                format='json',
            )
            self.assertEqual(bad_thesis.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertIn('application_type', bad_thesis.data)

        # junior_student ('8th') CAN apply for PROJECT
        self.client.force_authenticate(user=junior_student)
        proj_app = self.client.post(
            apply_url,
            {'application_type': 'PROJECT', 'cover_message': 'Capstone project team application.'},
            format='json',
        )
        self.assertEqual(proj_app.status_code, status.HTTP_201_CREATED)
        self.assertEqual(proj_app.data['application']['application_type'], 'PROJECT')

        # senior_student ('9th') CAN apply for THESIS
        self.client.force_authenticate(user=senior_student)
        thesis_app = self.client.post(
            apply_url,
            {'application_type': 'THESIS', 'cover_message': '9th semester senior thesis proposal.'},
            format='json',
        )
        self.assertEqual(thesis_app.status_code, status.HTTP_201_CREATED)
        app_id = thesis_app.data['application']['id']
        self.assertEqual(thesis_app.data['application']['semester_number'], 9)

        # Duplicate active application rejected
        dup_app = self.client.post(
            apply_url,
            {'application_type': 'THESIS', 'cover_message': 'Duplicate.'},
            format='json',
        )
        self.assertEqual(dup_app.status_code, status.HTTP_400_BAD_REQUEST)

        # Owning faculty receives notification & sees received applications
        self.client.force_authenticate(user=self.faculty1)
        fac_notifs = self.client.get(reverse('notification-list')).data
        self.assertGreaterEqual(fac_notifs['unread_count'], 2)
        self.assertEqual(fac_notifs['notifications'][0]['notification_type'], 'OPPORTUNITY_APPLICATION')

        received = self.client.get(reverse('owner-application-list')).data
        self.assertEqual(len(received['applications']), 2)

        # Unrelated faculty cannot respond (403)
        self.client.force_authenticate(user=self.faculty2)
        self.assertEqual(
            self.client.post(
                reverse('opportunity-application-respond', args=[app_id]),
                {'action': 'ACCEPT'},
                format='json',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Faculty accept blocked cleanly while senior_student has no FORMED team yet
        self.client.force_authenticate(user=self.faculty1)
        no_team_acc = self.client.post(
            reverse('opportunity-application-respond', args=[app_id]),
            {'action': 'ACCEPT', 'reviewer_note': 'Need formed team first.'},
            format='json',
        )
        self.assertEqual(no_team_acc.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('formed team', str(no_team_acc.data).lower())

        # Create a FORMED 9th-semester team for senior_student, then faculty accepts
        from apps.accounts.models import CoordinatorProfile
        from apps.teams.models import DepartmentTeamPolicy, MembershipRole, Team, TeamMembership, TeamStatus

        DepartmentTeamPolicy.objects.create(
            department='Computer Science',
            min_team_size=2,
            max_team_size=4,
            require_same_department=True,
            is_active=True,
        )
        coord_user = User.objects.create_user(
            email='cs.coord.res@university.edu',
            password='CoordPassword!2026',
            first_name='Dept',
            last_name='Coord',
            role=UserRole.COORDINATOR,
        )
        cp = coord_user.coordinator_profile
        cp.department = 'Computer Science'
        cp.save(update_fields=['department', 'updated_at'])

        senior_peer = User.objects.create_user(
            email='senior.peer.9th@university.edu',
            password='StudentPassword!2026',
            first_name='Tariq',
            last_name='Senior',
            role=UserRole.STUDENT,
        )
        peer_profile = StudentProfile.objects.create(
            user=senior_peer,
            student_id='CSE-SEN-10',
            department='Computer Science',
            batch_or_semester='9th',
        )
        senior_profile = senior_student.student_profile
        formed_team = Team.objects.create(
            name='Confidential Cloud Squad',
            department='Computer Science',
            leader=senior_profile,
            status=TeamStatus.FORMED,
        )
        TeamMembership.objects.create(
            team=formed_team,
            student=senior_profile,
            role=MembershipRole.LEADER,
            is_active=True,
        )
        TeamMembership.objects.create(
            team=formed_team,
            student=peer_profile,
            role=MembershipRole.MEMBER,
            is_active=True,
        )

        # Owning faculty accepts thesis application -> auto-creates Project, reserves slot (FACULTY_ACCEPTED), notifies team & coordinator
        self.client.force_authenticate(user=self.faculty1)
        with self.captureOnCommitCallbacks(execute=True):
            acc = self.client.post(
                reverse('opportunity-application-respond', args=[app_id]),
                {'action': 'ACCEPT', 'reviewer_note': 'Welcome to the lab.'},
                format='json',
            )
        self.assertEqual(acc.status_code, status.HTTP_200_OK)
        self.assertEqual(acc.data['application']['status'], 'ACCEPTED')
        self.assertEqual(acc.data['project']['project_type'], 'THESIS')
        self.assertEqual(acc.data['project']['status'], 'SUPERVISION_PENDING')
        self.assertEqual(acc.data['project']['supervision_state'], 'PENDING_COORDINATOR')
        self.assertEqual(acc.data['supervision_request']['status'], 'FACULTY_ACCEPTED')
        self.assertEqual(acc.data['project']['supervisor']['reserved_load'], 1)
        self.assertEqual(acc.data['project']['supervisor']['used_slots'], 1)

        self.client.force_authenticate(user=senior_student)
        sen_notifs = self.client.get(reverse('notification-list')).data
        self.assertEqual(sen_notifs['unread_count'], 1)
        self.assertEqual(sen_notifs['notifications'][0]['notification_type'], 'APPLICATION_ACCEPTED')

        self.client.force_authenticate(user=coord_user)
        pending_queue = self.client.get(reverse('coordinator-pending-assignments')).data
        self.assertEqual(len(pending_queue['pending_assignments']), 1)
        self.assertEqual(pending_queue['pending_assignments'][0]['faculty']['reserved_load'], 1)

    def test_student_poster_accept_decline_with_auto_invite_and_admin_edit_delete_opportunity(self):
        from apps.accounts.models import NotificationType
        from apps.teams.models import MembershipRole, Team, TeamInvitation, TeamMembership, TeamStatus

        # Student1 leads a DRAFT team with open space; unattached applicant applies
        poster_team = Team.objects.create(
            name='Edge Vision Collective',
            department='Computer Science',
            leader=self.student.student_profile,
            status=TeamStatus.DRAFT,
        )
        TeamMembership.objects.create(
            team=poster_team,
            student=self.student.student_profile,
            role=MembershipRole.LEADER,
            is_active=True,
        )

        applicant_user = User.objects.create_user(
            email='applicant.student@university.edu',
            password='StudentPassword!2026',
            first_name='Rafiq',
            last_name='Hasan',
            role=UserRole.STUDENT,
        )
        applicant_profile = StudentProfile.objects.create(
            user=applicant_user,
            student_id='CSE-APP-22',
            department='Computer Science',
            batch_or_semester='9th',
        )

        declined_user = User.objects.create_user(
            email='declined.student@university.edu',
            password='StudentPassword!2026',
            first_name='Mina',
            last_name='Kabir',
            role=UserRole.STUDENT,
        )
        StudentProfile.objects.create(
            user=declined_user,
            student_id='CSE-DEC-23',
            department='Computer Science',
            batch_or_semester='8th',
        )

        student_opp = ResearchOpportunity.objects.create(
            poster_role=PosterRole.STUDENT,
            student=self.student.student_profile,
            title='Student Co-Research on Edge Transformers',
            description='Seeking teammates for collaborative thesis prototype.',
            research_area='Computer Vision',
            required_skills=['PyTorch', 'ONNX'],
            max_teams=1,
            status=OpportunityStatus.OPEN,
        )
        apply_url = reverse('research-opportunity-apply', args=[student_opp.id])

        # Two students apply
        self.client.force_authenticate(user=applicant_user)
        app1_resp = self.client.post(
            apply_url,
            {'application_type': 'THESIS', 'cover_message': 'Excited to contribute.'},
            format='json',
        )
        self.assertEqual(app1_resp.status_code, status.HTTP_201_CREATED)
        app1_id = app1_resp.data['application']['id']

        self.client.force_authenticate(user=declined_user)
        app2_resp = self.client.post(
            apply_url,
            {'application_type': 'PROJECT', 'cover_message': 'Project track application.'},
            format='json',
        )
        self.assertEqual(app2_resp.status_code, status.HTTP_201_CREATED)
        app2_id = app2_resp.data['application']['id']

        # Student poster receives notification routing directly to /opportunities/<id>
        self.client.force_authenticate(user=self.student)
        poster_notifs = self.client.get(reverse('notification-list')).data
        self.assertEqual(poster_notifs['unread_count'], 2)
        self.assertEqual(
            poster_notifs['notifications'][0]['link'],
            f'/opportunities/{student_opp.id}',
        )

        received_list = self.client.get(
            reverse('owner-application-list'),
            {'opportunity': student_opp.id},
        ).data
        self.assertEqual(len(received_list['applications']), 2)

        # Student poster declines app2 and accepts app1 (auto-sending team invite)
        dec_resp = self.client.post(
            reverse('opportunity-application-respond', args=[app2_id]),
            {'action': 'REJECT', 'reviewer_note': 'Team focus mismatch.'},
            format='json',
        )
        self.assertEqual(dec_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(dec_resp.data['application']['status'], 'REJECTED')

        acc_resp = self.client.post(
            reverse('opportunity-application-respond', args=[app1_id]),
            {'action': 'ACCEPT', 'reviewer_note': 'Welcome aboard!'},
            format='json',
        )
        self.assertEqual(acc_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(acc_resp.data['application']['status'], 'ACCEPTED')
        self.assertEqual(acc_resp.data['team_invite_status'], 'sent')
        self.assertTrue(
            TeamInvitation.objects.filter(
                team=poster_team,
                invitee=applicant_profile,
                status='PENDING',
            ).exists()
        )

        # Accepted applicant received both acceptance + team invitation notifications
        self.client.force_authenticate(user=applicant_user)
        app_notifs = self.client.get(reverse('notification-list')).data['notifications']
        notif_types = {n['notification_type'] for n in app_notifs}
        self.assertIn(NotificationType.APPLICATION_ACCEPTED, notif_types)
        self.assertIn(NotificationType.TEAM_INVITE, notif_types)

        # Admin can edit (PATCH & PUT) and delete any opportunity across the platform
        admin_user = User.objects.create_user(
            email='research.admin@university.edu',
            password='AdminPassword!2026',
            first_name='Super',
            last_name='Admin',
            role=UserRole.ADMIN,
        )
        self.client.force_authenticate(user=admin_user)
        detail_url = reverse('research-opportunity-detail', args=[student_opp.id])

        patch_resp = self.client.patch(
            detail_url,
            {'title': 'Moderated Student Edge Vision', 'max_teams': 2},
            format='json',
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            patch_resp.data['opportunity']['title'],
            'Moderated Student Edge Vision',
        )

        put_resp = self.client.put(
            detail_url,
            {
                'title': 'Updated via PUT by Admin',
                'description': 'Full admin replacement description.',
                'research_area': 'AI Systems',
                'required_skills': ['Python', 'TensorRT'],
                'max_teams': 3,
                'status': OpportunityStatus.CLOSED,
            },
            format='json',
        )
        self.assertEqual(put_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(put_resp.data['opportunity']['status'], OpportunityStatus.CLOSED)

        admin_list = self.client.get(
            self.student_list_url,
            {'include_closed': 'true'},
        ).data
        self.assertTrue(
            any(o['id'] == student_opp.id for o in admin_list['opportunities'])
        )

        del_resp = self.client.delete(detail_url)
        self.assertEqual(del_resp.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(ResearchOpportunity.objects.filter(pk=student_opp.id).exists())
