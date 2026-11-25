from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import StudentProfile, UserRole

from .models import OpportunityStatus, ResearchOpportunity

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
