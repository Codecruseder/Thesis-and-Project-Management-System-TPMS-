from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from .models import CoordinatorProfile, FacultyProfile, StudentProfile, UserRole

User = get_user_model()


class Phase1AuthAndRBACTests(APITestCase):
    def setUp(self):
        self.register_url = reverse('auth-register')
        self.login_url = reverse('auth-login')
        self.logout_url = reverse('auth-logout')
        self.me_url = reverse('auth-me')
        self.csrf_url = reverse('auth-csrf')
        self.faculty_me_url = reverse('faculty-me')

    def _student_payload(self, **overrides):
        data = {
            'email': 'student1@university.edu',
            'password': 'StrongPassword!2026',
            'confirm_password': 'StrongPassword!2026',
            'first_name': 'Amina',
            'last_name': 'Rahman',
            'student_id': 'CSE-2026-001',
            'department': 'Computer Science',
            'batch_or_semester': 'Fall 2026',
        }
        data.update(overrides)
        return data

    def test_student_registration_creates_user_and_student_profile(self):
        response = self.client.post(
            self.register_url,
            self._student_payload(),
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        user = User.objects.get(email='student1@university.edu')
        self.assertEqual(user.role, UserRole.STUDENT)
        self.assertFalse(user.is_staff)
        self.assertFalse(user.is_superuser)
        self.assertTrue(user.check_password('StrongPassword!2026'))

        profile = StudentProfile.objects.get(user=user)
        self.assertEqual(profile.student_id, 'CSE-2026-001')
        self.assertEqual(profile.department, 'Computer Science')
        self.assertEqual(response.data['user']['role'], UserRole.STUDENT)
        self.assertEqual(
            response.data['user']['student_profile']['student_id'],
            'CSE-2026-001',
        )

    def test_registration_allows_6_char_password_matching_name_or_digits(self):
        # Allows password containing email/name with length 6
        resp1 = self.client.post(
            self.register_url,
            self._student_payload(
                email='amina.khan@gmail.com',
                first_name='Amina',
                student_id='CSE-2026-010',
                password='amina1',
                confirm_password='amina1',
            ),
            format='json',
        )
        self.assertEqual(resp1.status_code, status.HTTP_201_CREATED)

        # Allows 6-digit password (when not in common password list)
        resp2 = self.client.post(
            self.register_url,
            self._student_payload(
                email='digitstudent@gmail.com',
                student_id='CSE-2026-011',
                password='482915',
                confirm_password='482915',
            ),
            format='json',
        )
        self.assertEqual(resp2.status_code, status.HTTP_201_CREATED)

    def test_registration_rejects_password_under_6_chars(self):
        resp = self.client.post(
            self.register_url,
            self._student_payload(
                email='shortpw@gmail.com',
                student_id='CSE-2026-012',
                password='abc12',
                confirm_password='abc12',
            ),
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('password', resp.data)

    def test_public_registration_rejects_privileged_roles(self):
        for role in (
            UserRole.FACULTY,
            UserRole.COORDINATOR,
            UserRole.ADMIN,
            UserRole.DEFENSE_PANEL,
        ):
            response = self.client.post(
                self.register_url,
                self._student_payload(
                    email=f'{role.lower()}@university.edu',
                    student_id=f'ID-{role}',
                    role=role,
                ),
                format='json',
            )
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertIn('role', response.data)
            self.assertFalse(
                User.objects.filter(email=f'{role.lower()}@university.edu').exists()
            )

    def test_login_logout_and_current_user_flow(self):
        self.client.post(self.register_url, self._student_payload(), format='json')
        self.client.post(self.logout_url)

        unauth_me = self.client.get(self.me_url)
        self.assertEqual(unauth_me.status_code, status.HTTP_403_FORBIDDEN)

        login_resp = self.client.post(
            self.login_url,
            {'email': 'Student1@University.EDU', 'password': 'StrongPassword!2026'},
            format='json',
        )
        self.assertEqual(login_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(login_resp.data['user']['role'], UserRole.STUDENT)

        me_resp = self.client.get(self.me_url)
        self.assertEqual(me_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(me_resp.data['user']['email'], 'student1@university.edu')

        logout_resp = self.client.post(self.logout_url)
        self.assertEqual(logout_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get(self.me_url).status_code, status.HTTP_403_FORBIDDEN)

    def test_inactive_account_cannot_log_in(self):
        user = User.objects.create_user(
            email='inactive@university.edu',
            password='StrongPassword!2026',
            first_name='Inactive',
            last_name='User',
            role=UserRole.STUDENT,
            is_active=False,
        )
        self.assertFalse(user.is_active)

        response = self.client.post(
            self.login_url,
            {'email': 'inactive@university.edu', 'password': 'StrongPassword!2026'},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_user_cannot_change_own_role_or_privileges(self):
        self.client.post(self.register_url, self._student_payload(), format='json')

        resp = self.client.patch(
            self.me_url,
            {'first_name': 'Updated', 'role': UserRole.ADMIN},
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('role', resp.data)

        user = User.objects.get(email='student1@university.edu')
        self.assertEqual(user.role, UserRole.STUDENT)

        ok_resp = self.client.patch(
            self.me_url,
            {'first_name': 'Updated', 'department': 'Data Science'},
            format='json',
        )
        self.assertEqual(ok_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(ok_resp.data['user']['first_name'], 'Updated')
        self.assertEqual(
            ok_resp.data['user']['student_profile']['department'],
            'Data Science',
        )

    def test_student_cannot_access_privileged_endpoints(self):
        self.client.post(self.register_url, self._student_payload(), format='json')

        self.assertEqual(
            self.client.get(reverse('dashboard-student')).status_code,
            status.HTTP_200_OK,
        )
        for route_name in (
            'faculty-me',
            'dashboard-faculty',
            'dashboard-coordinator',
            'dashboard-admin',
            'dashboard-defense-panel',
        ):
            resp = self.client.get(reverse(route_name))
            self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)

    def test_faculty_auto_profile_and_self_management(self):
        faculty = User.objects.create_user(
            email='dr.karim@university.edu',
            password='FacultyPassword!2026',
            first_name='Tariq',
            last_name='Karim',
            role=UserRole.FACULTY,
        )
        # Signal automatically creates FacultyProfile and keeps staff separate
        self.assertTrue(FacultyProfile.objects.filter(user=faculty).exists())
        self.assertFalse(faculty.is_staff)

        self.client.force_authenticate(user=faculty)
        get_resp = self.client.get(self.faculty_me_url)
        self.assertEqual(get_resp.status_code, status.HTTP_200_OK)

        patch_resp = self.client.patch(
            self.faculty_me_url,
            {
                'department': 'Computer Science',
                'designation': 'Associate Professor',
                'biography': 'Researches distributed systems and ML.',
                'research_interests': ['Distributed Systems', 'Machine Learning', 'distributed systems'],
            },
            format='json',
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            patch_resp.data['faculty_profile']['research_interests'],
            ['Distributed Systems', 'Machine Learning'],
        )
        self.assertEqual(
            self.client.get(reverse('dashboard-faculty')).status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            self.client.get(reverse('dashboard-coordinator')).status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_role_dashboards_enforced_for_coordinator_admin_and_defense_panel(self):
        role_map = {
            UserRole.COORDINATOR: 'dashboard-coordinator',
            UserRole.ADMIN: 'dashboard-admin',
            UserRole.DEFENSE_PANEL: 'dashboard-defense-panel',
        }
        for role, own_route in role_map.items():
            user = User.objects.create_user(
                email=f'{role.lower()}@university.edu',
                password='RolePassword!2026',
                first_name=role.title(),
                last_name='Member',
                role=role,
            )
            self.assertFalse(user.is_staff)
            self.client.force_authenticate(user=user)
            self.assertEqual(self.client.get(reverse(own_route)).status_code, status.HTTP_200_OK)
            for other_role, other_route in role_map.items():
                if other_role != role:
                    self.assertEqual(
                        self.client.get(reverse(other_route)).status_code,
                        status.HTTP_403_FORBIDDEN,
                    )

    def test_csrf_protection_enforced_for_session_requests(self):
        csrf_client = APIClient(enforce_csrf_checks=True)
        # Missing CSRF token on login POST should fail with 403
        blocked = csrf_client.post(
            self.login_url,
            {'email': 'nobody@university.edu', 'password': 'x'},
            format='json',
        )
        self.assertEqual(blocked.status_code, status.HTTP_403_FORBIDDEN)

        # Obtaining CSRF cookie and sending X-CSRFToken allows registration
        csrf_client.get(self.csrf_url)
        csrf_token = csrf_client.cookies['csrftoken'].value
        allowed = csrf_client.post(
            self.register_url,
            self._student_payload(
                email='csrfstudent@university.edu',
                student_id='CSE-CSRF-01',
            ),
            format='json',
            HTTP_X_CSRFTOKEN=csrf_token,
        )
        self.assertEqual(allowed.status_code, status.HTTP_201_CREATED)

        # Authenticated state-changing request without CSRF token is blocked (403)
        blocked_patch = csrf_client.patch(
            self.me_url,
            {'first_name': 'Tamper'},
            format='json',
        )
        self.assertEqual(blocked_patch.status_code, status.HTTP_403_FORBIDDEN)

        # Sending the active csrftoken succeeds (200)
        active_csrf = csrf_client.cookies['csrftoken'].value
        allowed_patch = csrf_client.patch(
            self.me_url,
            {'first_name': 'Verified'},
            format='json',
            HTTP_X_CSRFTOKEN=active_csrf,
        )
        self.assertEqual(allowed_patch.status_code, status.HTTP_200_OK)
        self.assertEqual(allowed_patch.data['user']['first_name'], 'Verified')


class FacultyDirectoryTests(APITestCase):
    def setUp(self):
        self.list_url = reverse('faculty-list')
        self.student = User.objects.create_user(
            email='dir.student@university.edu',
            password='pass1234',
            first_name='Sadia',
            last_name='Ahmed',
            role=UserRole.STUDENT,
        )
        StudentProfile.objects.create(
            user=self.student,
            student_id='CSE-DIR-01',
            department='Computer Science',
            batch_or_semester='Fall 2026',
        )

        self.faculty1 = User.objects.create_user(
            email='dr.karim@university.edu',
            password='pass1234',
            first_name='Tariq',
            last_name='Karim',
            role=UserRole.FACULTY,
        )
        self.profile1 = self.faculty1.faculty_profile
        self.profile1.department = 'Computer Science'
        self.profile1.designation = 'Associate Professor'
        self.profile1.biography = 'Focuses on distributed systems and cloud reliability.'
        self.profile1.research_interests = ['Distributed Systems', 'Cloud Computing']
        self.profile1.save()

        self.faculty2 = User.objects.create_user(
            email='dr.nasrin@university.edu',
            password='pass1234',
            first_name='Nasrin',
            last_name='Sultana',
            role=UserRole.FACULTY,
        )
        self.profile2 = self.faculty2.faculty_profile
        self.profile2.department = 'Electrical Engineering'
        self.profile2.designation = 'Assistant Professor'
        self.profile2.biography = 'Works on embedded AI and signal processing.'
        self.profile2.research_interests = ['Machine Learning', 'Embedded AI']
        self.profile2.save()

        self.inactive_faculty = User.objects.create_user(
            email='retired@university.edu',
            password='pass1234',
            first_name='Retired',
            last_name='Prof',
            role=UserRole.FACULTY,
            is_active=False,
        )

    def test_unauthenticated_user_cannot_access_faculty_directory(self):
        self.assertEqual(self.client.get(self.list_url).status_code, status.HTTP_403_FORBIDDEN)
        detail_url = reverse('faculty-detail', args=[self.profile1.id])
        self.assertEqual(self.client.get(detail_url).status_code, status.HTTP_403_FORBIDDEN)

    def test_student_can_list_active_faculty_only(self):
        self.client.force_authenticate(user=self.student)
        resp = self.client.get(self.list_url)
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        emails = [item['email'] for item in resp.data['faculty']]
        self.assertEqual(len(emails), 2)
        self.assertIn('dr.karim@university.edu', emails)
        self.assertIn('dr.nasrin@university.edu', emails)
        self.assertNotIn('retired@university.edu', emails)

    def test_student_can_search_faculty_by_name_and_research_interest(self):
        self.client.force_authenticate(user=self.student)

        by_full_name = self.client.get(self.list_url, {'search': 'Tariq Karim'})
        self.assertEqual(by_full_name.status_code, status.HTTP_200_OK)
        self.assertEqual(len(by_full_name.data['faculty']), 1)
        self.assertEqual(by_full_name.data['faculty'][0]['id'], self.profile1.id)

        by_interest = self.client.get(self.list_url, {'search': 'machine learning'})
        self.assertEqual(by_interest.status_code, status.HTTP_200_OK)
        self.assertEqual(len(by_interest.data['faculty']), 1)
        self.assertEqual(by_interest.data['faculty'][0]['id'], self.profile2.id)

        by_department = self.client.get(
            self.list_url,
            {'department': 'Electrical Engineering'},
        )
        self.assertEqual(by_department.status_code, status.HTTP_200_OK)
        self.assertEqual(len(by_department.data['faculty']), 1)
        self.assertEqual(by_department.data['faculty'][0]['id'], self.profile2.id)

        no_match = self.client.get(self.list_url, {'search': 'Quantum Biology'})
        self.assertEqual(no_match.status_code, status.HTTP_200_OK)
        self.assertEqual(no_match.data['faculty'], [])

    def test_student_can_view_active_faculty_detail_but_not_inactive(self):
        self.client.force_authenticate(user=self.student)

        detail_url = reverse('faculty-detail', args=[self.profile1.id])
        resp = self.client.get(detail_url)
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data['faculty']['full_name'], 'Tariq Karim')
        self.assertEqual(
            resp.data['faculty']['research_interests'],
            ['Distributed Systems', 'Cloud Computing'],
        )

        inactive_url = reverse('faculty-detail', args=[self.inactive_faculty.faculty_profile.id])
        inactive_resp = self.client.get(inactive_url)
        self.assertEqual(inactive_resp.status_code, status.HTTP_404_NOT_FOUND)


class FacultyManagementTests(APITestCase):
    def setUp(self):
        self.manage_list_url = reverse('faculty-management-list')

        self.admin = User.objects.create_user(
            email='admin@university.edu',
            password='AdminPassword!2026',
            first_name='System',
            last_name='Admin',
            role=UserRole.ADMIN,
        )
        self.cs_coordinator = User.objects.create_user(
            email='coord.cs@university.edu',
            password='CoordPassword!2026',
            first_name='Imran',
            last_name='Chowdhury',
            role=UserRole.COORDINATOR,
        )
        coord_profile = self.cs_coordinator.coordinator_profile
        coord_profile.department = 'Computer Science'
        coord_profile.save()

        self.unassigned_coordinator = User.objects.create_user(
            email='coord.unassigned@university.edu',
            password='CoordPassword!2026',
            first_name='Unassigned',
            last_name='Coord',
            role=UserRole.COORDINATOR,
        )

        self.student = User.objects.create_user(
            email='student.mgrtest@university.edu',
            password='StudentPassword!2026',
            first_name='Riya',
            last_name='Das',
            role=UserRole.STUDENT,
        )
        self.defense_user = User.objects.create_user(
            email='panel@university.edu',
            password='PanelPassword!2026',
            first_name='Panel',
            last_name='Member',
            role=UserRole.DEFENSE_PANEL,
        )

        self.cs_faculty = User.objects.create_user(
            email='cs.prof@university.edu',
            password='FacultyPassword!2026',
            first_name='Tariq',
            last_name='Karim',
            role=UserRole.FACULTY,
        )
        self.cs_profile = self.cs_faculty.faculty_profile
        self.cs_profile.department = 'Computer Science'
        self.cs_profile.designation = 'Associate Professor'
        self.cs_profile.save()

        self.ee_faculty = User.objects.create_user(
            email='ee.prof@university.edu',
            password='FacultyPassword!2026',
            first_name='Nasrin',
            last_name='Sultana',
            role=UserRole.FACULTY,
        )
        self.ee_profile = self.ee_faculty.faculty_profile
        self.ee_profile.department = 'Electrical Engineering'
        self.ee_profile.designation = 'Assistant Professor'
        self.ee_profile.save()

    def _create_payload(self, **overrides):
        data = {
            'first_name': 'Farhana',
            'last_name': 'Kabir',
            'email': 'farhana.kabir@university.edu',
            'department': 'Computer Science',
            'designation': 'Lecturer',
            'password': 'farhana123',
        }
        data.update(overrides)
        return data

    def test_unauthorized_roles_cannot_access_faculty_management(self):
        detail_url = reverse('faculty-management-detail', args=[self.cs_profile.id])
        status_url = reverse('faculty-management-status', args=[self.cs_profile.id])

        # Unauthenticated
        self.assertEqual(self.client.get(self.manage_list_url).status_code, status.HTTP_403_FORBIDDEN)

        for user in (self.student, self.cs_faculty, self.defense_user):
            self.client.force_authenticate(user=user)
            self.assertEqual(self.client.get(self.manage_list_url).status_code, status.HTTP_403_FORBIDDEN)
            self.assertEqual(
                self.client.post(self.manage_list_url, self._create_payload(), format='json').status_code,
                status.HTTP_403_FORBIDDEN,
            )
            self.assertEqual(self.client.get(detail_url).status_code, status.HTTP_403_FORBIDDEN)
            self.assertEqual(
                self.client.patch(status_url, {'is_active': False}, format='json').status_code,
                status.HTTP_403_FORBIDDEN,
            )

    def test_unassigned_coordinator_fails_closed(self):
        self.assertTrue(CoordinatorProfile.objects.filter(user=self.unassigned_coordinator).exists())
        self.client.force_authenticate(user=self.unassigned_coordinator)

        self.assertEqual(self.client.get(self.manage_list_url).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            self.client.post(self.manage_list_url, self._create_payload(), format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.patch(
                reverse('faculty-management-detail', args=[self.cs_profile.id]),
                {'designation': 'Professor'},
                format='json',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_admin_can_create_faculty_and_password_is_validated_and_hidden(self):
        self.client.force_authenticate(user=self.admin)
        resp = self.client.post(
            self.manage_list_url,
            self._create_payload(),
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        faculty_data = resp.data['faculty']
        self.assertEqual(faculty_data['email'], 'farhana.kabir@university.edu')
        self.assertEqual(faculty_data['department'], 'Computer Science')
        self.assertEqual(faculty_data['designation'], 'Lecturer')
        self.assertTrue(faculty_data['is_active'])
        self.assertNotIn('password', faculty_data)

        created_user = User.objects.get(email='farhana.kabir@university.edu')
        self.assertEqual(created_user.role, UserRole.FACULTY)
        self.assertFalse(created_user.is_staff)
        self.assertFalse(created_user.is_superuser)
        self.assertTrue(created_user.check_password('farhana123'))
        self.assertEqual(created_user.faculty_profile.department, 'Computer Science')

        # Duplicate email rejected (case-insensitive)
        dup = self.client.post(
            self.manage_list_url,
            self._create_payload(email='FARHANA.KABIR@university.edu'),
            format='json',
        )
        self.assertEqual(dup.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('email', dup.data)

        # Short password (< 6) rejected
        short_pw = self.client.post(
            self.manage_list_url,
            self._create_payload(email='short@university.edu', password='12345'),
            format='json',
        )
        self.assertEqual(short_pw.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('password', short_pw.data)

    def test_coordinator_restricted_to_authorized_department(self):
        self.client.force_authenticate(user=self.cs_coordinator)

        # Sees only Computer Science faculty
        list_resp = self.client.get(self.manage_list_url)
        self.assertEqual(list_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(list_resp.data['authorized_department'], 'Computer Science')
        emails = [item['email'] for item in list_resp.data['faculty']]
        self.assertEqual(emails, ['cs.prof@university.edu'])

        # Can create faculty in Computer Science
        create_cs = self.client.post(
            self.manage_list_url,
            self._create_payload(department='Computer Science'),
            format='json',
        )
        self.assertEqual(create_cs.status_code, status.HTTP_201_CREATED)

        # Blocked from creating faculty in another department
        create_ee = self.client.post(
            self.manage_list_url,
            self._create_payload(
                email='other.ee@university.edu',
                department='Electrical Engineering',
            ),
            format='json',
        )
        self.assertEqual(create_ee.status_code, status.HTTP_403_FORBIDDEN)

        # Blocked from viewing/editing/deactivating EE faculty
        ee_detail = reverse('faculty-management-detail', args=[self.ee_profile.id])
        ee_status = reverse('faculty-management-status', args=[self.ee_profile.id])
        self.assertEqual(self.client.get(ee_detail).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            self.client.patch(ee_detail, {'designation': 'Professor'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.patch(ee_status, {'is_active': False}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Blocked from moving CS faculty into another department
        cs_detail = reverse('faculty-management-detail', args=[self.cs_profile.id])
        move_resp = self.client.patch(
            cs_detail,
            {'department': 'Electrical Engineering'},
            format='json',
        )
        self.assertEqual(move_resp.status_code, status.HTTP_403_FORBIDDEN)

    def test_admin_can_edit_and_search_and_filter_faculty(self):
        self.client.force_authenticate(user=self.admin)

        detail_url = reverse('faculty-management-detail', args=[self.cs_profile.id])
        patch_resp = self.client.patch(
            detail_url,
            {
                'first_name': 'Tariqul',
                'last_name': 'Karim',
                'department': 'Data Science',
                'designation': 'Professor',
                'biography': 'Updated bio.',
                'research_interests': ['AI Safety', 'Distributed Systems', 'ai safety'],
            },
            format='json',
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_resp.data['faculty']['full_name'], 'Tariqul Karim')
        self.assertEqual(patch_resp.data['faculty']['department'], 'Data Science')
        self.assertEqual(
            patch_resp.data['faculty']['research_interests'],
            ['AI Safety', 'Distributed Systems'],
        )

        # Immutable role rejected
        bad_patch = self.client.patch(detail_url, {'role': UserRole.ADMIN}, format='json')
        self.assertEqual(bad_patch.status_code, status.HTTP_400_BAD_REQUEST)

        # Search by email & filter by department
        search_resp = self.client.get(self.manage_list_url, {'search': 'ee.prof@'})
        self.assertEqual(len(search_resp.data['faculty']), 1)
        self.assertEqual(search_resp.data['faculty'][0]['id'], self.ee_profile.id)

        dept_resp = self.client.get(self.manage_list_url, {'department': 'Data Science'})
        self.assertEqual(len(dept_resp.data['faculty']), 1)
        self.assertEqual(dept_resp.data['faculty'][0]['id'], self.cs_profile.id)

    def test_deactivate_and_reactivate_preserves_records_and_updates_directory(self):
        self.client.force_authenticate(user=self.admin)
        status_url = reverse('faculty-management-status', args=[self.cs_profile.id])

        # Deactivate
        deact = self.client.patch(status_url, {'is_active': False}, format='json')
        self.assertEqual(deact.status_code, status.HTTP_200_OK)
        self.assertFalse(deact.data['faculty']['is_active'])

        # Records remain in DB
        self.cs_faculty.refresh_from_db()
        self.assertFalse(self.cs_faculty.is_active)
        self.assertTrue(FacultyProfile.objects.filter(pk=self.cs_profile.id).exists())

        # Filter inactive works in management
        inactive_list = self.client.get(self.manage_list_url, {'status': 'inactive'})
        self.assertEqual(
            [item['id'] for item in inactive_list.data['faculty']],
            [self.cs_profile.id],
        )

        # Hidden from student directory while inactive
        self.client.force_authenticate(user=self.student)
        dir_resp = self.client.get(reverse('faculty-list'))
        self.assertNotIn(self.cs_profile.id, [f['id'] for f in dir_resp.data['faculty']])

        # Reactivate
        self.client.force_authenticate(user=self.admin)
        react = self.client.patch(status_url, {'is_active': True}, format='json')
        self.assertEqual(react.status_code, status.HTTP_200_OK)
        self.assertTrue(react.data['faculty']['is_active'])

        # Restored in student directory
        self.client.force_authenticate(user=self.student)
        dir_resp2 = self.client.get(reverse('faculty-list'))
        self.assertIn(self.cs_profile.id, [f['id'] for f in dir_resp2.data['faculty']])
