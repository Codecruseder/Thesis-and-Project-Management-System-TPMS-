from io import BytesIO
import re
import tempfile

from django.contrib.auth import get_user_model
from django.core import mail
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from PIL import Image
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from apps.research.models import OpportunityStatus, ResearchOpportunity

from .models import CoordinatorProfile, FacultyProfile, StudentProfile, UserRole

User = get_user_model()


class Phase1AuthAndRBACTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.register_url = reverse('auth-register')
        self.verify_email_url = reverse('auth-verify-email')
        self.login_url = reverse('auth-login')
        self.logout_url = reverse('auth-logout')
        self.me_url = reverse('auth-me')
        self.csrf_url = reverse('auth-csrf')
        self.faculty_me_url = reverse('faculty-me')

    def _extract_code(self) -> str:
        body = mail.outbox[-1].body
        match = re.search(r'\b(\d{6})\b', body)
        self.assertIsNotNone(match, f'Expected 6-digit code in email body:\n{body}')
        return match.group(1)

    def _extract_token(self) -> str:
        body = mail.outbox[-1].body
        match = re.search(r'token=([A-Za-z0-9\-_]+)', body)
        self.assertIsNotNone(match, f'Expected token link in email body:\n{body}')
        return match.group(1)

    def _register_verify_and_login(self, client=None, csrf_token=None, **overrides):
        c = client or self.client
        extra = {'HTTP_X_CSRFTOKEN': csrf_token} if csrf_token else {}
        payload = self._student_payload(**overrides)
        reg = c.post(self.register_url, payload, format='json', **extra)
        self.assertEqual(reg.status_code, status.HTTP_201_CREATED)
        code = self._extract_code()
        ver = c.post(
            self.verify_email_url,
            {'email': payload['email'], 'code': code},
            format='json',
            **extra,
        )
        self.assertEqual(ver.status_code, status.HTTP_200_OK)
        login_resp = c.post(
            self.login_url,
            {'email': payload['email'], 'password': payload['password']},
            format='json',
            **extra,
        )
        self.assertEqual(login_resp.status_code, status.HTTP_200_OK)
        return reg, ver, login_resp

    def _student_payload(self, **overrides):
        data = {
            'email': 'student1@gmail.com',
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
        self.assertTrue(response.data['verification_required'])
        user = User.objects.get(email='student1@gmail.com')
        self.assertEqual(user.role, UserRole.STUDENT)
        self.assertFalse(user.is_staff)
        self.assertFalse(user.is_superuser)
        self.assertFalse(user.is_active)
        self.assertFalse(user.is_email_verified)
        self.assertTrue(user.check_password('StrongPassword!2026'))

        profile = StudentProfile.objects.get(user=user)
        self.assertEqual(profile.student_id, 'CSE-2026-001')
        self.assertEqual(profile.department, 'Computer Science')

        # Must not be auto-logged in before verification
        self.assertEqual(self.client.get(self.me_url).status_code, status.HTTP_403_FORBIDDEN)
        blocked_login = self.client.post(
            self.login_url,
            {'email': 'student1@gmail.com', 'password': 'StrongPassword!2026'},
            format='json',
        )
        self.assertEqual(blocked_login.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(blocked_login.data['code'], 'EMAIL_NOT_VERIFIED')

        # Verifying with 6-digit code activates account and enables login
        code = self._extract_code()
        ver = self.client.post(
            self.verify_email_url,
            {'email': 'student1@gmail.com', 'code': code},
            format='json',
        )
        self.assertEqual(ver.status_code, status.HTTP_200_OK)
        user.refresh_from_db()
        self.assertTrue(user.is_active)
        self.assertTrue(user.is_email_verified)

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
                    email=f"{role.lower().replace('_', '')}user@gmail.com",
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
        self._register_verify_and_login()
        self.client.post(self.logout_url)

        unauth_me = self.client.get(self.me_url)
        self.assertEqual(unauth_me.status_code, status.HTTP_403_FORBIDDEN)

        login_resp = self.client.post(
            self.login_url,
            {'email': 'Student1@Gmail.COM', 'password': 'StrongPassword!2026'},
            format='json',
        )
        self.assertEqual(login_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(login_resp.data['user']['role'], UserRole.STUDENT)

        me_resp = self.client.get(self.me_url)
        self.assertEqual(me_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(me_resp.data['user']['email'], 'student1@gmail.com')

        logout_resp = self.client.post(self.logout_url)
        self.assertEqual(logout_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get(self.me_url).status_code, status.HTTP_403_FORBIDDEN)

    def test_student_can_log_in_with_email_or_student_id(self):
        payload = self._student_payload(
            student_id='CSE-2026-099',
            email='student99@gmail.com',
            recovery_email='Recovery99@Gmail.com',
        )
        reg_resp, _, login_resp = self._register_verify_and_login(**payload)
        self.assertEqual(reg_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(login_resp.data['user']['recovery_email'], 'recovery99@gmail.com')
        self.client.post(self.logout_url)

        # Login with lowercase student ID via identifier field
        id_resp = self.client.post(
            self.login_url,
            {'identifier': 'cse-2026-099', 'password': 'StrongPassword!2026'},
            format='json',
        )
        self.assertEqual(id_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(id_resp.data['user']['email'], 'student99@gmail.com')
        self.client.post(self.logout_url)

        # Login with student ID via legacy email field
        legacy_resp = self.client.post(
            self.login_url,
            {'email': 'CSE-2026-099', 'password': 'StrongPassword!2026'},
            format='json',
        )
        self.assertEqual(legacy_resp.status_code, status.HTTP_200_OK)
        self.client.post(self.logout_url)

        # Login with Gmail email via identifier field
        gmail_resp = self.client.post(
            self.login_url,
            {'identifier': 'Student99@Gmail.com', 'password': 'StrongPassword!2026'},
            format='json',
        )
        self.assertEqual(gmail_resp.status_code, status.HTTP_200_OK)
        self.client.post(self.logout_url)

        # Wrong password rejected
        bad_resp = self.client.post(
            self.login_url,
            {'identifier': 'CSE-2026-099', 'password': 'WrongPassword!'},
            format='json',
        )
        self.assertEqual(bad_resp.status_code, status.HTTP_401_UNAUTHORIZED)

        # Inactive student rejected even when signing in by student ID
        user = User.objects.get(email='student99@gmail.com')
        user.is_active = False
        user.save(update_fields=['is_active'])
        inactive_resp = self.client.post(
            self.login_url,
            {'identifier': 'CSE-2026-099', 'password': 'StrongPassword!2026'},
            format='json',
        )
        self.assertEqual(inactive_resp.status_code, status.HTTP_403_FORBIDDEN)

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
        self._register_verify_and_login()

        resp = self.client.patch(
            self.me_url,
            {'first_name': 'Updated', 'role': UserRole.ADMIN},
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('role', resp.data)

        user = User.objects.get(email='student1@gmail.com')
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
        self._register_verify_and_login()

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

        # Obtaining CSRF cookie and sending X-CSRFToken allows registration + verify + login
        csrf_client.get(self.csrf_url)
        csrf_token = csrf_client.cookies['csrftoken'].value
        allowed, _, _ = self._register_verify_and_login(
            client=csrf_client,
            csrf_token=csrf_token,
            email='csrfstudent@gmail.com',
            student_id='CSE-CSRF-01',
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

    def test_faculty_can_list_and_view_active_faculty_directory(self):
        self.client.force_authenticate(user=self.faculty1)

        list_resp = self.client.get(self.list_url)
        self.assertEqual(list_resp.status_code, status.HTTP_200_OK)
        emails = [item['email'] for item in list_resp.data['faculty']]
        self.assertEqual(len(emails), 2)
        self.assertIn('dr.karim@university.edu', emails)
        self.assertIn('dr.nasrin@university.edu', emails)
        self.assertNotIn('retired@university.edu', emails)

        filtered_resp = self.client.get(self.list_url, {'department': 'Electrical Engineering'})
        self.assertEqual(filtered_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(filtered_resp.data['faculty']), 1)
        self.assertEqual(filtered_resp.data['faculty'][0]['id'], self.profile2.id)

        detail_url = reverse('faculty-detail', args=[self.profile2.id])
        detail_resp = self.client.get(detail_url)
        self.assertEqual(detail_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(detail_resp.data['faculty']['full_name'], 'Nasrin Sultana')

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


def _make_test_image_file(
    name: str = 'avatar.png',
    image_format: str = 'PNG',
    content_type: str = 'image/png',
    color: str = 'navy',
) -> SimpleUploadedFile:
    buf = BytesIO()
    img = Image.new('RGB', (48, 48), color=color)
    img.save(buf, format=image_format)
    return SimpleUploadedFile(name=name, content=buf.getvalue(), content_type=content_type)


class ProfilePictureTests(APITestCase):
    def setUp(self):
        self._temp_media = tempfile.TemporaryDirectory()
        self._media_override = override_settings(MEDIA_ROOT=self._temp_media.name)
        self._media_override.enable()
        self.addCleanup(self._media_override.disable)
        self.addCleanup(self._temp_media.cleanup)

        self.student_picture_url = reverse('auth-me-picture')
        self.faculty_picture_url = reverse('faculty-me-picture')
        self.me_url = reverse('auth-me')
        self.faculty_me_url = reverse('faculty-me')

        self.student = User.objects.create_user(
            email='pic.student@university.edu',
            password='StrongPassword!2026',
            first_name='Sadia',
            last_name='Islam',
            role=UserRole.STUDENT,
        )
        self.student_profile = StudentProfile.objects.create(
            user=self.student,
            student_id='CSE-2026-501',
            department='Computer Science',
            batch_or_semester='Spring 2026',
        )

        self.faculty = User.objects.create_user(
            email='pic.faculty@university.edu',
            password='StrongPassword!2026',
            first_name='Tariq',
            last_name='Hasan',
            role=UserRole.FACULTY,
        )
        self.faculty_profile, _ = FacultyProfile.objects.update_or_create(
            user=self.faculty,
            defaults={
                'department': 'Computer Science',
                'designation': 'Associate Professor',
            },
        )

        self.other_faculty = User.objects.create_user(
            email='pic.faculty2@university.edu',
            password='StrongPassword!2026',
            first_name='Nadia',
            last_name='Ahmed',
            role=UserRole.FACULTY,
        )
        self.other_faculty_profile, _ = FacultyProfile.objects.update_or_create(
            user=self.other_faculty,
            defaults={
                'department': 'Electrical Engineering',
                'designation': 'Assistant Professor',
            },
        )

        self.admin = User.objects.create_user(
            email='pic.admin@university.edu',
            password='StrongPassword!2026',
            first_name='System',
            last_name='Admin',
            role=UserRole.ADMIN,
        )

        self.opportunity = ResearchOpportunity.objects.create(
            faculty=self.faculty_profile,
            title='Explainable Healthcare Vision',
            description='Deep vision diagnostics.',
            research_area='Computer Vision',
            required_skills=['Python', 'PyTorch'],
            max_teams=2,
            status=OpportunityStatus.OPEN,
        )

    def test_student_can_upload_replace_and_remove_profile_picture(self):
        self.client.force_authenticate(user=self.student)

        upload_resp = self.client.post(
            self.student_picture_url,
            {'profile_picture': _make_test_image_file('student1.png', 'PNG', 'image/png')},
            format='multipart',
        )
        self.assertEqual(upload_resp.status_code, status.HTTP_200_OK)
        first_url = upload_resp.data['user']['student_profile']['profile_picture']
        self.assertIsNotNone(first_url)
        self.assertTrue(first_url.startswith('/media/profile_pictures/students/'))

        self.student_profile.refresh_from_db()
        first_storage_name = self.student_profile.profile_picture.name
        self.assertTrue(self.student_profile.profile_picture.storage.exists(first_storage_name))

        # Replace with a WebP file and ensure old file is cleaned up
        replace_resp = self.client.post(
            self.student_picture_url,
            {'profile_picture': _make_test_image_file('student2.webp', 'WEBP', 'image/webp', 'blue')},
            format='multipart',
        )
        self.assertEqual(replace_resp.status_code, status.HTTP_200_OK)
        second_url = replace_resp.data['user']['student_profile']['profile_picture']
        self.assertNotEqual(first_url, second_url)
        self.student_profile.refresh_from_db()
        second_storage_name = self.student_profile.profile_picture.name
        self.assertFalse(self.student_profile.profile_picture.storage.exists(first_storage_name))
        self.assertTrue(self.student_profile.profile_picture.storage.exists(second_storage_name))

        # Remove picture
        delete_resp = self.client.delete(self.student_picture_url)
        self.assertEqual(delete_resp.status_code, status.HTTP_200_OK)
        self.assertIsNone(delete_resp.data['user']['student_profile']['profile_picture'])
        self.student_profile.refresh_from_db()
        self.assertFalse(bool(self.student_profile.profile_picture))

    def test_faculty_picture_upload_appears_in_directory_management_and_opportunities(self):
        self.client.force_authenticate(user=self.faculty)

        upload_resp = self.client.post(
            self.faculty_picture_url,
            {'profile_picture': _make_test_image_file('faculty.jpg', 'JPEG', 'image/jpeg')},
            format='multipart',
        )
        self.assertEqual(upload_resp.status_code, status.HTTP_200_OK)
        pic_url = upload_resp.data['faculty_profile']['profile_picture']
        self.assertTrue(pic_url.startswith('/media/profile_pictures/faculty/'))
        self.assertEqual(
            upload_resp.data['user']['faculty_profile']['profile_picture'],
            pic_url,
        )

        # Ensure other faculty profile remains untouched
        self.other_faculty_profile.refresh_from_db()
        self.assertFalse(bool(self.other_faculty_profile.profile_picture))

        # Student sees picture in directory, detail, and opportunity endpoints
        self.client.force_authenticate(user=self.student)
        dir_list = self.client.get(reverse('faculty-list'))
        matching = [item for item in dir_list.data['faculty'] if item['id'] == self.faculty_profile.id]
        self.assertEqual(matching[0]['profile_picture'], pic_url)

        dir_detail = self.client.get(reverse('faculty-detail', args=[self.faculty_profile.id]))
        self.assertEqual(dir_detail.data['faculty']['profile_picture'], pic_url)

        opp_detail = self.client.get(reverse('research-opportunity-detail', args=[self.opportunity.id]))
        self.assertEqual(opp_detail.data['opportunity']['faculty']['profile_picture'], pic_url)

        # Admin sees picture in faculty management
        self.client.force_authenticate(user=self.admin)
        manage_list = self.client.get(reverse('faculty-management-list'))
        managed = [item for item in manage_list.data['faculty'] if item['id'] == self.faculty_profile.id]
        self.assertEqual(managed[0]['profile_picture'], pic_url)

        # Faculty can remove own picture
        self.client.force_authenticate(user=self.faculty)
        remove_resp = self.client.delete(self.faculty_picture_url)
        self.assertEqual(remove_resp.status_code, status.HTTP_200_OK)
        self.assertIsNone(remove_resp.data['faculty_profile']['profile_picture'])

    def test_profile_picture_rejects_invalid_format_and_oversized_files(self):
        self.client.force_authenticate(user=self.student)

        bad_ext = SimpleUploadedFile(
            'notes.txt',
            b'not an image file',
            content_type='text/plain',
        )
        ext_resp = self.client.post(
            self.student_picture_url,
            {'profile_picture': bad_ext},
            format='multipart',
        )
        self.assertEqual(ext_resp.status_code, status.HTTP_400_BAD_REQUEST)

        disguised_png = SimpleUploadedFile(
            'fake.png',
            b'this is plain text pretending to be png',
            content_type='image/png',
        )
        fake_resp = self.client.post(
            self.student_picture_url,
            {'profile_picture': disguised_png},
            format='multipart',
        )
        self.assertEqual(fake_resp.status_code, status.HTTP_400_BAD_REQUEST)

        oversized_file = SimpleUploadedFile(
            'huge.png',
            b'x' * (2 * 1024 * 1024 + 10),
            content_type='image/png',
        )
        size_resp = self.client.post(
            self.student_picture_url,
            {'profile_picture': oversized_file},
            format='multipart',
        )
        self.assertEqual(size_resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_profile_picture_endpoint_permissions_enforced(self):
        image = _make_test_image_file('test.png', 'PNG', 'image/png')

        # Unauthenticated blocked
        unauth_resp = self.client.post(
            self.student_picture_url,
            {'profile_picture': image},
            format='multipart',
        )
        self.assertEqual(unauth_resp.status_code, status.HTTP_403_FORBIDDEN)

        # Student cannot hit faculty picture endpoint
        self.client.force_authenticate(user=self.student)
        student_to_faculty = self.client.post(
            self.faculty_picture_url,
            {'profile_picture': _make_test_image_file('s2f.png', 'PNG', 'image/png')},
            format='multipart',
        )
        self.assertEqual(student_to_faculty.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            self.client.delete(self.faculty_picture_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Faculty cannot hit student picture endpoint
        self.client.force_authenticate(user=self.faculty)
        faculty_to_student = self.client.post(
            self.student_picture_url,
            {'profile_picture': _make_test_image_file('f2s.png', 'PNG', 'image/png')},
            format='multipart',
        )
        self.assertEqual(faculty_to_student.status_code, status.HTTP_403_FORBIDDEN)

        # Admin cannot upload through student/faculty endpoints
        self.client.force_authenticate(user=self.admin)
        self.assertEqual(
            self.client.post(
                self.faculty_picture_url,
                {'profile_picture': _make_test_image_file('a2f.png', 'PNG', 'image/png')},
                format='multipart',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )


class PasswordResetTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)
        self.request_url = reverse('auth-password-reset-request')
        self.confirm_url = reverse('auth-password-reset-confirm')
        self.complete_url = reverse('auth-password-reset-complete')
        self.login_url = reverse('auth-login')
        self.logout_url = reverse('auth-logout')
        self.me_url = reverse('auth-me')

        self.users_by_role = {}
        for role in UserRole.values:
            email = f'reset.{role.lower()}@university.edu'
            user = User.objects.create_user(
                email=email,
                password='OldPassword!2026',
                first_name=role.title(),
                last_name='Tester',
                role=role,
            )
            self.users_by_role[role] = user

        self.inactive_user = User.objects.create_user(
            email='reset.inactive@university.edu',
            password='OldPassword!2026',
            first_name='Inactive',
            last_name='User',
            role=UserRole.STUDENT,
            is_active=False,
        )

    def _extract_uid_token(self, email_message) -> tuple[str, str]:
        match = re.search(
            r'/reset-password/([^/\s]+)/([^\s"<]+)',
            email_message.body,
        )
        self.assertIsNotNone(match, 'Reset URL missing from outgoing email body.')
        return match.group(1), match.group(2)

    def test_unregistered_and_inactive_emails_return_generic_success_without_sending(self):
        registered = self.users_by_role[UserRole.STUDENT]

        with override_settings(
            EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend'
        ):
            reg_resp = self.client.post(
                self.request_url,
                {'email': registered.email},
                format='json',
            )
            self.assertEqual(reg_resp.status_code, status.HTTP_200_OK)
            self.assertEqual(len(mail.outbox), 1)
            mail.outbox.clear()

            unreg_resp = self.client.post(
                self.request_url,
                {'email': 'nobody@university.edu'},
                format='json',
            )
            self.assertEqual(unreg_resp.status_code, status.HTTP_200_OK)
            self.assertEqual(reg_resp.data['detail'], unreg_resp.data['detail'])
            self.assertEqual(len(mail.outbox), 0)

            inactive_resp = self.client.post(
                self.request_url,
                {'email': self.inactive_user.email},
                format='json',
            )
            self.assertEqual(inactive_resp.status_code, status.HTTP_200_OK)
            self.assertEqual(reg_resp.data['detail'], inactive_resp.data['detail'])
            self.assertEqual(len(mail.outbox), 0)

    def test_password_reset_sends_to_recovery_email_and_allows_id_login(self):
        student = self.users_by_role[UserRole.STUDENT]
        StudentProfile.objects.update_or_create(
            user=student,
            defaults={
                'student_id': 'CSE-REC-101',
                'department': 'CSE',
                'batch_or_semester': 'Fall 2026',
            },
        )
        self.client.force_authenticate(user=student)
        patch_resp = self.client.patch(
            reverse('auth-me'),
            {'recovery_email': 'MyRecovery@Gmail.com'},
            format='json',
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_resp.data['user']['recovery_email'], 'myrecovery@gmail.com')
        self.client.force_authenticate(user=None)

        with override_settings(
            EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
            FRONTEND_URL='https://tpms.example.edu',
        ):
            req_resp = self.client.post(
                self.request_url,
                {'email': 'MYRECOVERY@gmail.com'},
                format='json',
            )
            self.assertEqual(req_resp.status_code, status.HTTP_200_OK)
            self.assertEqual(len(mail.outbox), 1)
            self.assertEqual(mail.outbox[0].to, ['myrecovery@gmail.com'])
            self.assertIn(student.email, mail.outbox[0].body)

            uid, token = self._extract_uid_token(mail.outbox[0])
            complete_resp = self.client.post(
                self.complete_url,
                {
                    'uid': uid,
                    'token': token,
                    'new_password': 'NewRecoveryPass!2026',
                    'confirm_password': 'NewRecoveryPass!2026',
                },
                format='json',
            )
            self.assertEqual(complete_resp.status_code, status.HTTP_200_OK)

        login_resp = self.client.post(
            reverse('auth-login'),
            {'identifier': 'cse-rec-101', 'password': 'NewRecoveryPass!2026'},
            format='json',
        )
        self.assertEqual(login_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(login_resp.data['user']['email'], student.email)

    def test_password_reset_works_across_all_roles_and_rejects_reuse_or_old_password(self):
        with override_settings(
            EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
            FRONTEND_URL='https://tpms.example.edu',
        ):
            for role, user in self.users_by_role.items():
                cache.clear()
                mail.outbox.clear()
                new_password = f'NewStrongPass!{role}'

                req_resp = self.client.post(
                    self.request_url,
                    {'email': user.email.upper()},
                    format='json',
                )
                self.assertEqual(req_resp.status_code, status.HTTP_200_OK)
                self.assertEqual(len(mail.outbox), 1)
                sent = mail.outbox[0]
                self.assertIn('https://tpms.example.edu/reset-password/', sent.body)
                self.assertTrue(len(sent.alternatives) >= 1)

                uid, token = self._extract_uid_token(sent)

                # Confirm endpoint validates token without consuming it
                confirm_resp = self.client.post(
                    self.confirm_url,
                    {'uid': uid, 'token': token},
                    format='json',
                )
                self.assertEqual(confirm_resp.status_code, status.HTTP_200_OK)
                self.assertTrue(confirm_resp.data['valid'])

                # Complete password reset (must NOT auto-login)
                complete_resp = self.client.post(
                    self.complete_url,
                    {
                        'uid': uid,
                        'token': token,
                        'new_password': new_password,
                        'confirm_password': new_password,
                    },
                    format='json',
                )
                self.assertEqual(complete_resp.status_code, status.HTTP_200_OK)
                self.assertEqual(
                    self.client.get(self.me_url).status_code,
                    status.HTTP_403_FORBIDDEN,
                )

                # Reused token must fail on both confirm and complete
                self.assertEqual(
                    self.client.post(
                        self.confirm_url,
                        {'uid': uid, 'token': token},
                        format='json',
                    ).status_code,
                    status.HTTP_400_BAD_REQUEST,
                )
                self.assertEqual(
                    self.client.post(
                        self.complete_url,
                        {
                            'uid': uid,
                            'token': token,
                            'new_password': 'AnotherStrongPassword!1',
                            'confirm_password': 'AnotherStrongPassword!1',
                        },
                        format='json',
                    ).status_code,
                    status.HTTP_400_BAD_REQUEST,
                )

                # Old password must fail; new password succeeds; logout works
                old_login = self.client.post(
                    self.login_url,
                    {'email': user.email, 'password': 'OldPassword!2026'},
                    format='json',
                )
                self.assertEqual(old_login.status_code, status.HTTP_401_UNAUTHORIZED)

                new_login = self.client.post(
                    self.login_url,
                    {'email': user.email, 'password': new_password},
                    format='json',
                )
                self.assertEqual(new_login.status_code, status.HTTP_200_OK)
                self.assertEqual(new_login.data['user']['role'], role)
                self.assertEqual(
                    self.client.post(self.logout_url).status_code,
                    status.HTTP_200_OK,
                )

    def test_expired_and_invalid_tokens_are_rejected(self):
        user = self.users_by_role[UserRole.FACULTY]
        with override_settings(
            EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend'
        ):
            self.client.post(self.request_url, {'email': user.email}, format='json')
            uid, token = self._extract_uid_token(mail.outbox[0])

        # Invalid token / uid
        self.assertEqual(
            self.client.post(
                self.confirm_url,
                {'uid': uid, 'token': 'invalid-token-value'},
                format='json',
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.post(
                self.confirm_url,
                {'uid': 'invalid-uid', 'token': token},
                format='json',
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Expired token via negative PASSWORD_RESET_TIMEOUT
        with override_settings(PASSWORD_RESET_TIMEOUT=-1):
            self.assertEqual(
                self.client.post(
                    self.confirm_url,
                    {'uid': uid, 'token': token},
                    format='json',
                ).status_code,
                status.HTTP_400_BAD_REQUEST,
            )
            self.assertEqual(
                self.client.post(
                    self.complete_url,
                    {
                        'uid': uid,
                        'token': token,
                        'new_password': 'FreshStrongPassword!1',
                        'confirm_password': 'FreshStrongPassword!1',
                    },
                    format='json',
                ).status_code,
                status.HTTP_400_BAD_REQUEST,
            )

    def test_password_mismatch_policy_and_cross_user_protection(self):
        student = self.users_by_role[UserRole.STUDENT]
        faculty = self.users_by_role[UserRole.FACULTY]
        with override_settings(
            EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend'
        ):
            self.client.post(self.request_url, {'email': student.email}, format='json')
            student_uid, student_token = self._extract_uid_token(mail.outbox[0])

        # Mismatch rejected
        mismatch_resp = self.client.post(
            self.complete_url,
            {
                'uid': student_uid,
                'token': student_token,
                'new_password': 'StrongPassword!1',
                'confirm_password': 'DifferentPassword!2',
            },
            format='json',
        )
        self.assertEqual(mismatch_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Common / short password rejected
        weak_resp = self.client.post(
            self.complete_url,
            {
                'uid': student_uid,
                'token': student_token,
                'new_password': '123',
                'confirm_password': '123',
            },
            format='json',
        )
        self.assertEqual(weak_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Authenticated faculty cannot swap uid to target student with wrong token or vice versa
        self.client.force_authenticate(user=faculty)
        from django.utils.encoding import force_bytes
        from django.utils.http import urlsafe_base64_encode

        faculty_uid = urlsafe_base64_encode(force_bytes(faculty.pk))
        cross_resp = self.client.post(
            self.complete_url,
            {
                'uid': faculty_uid,
                'token': student_token,
                'new_password': 'UnauthorizedPassword!1',
                'confirm_password': 'UnauthorizedPassword!1',
            },
            format='json',
        )
        self.assertEqual(cross_resp.status_code, status.HTTP_400_BAD_REQUEST)
        faculty.refresh_from_db()
        self.assertTrue(faculty.check_password('OldPassword!2026'))

    def test_password_reset_rate_limiting(self):
        user = self.users_by_role[UserRole.COORDINATOR]
        with override_settings(
            EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend'
        ):
            # Email throttle defaults to 3/hour; 4th request for the same email returns 429
            for _ in range(3):
                resp = self.client.post(
                    self.request_url,
                    {'email': user.email},
                    format='json',
                )
                self.assertEqual(resp.status_code, status.HTTP_200_OK)

            throttled_resp = self.client.post(
                self.request_url,
                {'email': user.email},
                format='json',
            )
            self.assertEqual(throttled_resp.status_code, status.HTTP_429_TOO_MANY_REQUESTS)



class FacultyCredentialsRankingAndSeedTests(APITestCase):
    def setUp(self):
        self.faculty_me_url = reverse('faculty-me')
        self.rankings_url = reverse('faculty-rankings')

        self.faculty1 = User.objects.create_user(
            email='cred.fac1@university.edu',
            password='StrongPassword!2026',
            first_name='Alex',
            last_name='Mercer',
            role=UserRole.FACULTY,
        )
        p1 = self.faculty1.faculty_profile
        p1.department = 'CSE'
        p1.designation = 'Professor'
        p1.completed_theses_count = 15
        p1.supervised_students_count = 12
        p1.save()

        self.faculty2 = User.objects.create_user(
            email='cred.fac2@university.edu',
            password='StrongPassword!2026',
            first_name='Elena',
            last_name='Vance',
            role=UserRole.FACULTY,
        )
        p2 = self.faculty2.faculty_profile
        p2.department = 'Data Science'
        p2.designation = 'Associate Professor'
        p2.completed_theses_count = 22
        p2.supervised_students_count = 14
        p2.save()

        self.inactive_faculty = User.objects.create_user(
            email='cred.inactive@university.edu',
            password='StrongPassword!2026',
            first_name='Inactive',
            last_name='Faculty',
            role=UserRole.FACULTY,
            is_active=False,
        )
        p3 = self.inactive_faculty.faculty_profile
        p3.completed_theses_count = 99
        p3.save()

    def test_faculty_can_maintain_achievements_education_and_verified_certificates(self):
        self.client.force_authenticate(user=self.faculty1)
        payload = {
            'research_interests': ['AI Safety', 'Cloud Computing'],
            'achievements': [
                {
                    'title': 'Best Mentor Award',
                    'issuer': 'Engineering Faculty',
                    'year': '2026',
                    'description': 'Supervised top capstone teams.',
                }
            ],
            'education': [
                {
                    'degree': 'Ph.D. in Computer Science',
                    'institution': 'University of Toronto',
                    'field_of_study': 'Machine Learning',
                    'start_year': '2014',
                    'end_year': '2018',
                }
            ],
            'verified_certificates': [
                {
                    'name': 'AWS Solutions Architect',
                    'issuer': 'AWS',
                    'issue_date': '2025',
                    'credential_id': 'AWS-1234',
                    'credential_url': 'https://aws.amazon.com/verify',
                    'is_verified': True,
                }
            ],
        }
        resp = self.client.patch(self.faculty_me_url, payload, format='json')
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        fp = resp.data['faculty_profile']
        self.assertEqual(len(fp['achievements']), 1)
        self.assertEqual(fp['achievements'][0]['title'], 'Best Mentor Award')
        self.assertEqual(fp['education'][0]['institution'], 'University of Toronto')
        self.assertEqual(fp['verified_certificates'][0]['credential_id'], 'AWS-1234')

        # Cannot tamper with system ranking counters or invalid javascript: URLs
        tamper = self.client.patch(
            self.faculty_me_url,
            {'completed_theses_count': 999},
            format='json',
        )
        self.assertEqual(tamper.status_code, status.HTTP_400_BAD_REQUEST)

        bad_cert = self.client.patch(
            self.faculty_me_url,
            {
                'verified_certificates': [
                    {
                        'name': 'Bad Cert',
                        'issuer': 'Test',
                        'credential_url': 'javascript:alert(1)',
                    }
                ]
            },
            format='json',
        )
        self.assertEqual(bad_cert.status_code, status.HTTP_400_BAD_REQUEST)

    def test_public_faculty_rankings_sorted_by_theses_and_students(self):
        resp = self.client.get(self.rankings_url)
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        rankings = resp.data['rankings']
        self.assertEqual(len(rankings), 2)
        self.assertEqual(rankings[0]['rank'], 1)
        self.assertEqual(rankings[0]['full_name'], 'Elena Vance')
        self.assertEqual(rankings[0]['completed_theses_count'], 22)
        self.assertEqual(rankings[1]['rank'], 2)
        self.assertEqual(rankings[1]['full_name'], 'Alex Mercer')

    def test_seed_dummy_users_command_creates_5_faculty_and_20_students(self):
        from django.core.management import call_command

        call_command('seed_dummy_users')

        alex = User.objects.get(email='alex@gmail.com')
        self.assertEqual(alex.role, UserRole.FACULTY)
        self.assertTrue(alex.check_password('20582058'))
        self.assertGreater(alex.faculty_profile.completed_theses_count, 0)

        amina = User.objects.get(email='amina@gmail.com')
        self.assertEqual(amina.role, UserRole.STUDENT)
        self.assertTrue(amina.check_password('20582058'))
        self.assertTrue(hasattr(amina, 'student_profile'))

        self.assertEqual(
            User.objects.filter(
                email__in=[
                    'alex@gmail.com',
                    'elena@gmail.com',
                    'tariq@gmail.com',
                    'nadia@gmail.com',
                    'marcus@gmail.com',
                ]
            ).count(),
            5,
        )
        self.assertEqual(
            User.objects.filter(role=UserRole.STUDENT, email__endswith='@gmail.com').count(),
            20,
        )


class AdminUserAndPasswordManagementTests(APITestCase):
    def setUp(self):
        self.student_list_url = reverse('student-management-list')
        self.admin_list_url = reverse('admin-management-list')
        self.login_url = reverse('auth-login')
        self.me_url = reverse('auth-me')

        self.admin = User.objects.create_user(
            email='sys.admin@university.edu',
            password='AdminPassword!2026',
            first_name='System',
            last_name='Admin',
            role=UserRole.ADMIN,
        )
        self.coordinator = User.objects.create_user(
            email='cse.coord@university.edu',
            password='CoordPassword!2026',
            first_name='Dept',
            last_name='Coordinator',
            role=UserRole.COORDINATOR,
        )
        from apps.accounts.models import CoordinatorProfile

        CoordinatorProfile.objects.update_or_create(
            user=self.coordinator,
            defaults={'department': 'CSE'},
        )

        self.faculty = User.objects.create_user(
            email='prof.target@university.edu',
            password='FacultyPassword!2026',
            first_name='Tariq',
            last_name='Target',
            role=UserRole.FACULTY,
        )
        p = self.faculty.faculty_profile
        p.department = 'CSE'
        p.designation = 'Professor'
        p.save()

        self.student = User.objects.create_user(
            email='stud.target@university.edu',
            password='StudentPassword!2026',
            first_name='Amina',
            last_name='Student',
            role=UserRole.STUDENT,
        )
        StudentProfile.objects.create(
            user=self.student,
            student_id='41240999001',
            department='CSE',
            batch_or_semester='9th',
        )

    def test_only_admin_can_access_student_admin_management_and_password_endpoints(self):
        for non_admin in (self.coordinator, self.faculty, self.student):
            self.client.force_authenticate(user=non_admin)
            self.assertEqual(
                self.client.get(self.student_list_url).status_code,
                status.HTTP_403_FORBIDDEN,
            )
            self.assertEqual(
                self.client.get(self.admin_list_url).status_code,
                status.HTTP_403_FORBIDDEN,
            )
            pw_url = reverse('admin-user-password', args=[self.student.id])
            self.assertEqual(
                self.client.post(
                    pw_url,
                    {'mode': 'set', 'new_password': 'BlockedReset!2026'},
                    format='json',
                ).status_code,
                status.HTTP_403_FORBIDDEN,
            )

    def test_admin_can_crud_students_and_admins_with_self_protection(self):
        self.client.force_authenticate(user=self.admin)

        # Create & filter student
        create_stud = self.client.post(
            self.student_list_url,
            {
                'first_name': 'Nabil',
                'last_name': 'Haque',
                'email': 'nabil.stud@university.edu',
                'student_id': '41240999002',
                'department': 'EEE',
                'batch_or_semester': '10th',
                'password': 'NewStudent!2026',
            },
            format='json',
        )
        self.assertEqual(create_stud.status_code, status.HTTP_201_CREATED)
        stud_pk = create_stud.data['student']['id']

        search_stud = self.client.get(
            self.student_list_url,
            {'search': '41240999002', 'department': 'EEE'},
        )
        self.assertEqual(search_stud.status_code, status.HTTP_200_OK)
        self.assertEqual(len(search_stud.data['students']), 1)

        # Update & deactivate student
        patch_stud = self.client.patch(
            reverse('student-management-detail', args=[stud_pk]),
            {'batch_or_semester': '11th', 'department': 'CSE'},
            format='json',
        )
        self.assertEqual(patch_stud.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_stud.data['student']['batch_or_semester'], '11th')

        deact_stud = self.client.patch(
            reverse('student-management-status', args=[stud_pk]),
            {'is_active': False},
            format='json',
        )
        self.assertEqual(deact_stud.status_code, status.HTTP_200_OK)
        self.assertFalse(deact_stud.data['student']['is_active'])

        # Self-deactivation of active admin is blocked
        self_deact = self.client.patch(
            reverse('admin-management-status', args=[self.admin.id]),
            {'is_active': False},
            format='json',
        )
        self.assertEqual(self_deact.status_code, status.HTTP_400_BAD_REQUEST)

        # Create second admin, update, deactivate & reactivate
        create_adm = self.client.post(
            self.admin_list_url,
            {
                'first_name': 'Second',
                'last_name': 'Admin',
                'email': 'second.admin@university.edu',
                'password': 'SecondAdmin!2026',
            },
            format='json',
        )
        self.assertEqual(create_adm.status_code, status.HTTP_201_CREATED)
        adm2_id = create_adm.data['admin']['id']

        patch_adm = self.client.patch(
            reverse('admin-management-detail', args=[adm2_id]),
            {'first_name': 'UpdatedSecond'},
            format='json',
        )
        self.assertEqual(patch_adm.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_adm.data['admin']['first_name'], 'UpdatedSecond')

        deact_adm = self.client.patch(
            reverse('admin-management-status', args=[adm2_id]),
            {'is_active': False},
            format='json',
        )
        self.assertEqual(deact_adm.status_code, status.HTTP_200_OK)
        self.assertFalse(deact_adm.data['admin']['is_active'])

    def test_admin_can_change_and_recover_passwords_for_faculty_student_and_admin(self):
        self.client.force_authenticate(user=self.admin)

        # 1. Direct set password for Faculty & verify login works
        fac_resp = self.client.post(
            reverse('admin-user-password', args=[self.faculty.id]),
            {
                'mode': 'set',
                'new_password': 'DirectFacultyReset!2026',
                'confirm_password': 'DirectFacultyReset!2026',
            },
            format='json',
        )
        self.assertEqual(fac_resp.status_code, status.HTTP_200_OK)
        self.faculty.refresh_from_db()
        self.assertTrue(self.faculty.check_password('DirectFacultyReset!2026'))

        # 2. Temporary recovery password for Student & verify login works
        stud_resp = self.client.post(
            reverse('admin-user-password', args=[self.student.id]),
            {'mode': 'temporary'},
            format='json',
        )
        self.assertEqual(stud_resp.status_code, status.HTTP_200_OK)
        temp_pw = stud_resp.data['temporary_password']
        self.assertTrue(len(temp_pw) >= 8)
        self.student.refresh_from_db()
        self.assertTrue(self.student.check_password(temp_pw))

        # 3. Direct reset link generation for Admin
        link_resp = self.client.post(
            reverse('admin-user-password', args=[self.admin.id]),
            {'mode': 'reset_link', 'send_email': False},
            format='json',
        )
        self.assertEqual(link_resp.status_code, status.HTTP_200_OK)
        reset_url = link_resp.data['reset_url']
        self.assertIn('/reset-password/', reset_url)
        parts = reset_url.rstrip('/').split('/')
        confirm_resp = self.client.post(
            reverse('auth-password-reset-confirm'),
            {'uid': parts[-2], 'token': parts[-1]},
            format='json',
        )
        self.assertEqual(confirm_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(confirm_resp.data['valid'])


class ContactSocialStudentDirectoryAndNotificationTests(APITestCase):
    def setUp(self):
        self.me_url = reverse('auth-me')
        self.faculty_me_url = reverse('faculty-me')
        self.student_dir_url = reverse('student-list')
        self.notifications_url = reverse('notification-list')

        self.faculty = User.objects.create_user(
            email='social.fac@university.edu',
            password='FacultyPassword!2026',
            first_name='Maya',
            last_name='Rahman',
            role=UserRole.FACULTY,
        )
        fp = self.faculty.faculty_profile
        fp.department = 'CSE'
        fp.designation = 'Professor'
        fp.save()

        self.student1 = User.objects.create_user(
            email='social.stud1@university.edu',
            password='StudentPassword!2026',
            first_name='Zara',
            last_name='Khan',
            role=UserRole.STUDENT,
        )
        StudentProfile.objects.create(
            user=self.student1,
            student_id='41240888001',
            department='CSE',
            batch_or_semester='9th',
            research_interests=['Federated Learning', 'Applied NLP'],
        )

        self.student2 = User.objects.create_user(
            email='social.stud2@university.edu',
            password='StudentPassword!2026',
            first_name='Kamran',
            last_name='Ahmed',
            role=UserRole.STUDENT,
        )
        StudentProfile.objects.create(
            user=self.student2,
            student_id='41240888002',
            department='EEE',
            batch_or_semester='10th',
            research_interests=['Embedded Systems'],
        )

    def test_faculty_and_student_whatsapp_and_social_links_validation(self):
        self.client.force_authenticate(user=self.faculty)
        fac_resp = self.client.patch(
            self.faculty_me_url,
            {
                'whatsapp_number': '+880 1711-002001',
                'social_links': {
                    'linkedin': 'linkedin.com/in/maya-rahman',
                    'github': 'https://github.com/mayarahman',
                    'facebook': 'https://facebook.com/mayarahman',
                    'instagram': 'https://instagram.com/mayarahman',
                    'youtube': 'https://youtube.com/@mayarahman',
                },
            },
            format='json',
        )
        self.assertEqual(fac_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(fac_resp.data['faculty_profile']['whatsapp_number'], '+8801711002001')
        self.assertEqual(
            fac_resp.data['faculty_profile']['social_links']['linkedin'],
            'https://linkedin.com/in/maya-rahman',
        )

        bad_fac = self.client.patch(
            self.faculty_me_url,
            {'social_links': {'linkedin': 'javascript:alert(1)'}},
            format='json',
        )
        self.assertEqual(bad_fac.status_code, status.HTTP_400_BAD_REQUEST)

        self.client.force_authenticate(user=self.student1)
        stud_resp = self.client.patch(
            self.me_url,
            {
                'whatsapp_number': '+8801812001001',
                'social_links': {
                    'github': 'https://github.com/zarakhan',
                    'youtube': 'https://youtube.com/@zarakhan',
                },
                'research_interests': ['Federated Learning', 'Zero-Knowledge Proofs'],
            },
            format='json',
        )
        self.assertEqual(stud_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(stud_resp.data['user']['student_profile']['whatsapp_number'], '+8801812001001')
        self.assertEqual(
            stud_resp.data['user']['student_profile']['research_interests'],
            ['Federated Learning', 'Zero-Knowledge Proofs'],
        )

        bad_wa = self.client.patch(
            self.me_url,
            {'whatsapp_number': 'invalid-phone'},
            format='json',
        )
        self.assertEqual(bad_wa.status_code, status.HTTP_400_BAD_REQUEST)

    def test_browse_students_search_by_name_interest_department_and_detail(self):
        ResearchOpportunity.objects.create(
            poster_role='STUDENT',
            student=self.student1.student_profile,
            title='Zero-Knowledge Student Research Topic',
            description='Open student proposal.',
            research_area='Cryptography',
            required_skills=['Rust', 'Circom'],
            max_teams=1,
            status=OpportunityStatus.OPEN,
        )

        self.client.force_authenticate(user=self.faculty)

        # Search by research interest
        by_interest = self.client.get(self.student_dir_url, {'search': 'Federated Learning'})
        self.assertEqual(by_interest.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [s['id'] for s in by_interest.data['students']],
            [self.student1.student_profile.id],
        )

        # Filter by department
        by_dept = self.client.get(self.student_dir_url, {'department': 'EEE'})
        self.assertEqual(
            [s['id'] for s in by_dept.data['students']],
            [self.student2.student_profile.id],
        )

        # Detail includes open student opportunities
        detail = self.client.get(
            reverse('student-detail', args=[self.student1.student_profile.id])
        )
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertEqual(len(detail.data['student']['open_opportunities']), 1)

    def test_notification_endpoints_enforce_ownership_and_read_counts(self):
        from apps.accounts.models import NotificationType
        from apps.accounts.notifications import create_notification

        n1 = create_notification(
            recipient=self.student1,
            actor=self.faculty,
            notification_type=NotificationType.SYSTEM,
            title='Alert One',
            message='Message 1',
            link='/team',
        )
        create_notification(
            recipient=self.student1,
            actor=self.faculty,
            notification_type=NotificationType.SYSTEM,
            title='Alert Two',
            message='Message 2',
            link='/opportunities',
        )
        n_other = create_notification(
            recipient=self.student2,
            actor=self.faculty,
            notification_type=NotificationType.SYSTEM,
            title='Other Alert',
            message='Private message',
        )

        self.client.force_authenticate(user=self.student1)
        list_resp = self.client.get(self.notifications_url)
        self.assertEqual(list_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(list_resp.data['unread_count'], 2)
        self.assertEqual(len(list_resp.data['notifications']), 2)

        # Cannot mark another user's notification
        self.assertEqual(
            self.client.post(reverse('notification-read', args=[n_other.id])).status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # Mark one read
        mark_one = self.client.post(reverse('notification-read', args=[n1.id]))
        self.assertEqual(mark_one.status_code, status.HTTP_200_OK)
        self.assertEqual(mark_one.data['unread_count'], 1)
        self.assertTrue(mark_one.data['notification']['is_read'])

        # Mark all read
        mark_all = self.client.post(reverse('notification-read-all'))
        self.assertEqual(mark_all.status_code, status.HTTP_200_OK)
        self.assertEqual(mark_all.data['unread_count'], 0)


class EmailVerificationAndChangeTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.register_url = reverse('auth-register')
        self.verify_url = reverse('auth-verify-email')
        self.resend_url = reverse('auth-verify-email-resend')
        self.fix_pending_url = reverse('auth-register-update-email')
        self.change_req_url = reverse('auth-email-change-request')
        self.login_url = reverse('auth-login')
        self.me_url = reverse('auth-me')

    def _register_payload(self, **overrides):
        data = {
            'email': 'typo@example.com',
            'password': 'StrongPassword!2026',
            'confirm_password': 'StrongPassword!2026',
            'first_name': 'Sazzad',
            'last_name': 'Riyal',
            'student_id': '41240102999',
            'department': 'CSE',
            'batch_or_semester': 'Fall 2026',
        }
        data.update(overrides)
        return data

    def _extract_code(self) -> str:
        match = re.search(r'\b(\d{6})\b', mail.outbox[-1].body)
        self.assertIsNotNone(match)
        return match.group(1)

    def _extract_token(self) -> str:
        match = re.search(r'token=([A-Za-z0-9\-_]+)', mail.outbox[-1].body)
        self.assertIsNotNone(match)
        return match.group(1)

    def test_verify_registration_via_one_click_link(self):
        resp = self.client.post(self.register_url, self._register_payload(email='sazzadlink@gmail.com'), format='json')
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        token = self._extract_token()

        ver = self.client.post(self.verify_url, {'token': token}, format='json')
        self.assertEqual(ver.status_code, status.HTTP_200_OK)
        self.assertTrue(ver.data['verified'])
        user = User.objects.get(email='sazzadlink@gmail.com')
        self.assertTrue(user.is_active)
        self.assertTrue(user.is_email_verified)

        # Token is single-use
        reuse = self.client.post(self.verify_url, {'token': token}, format='json')
        self.assertEqual(reuse.status_code, status.HTTP_400_BAD_REQUEST)

    def test_fix_mistyped_email_before_activation(self):
        self.client.post(self.register_url, self._register_payload(email='wrongmail@gmail.com'), format='json')
        old_token = self._extract_token()

        # Wrong password rejected
        bad = self.client.post(
            self.fix_pending_url,
            {
                'current_email': 'wrongmail@gmail.com',
                'new_email': 'rightmail@gmail.com',
                'password': 'WrongPassword!',
            },
            format='json',
        )
        self.assertEqual(bad.status_code, status.HTTP_400_BAD_REQUEST)

        # Correct password updates email and rotates code/link
        ok = self.client.post(
            self.fix_pending_url,
            {
                'current_email': 'wrongmail@gmail.com',
                'new_email': 'rightmail@gmail.com',
                'password': 'StrongPassword!2026',
            },
            format='json',
        )
        self.assertEqual(ok.status_code, status.HTTP_200_OK)
        self.assertEqual(ok.data['email'], 'rightmail@gmail.com')

        # Old token invalidated
        self.assertEqual(
            self.client.post(self.verify_url, {'token': old_token}, format='json').status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # New code activates corrected email
        new_code = self._extract_code()
        ver = self.client.post(
            self.verify_url,
            {'email': 'rightmail@gmail.com', 'code': new_code},
            format='json',
        )
        self.assertEqual(ver.status_code, status.HTTP_200_OK)
        self.assertTrue(User.objects.filter(email='rightmail@gmail.com', is_active=True).exists())

    def test_authenticated_email_change_requires_verification_before_switch(self):
        user = User.objects.create_user(
            email='oldmail@gmail.com',
            password='StrongPassword!2026',
            first_name='Radia',
            last_name='Sultana',
            role=UserRole.STUDENT,
            is_active=True,
            is_email_verified=True,
        )
        self.client.force_authenticate(user=user)

        # Direct PATCH to email on /api/auth/me/ remains blocked
        patch_resp = self.client.patch(self.me_url, {'email': 'newmail@gmail.com'}, format='json')
        self.assertEqual(patch_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Wrong password rejected
        wrong_pw = self.client.post(
            self.change_req_url,
            {'new_email': 'newmail@gmail.com', 'password': 'Nope!'},
            format='json',
        )
        self.assertEqual(wrong_pw.status_code, status.HTTP_400_BAD_REQUEST)

        # Request change sends code to new email while old email stays active
        req = self.client.post(
            self.change_req_url,
            {'new_email': 'newmail@gmail.com', 'password': 'StrongPassword!2026'},
            format='json',
        )
        self.assertEqual(req.status_code, status.HTTP_200_OK)
        self.assertEqual(req.data['pending_email_change'], 'newmail@gmail.com')
        user.refresh_from_db()
        self.assertEqual(user.email, 'oldmail@gmail.com')

        # Confirm via 6-digit code switches email cleanly
        code = self._extract_code()
        confirm = self.client.post(
            self.verify_url,
            {'email': 'newmail@gmail.com', 'code': code},
            format='json',
        )
        self.assertEqual(confirm.status_code, status.HTTP_200_OK)
        user.refresh_from_db()
        self.assertEqual(user.email, 'newmail@gmail.com')
        self.assertTrue(user.is_email_verified)

    def test_rejects_non_gmail_and_malformed_gmail_addresses(self):
        # Registration rejects fake domain like sdfadjflkjl@akdsf.com
        for bad_email in (
            'sdfadjflkjl@akdsf.com',
            'student@yahoo.com',
            'short@gmail.com',
            'bad..dots@gmail.com',
        ):
            reg = self.client.post(
                self.register_url,
                self._register_payload(email=bad_email, student_id='41240102888'),
                format='json',
            )
            self.assertEqual(reg.status_code, status.HTTP_400_BAD_REQUEST, bad_email)
            self.assertIn('email', reg.data)

        # Registration rejects non-Gmail recovery email
        rec_bad = self.client.post(
            self.register_url,
            self._register_payload(
                email='validuser@gmail.com',
                recovery_email='sdfadjflkjl@akdsf.com',
                student_id='41240102887',
            ),
            format='json',
        )
        self.assertEqual(rec_bad.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('recovery_email', rec_bad.data)

        # Authenticated profile update rejects non-Gmail recovery email
        user = User.objects.create_user(
            email='dilucgaming89@gmail.com',
            password='StrongPassword!2026',
            first_name='Diluc',
            last_name='Spencer',
            role=UserRole.STUDENT,
            is_active=True,
            is_email_verified=True,
        )
        self.client.force_authenticate(user=user)
        patch_bad = self.client.patch(
            self.me_url,
            {'recovery_email': 'sdfadjflkjl@akdsf.com'},
            format='json',
        )
        self.assertEqual(patch_bad.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('recovery_email', patch_bad.data)

        # Email change request rejects non-Gmail address
        chg_bad = self.client.post(
            self.change_req_url,
            {'new_email': 'sdfadjflkjl@akdsf.com', 'password': 'StrongPassword!2026'},
            format='json',
        )
        self.assertEqual(chg_bad.status_code, status.HTTP_400_BAD_REQUEST)

        # Valid recovery Gmail succeeds
        patch_ok = self.client.patch(
            self.me_url,
            {'recovery_email': 'diluc.backup@gmail.com'},
            format='json',
        )
        self.assertEqual(patch_ok.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_ok.data['user']['recovery_email'], 'diluc.backup@gmail.com')
