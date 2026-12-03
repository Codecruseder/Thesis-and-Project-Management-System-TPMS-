from datetime import date

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import (
    CoordinatorProfile,
    FacultyProfile,
    StudentProfile,
    User,
    UserRole,
)
from apps.projects.evaluation_services import ensure_default_rubrics_for_department
from apps.projects.models import AcademicTerm, Project, SupervisionRequest
from apps.projects.submission_services import (
    collect_known_departments,
    ensure_default_templates_for_department,
)
from apps.research.models import OpportunityStatus, PosterRole, ResearchOpportunity
from apps.teams.models import MembershipRole, Team, TeamMembership, TeamStatus

DUMMY_PASSWORD = '20582058'

DUMMY_FACULTY = [
    {
        'first_name': 'Alex',
        'last_name': 'Mercer',
        'email': 'alex@gmail.com',
        'department': 'CSE',
        'designation': 'Professor',
        'biography': (
            'Director of the Scalable Intelligence Lab focusing on trustworthy '
            'large language models, cloud-native orchestration, and clinical AI.'
        ),
        'research_interests': [
            'Large Language Models & Alignment',
            'Distributed Cloud Architecture',
            'Explainable Healthcare AI',
            'Federated Learning Systems',
        ],
        'achievements': [
            {
                'title': 'Best Faculty Mentor Award',
                'issuer': 'Faculty of Engineering',
                'year': '2026',
                'description': 'Recognized for supervising 24 completed senior thesis cohorts.',
            },
            {
                'title': 'IEEE Transactions Best Paper Finalist',
                'issuer': 'IEEE Cloud Computing',
                'year': '2025',
                'description': 'Co-authored with undergraduate capstone researchers.',
            },
        ],
        'education': [
            {
                'degree': 'Ph.D. in Computer Science',
                'institution': 'University of Toronto',
                'field_of_study': 'Distributed Machine Learning',
                'start_year': '2014',
                'end_year': '2018',
            },
            {
                'degree': 'B.Sc. in Computer Science & Engineering',
                'institution': 'Bangladesh University of Engineering and Technology',
                'field_of_study': 'Computer Science',
                'start_year': '2009',
                'end_year': '2013',
            },
        ],
        'verified_certificates': [
            {
                'name': 'AWS Certified Solutions Architect - Professional',
                'issuer': 'Amazon Web Services',
                'issue_date': '2025',
                'credential_id': 'AWS-PSA-88412',
                'credential_url': 'https://aws.amazon.com/verification',
                'is_verified': True,
            },
            {
                'name': 'Deep Learning Specialization Mentor',
                'issuer': 'DeepLearning.AI',
                'issue_date': '2024',
                'credential_id': 'DLAI-99210',
                'credential_url': 'https://www.coursera.org',
                'is_verified': True,
            },
        ],
        'completed_theses_count': 24,
        'supervised_students_count': 16,
        'opportunity': {
            'title': 'Trustworthy Multi-Agent RAG for Clinical Decision Support',
            'description': (
                'Design a verifiable retrieval-augmented generation pipeline with '
                'citation grounding and latency SLAs for hospital triage teams.'
            ),
            'research_area': 'Artificial Intelligence',
            'required_skills': ['Python', 'PyTorch', 'FastAPI', 'Vector Databases'],
            'max_teams': 3,
        },
    },
    {
        'first_name': 'Elena',
        'last_name': 'Vance',
        'email': 'elena@gmail.com',
        'department': 'Data Science',
        'designation': 'Associate Professor',
        'biography': (
            'Researches causal inference, interpretable neural networks, and '
            'high-throughput academic data pipelines.'
        ),
        'research_interests': [
            'Causal Inference & Statistical ML',
            'Interpretable Data Visualization',
            'Graph Neural Networks',
        ],
        'achievements': [
            {
                'title': 'National Data Science Research Grant',
                'issuer': 'Ministry of Science & ICT',
                'year': '2025',
                'description': 'Principal investigator for longitudinal health telemetry.',
            },
        ],
        'education': [
            {
                'degree': 'Ph.D. in Data Science',
                'institution': 'ETH Zurich',
                'field_of_study': 'Statistical Machine Learning',
                'start_year': '2015',
                'end_year': '2019',
            },
        ],
        'verified_certificates': [
            {
                'name': 'Google Cloud Professional Data Engineer',
                'issuer': 'Google Cloud',
                'issue_date': '2025',
                'credential_id': 'GCP-DE-44120',
                'credential_url': 'https://cloud.google.com/certification',
                'is_verified': True,
            },
        ],
        'completed_theses_count': 19,
        'supervised_students_count': 14,
        'opportunity': {
            'title': 'Causal Knowledge Graphs for Curriculum Analytics',
            'description': (
                'Build interactive graph neural models to identify prerequisite bottlenecks '
                'and personalized thesis topic recommendations.'
            ),
            'research_area': 'Data Science',
            'required_skills': ['Python', 'PyTorch Geometric', 'SQL', 'React'],
            'max_teams': 2,
        },
    },
    {
        'first_name': 'Tariq',
        'last_name': 'Karim',
        'email': 'tariq@gmail.com',
        'department': 'CSE',
        'designation': 'Associate Professor',
        'biography': (
            'Leads the Distributed Systems & Edge Telemetry group focusing on '
            'fault-tolerant consensus and low-latency edge computing.'
        ),
        'research_interests': [
            'Fault-Tolerant Distributed Systems',
            'Serverless Edge Telemetry',
            'Applied Cryptography',
        ],
        'achievements': [
            {
                'title': 'ACM Distinguished Teaching Recognition',
                'issuer': 'ACM Chapter',
                'year': '2025',
                'description': 'Awarded for excellence in capstone system engineering mentorship.',
            },
        ],
        'education': [
            {
                'degree': 'Ph.D. in Computer Engineering',
                'institution': 'National University of Singapore',
                'field_of_study': 'Distributed Computing',
                'start_year': '2014',
                'end_year': '2018',
            },
        ],
        'verified_certificates': [
            {
                'name': 'Certified Kubernetes Administrator (CKA)',
                'issuer': 'Cloud Native Computing Foundation',
                'issue_date': '2025',
                'credential_id': 'LF-CKA-77129',
                'credential_url': 'https://training.linuxfoundation.org',
                'is_verified': True,
            },
        ],
        'completed_theses_count': 17,
        'supervised_students_count': 11,
        'opportunity': {
            'title': 'Deterministic State Replay for Edge Kubernetes Workers',
            'description': (
                'Investigate lightweight checkpointing and deterministic replay to cut '
                'cold-start latencies across campus edge clusters.'
            ),
            'research_area': 'Distributed Systems',
            'required_skills': ['Go', 'Kubernetes', 'Docker', 'Linux'],
            'max_teams': 2,
        },
    },
    {
        'first_name': 'Nadia',
        'last_name': 'Chowdhury',
        'email': 'nadia@gmail.com',
        'department': 'EEE',
        'designation': 'Assistant Professor',
        'biography': (
            'Focuses on TinyML anomaly detection, zero-trust IoT firmware, and '
            'smart-grid cyber-physical instrumentation.'
        ),
        'research_interests': [
            'Embedded AI & TinyML',
            'Zero-Trust IoT Security',
            'Smart Grid Telemetry',
        ],
        'achievements': [
            {
                'title': 'Young Innovator Fellowship',
                'issuer': 'IEEE Robotics & Automation',
                'year': '2025',
                'description': 'Recognized for sub-10ms edge anomaly filters on RISC-V.',
            },
        ],
        'education': [
            {
                'degree': 'Ph.D. in Electrical & Computer Engineering',
                'institution': 'University of Waterloo',
                'field_of_study': 'Embedded Systems',
                'start_year': '2017',
                'end_year': '2021',
            },
        ],
        'verified_certificates': [
            {
                'name': 'Embedded Security & Hardware Root-of-Trust Specialist',
                'issuer': 'ARM Education',
                'issue_date': '2024',
                'credential_id': 'ARM-SEC-30918',
                'credential_url': 'https://www.arm.com',
                'is_verified': True,
            },
        ],
        'completed_theses_count': 12,
        'supervised_students_count': 9,
        'opportunity': {
            'title': 'Federated TinyML Intrusion Detection on ESP32 Sensor Meshes',
            'description': (
                'Deploy quantized intrusion-detection models across low-power IoT gateways '
                'without sending raw telemetry off-device.'
            ),
            'research_area': 'IoT & Cybersecurity',
            'required_skills': ['C++', 'TensorFlow Lite', 'MQTT', 'Python'],
            'max_teams': 2,
        },
    },
    {
        'first_name': 'Marcus',
        'last_name': 'Chen',
        'email': 'marcus@gmail.com',
        'department': 'Software Engineering',
        'designation': 'Assistant Professor',
        'biography': (
            'Explores local-first collaborative web architectures, CRDT sync engines, '
            'and accessible developer workflows.'
        ),
        'research_interests': [
            'Local-First Web Systems & CRDTs',
            'Human-Computer Interaction',
            'Frontend Performance Engineering',
        ],
        'achievements': [
            {
                'title': 'ACM UIST Best Demo Award',
                'issuer': 'ACM SIGCHI',
                'year': '2025',
                'description': 'For real-time offline-capable collaborative lab notebooks.',
            },
        ],
        'education': [
            {
                'degree': 'Ph.D. in Software Engineering',
                'institution': 'Carnegie Mellon University',
                'field_of_study': 'Collaborative Systems',
                'start_year': '2018',
                'end_year': '2022',
            },
        ],
        'verified_certificates': [
            {
                'name': 'W3C Web Accessibility Specialist (WAS)',
                'issuer': 'IAAP',
                'issue_date': '2025',
                'credential_id': 'IAAP-WAS-55104',
                'credential_url': 'https://www.accessibilityassociation.org',
                'is_verified': True,
            },
        ],
        'completed_theses_count': 10,
        'supervised_students_count': 8,
        'opportunity': {
            'title': 'CRDT-Backed Real-Time Academic Peer Review Canvas',
            'description': (
                'Architect an offline-first thesis annotation workspace with deterministic '
                'conflict resolution and accessible keyboard navigation.'
            ),
            'research_area': 'Web Systems & HCI',
            'required_skills': ['TypeScript', 'React', 'WebSockets', 'PostgreSQL'],
            'max_teams': 2,
        },
    },
]

DUMMY_STUDENTS = [
    ('Amina', 'Rahman', 'CSE', '9th', '41240103001'),
    ('Bilal', 'Hossain', 'CSE', '9th', '41240103002'),
    ('Chaiti', 'Das', 'CSE', '9th', '41240103003'),
    ('Dipta', 'Roy', 'CSE', '10th', '41240103004'),
    ('Eshan', 'Karim', 'CSE', '10th', '41240103005'),
    ('Farhan', 'Ahmed', 'Data Science', '9th', '41240103006'),
    ('Gazi', 'Tariq', 'EEE', '9th', '41240103007'),
    ('Hina', 'Akter', 'Software Engineering', '9th', '41240103008'),
    ('Imran', 'Siddiqui', 'CSE', '10th', '41240103009'),
    ('Jannat', 'Ferdous', 'Data Science', '10th', '41240103010'),
    ('Kamran', 'Hasan', 'CSE', '9th', '41240103011'),
    ('Lamia', 'Chowdhury', 'Software Engineering', '9th', '41240103012'),
    ('Mahin', 'Islam', 'EEE', '10th', '41240103013'),
    ('Nabila', 'Khatun', 'CSE', '9th', '41240103014'),
    ('Omar', 'Faruq', 'Data Science', '9th', '41240103015'),
    ('Priya', 'Saha', 'Software Engineering', '10th', '41240103016'),
    ('Rafiq', 'Hasan', 'EEE', '9th', '41240103017'),
    ('Sadia', 'Noor', 'CSE', '10th', '41240103018'),
    ('Tanvir', 'Mahmud', 'CSE', '9th', '41240103019'),
    ('Zara', 'Mansoor', 'Data Science', '10th', '41240103020'),
]


class Command(BaseCommand):
    help = 'Seed 5 dummy faculty and 20 dummy student accounts with password 20582058.'

    @transaction.atomic
    def handle(self, *args, **options):
        faculty_created = 0
        for fac_idx, item in enumerate(DUMMY_FACULTY):
            email = item['email'].lower()
            user, created = User.objects.get_or_create(
                email=email,
                defaults={
                    'first_name': item['first_name'],
                    'last_name': item['last_name'],
                    'role': UserRole.FACULTY,
                    'is_active': True,
                },
            )
            user.first_name = item['first_name']
            user.last_name = item['last_name']
            user.role = UserRole.FACULTY
            user.is_active = True
            user.set_password(DUMMY_PASSWORD)
            user.save()
            if created:
                faculty_created += 1

            profile, _ = FacultyProfile.objects.update_or_create(
                user=user,
                defaults={
                    'department': item['department'],
                    'designation': item['designation'],
                    'biography': item['biography'],
                    'research_interests': item['research_interests'],
                    'achievements': item['achievements'],
                    'education': item['education'],
                    'verified_certificates': item['verified_certificates'],
                    'completed_theses_count': item['completed_theses_count'],
                    'supervised_students_count': item['supervised_students_count'],
                    'max_supervision_quota': item.get('max_supervision_quota', 5),
                    'whatsapp_number': f'+880171100{fac_idx + 2001:04d}',
                    'social_links': {
                        'linkedin': f'https://www.linkedin.com/in/{item["first_name"].lower()}-{item["last_name"].lower()}',
                        'github': f'https://github.com/{item["first_name"].lower()}{item["last_name"].lower()}',
                    },
                },
            )

            opp_data = item['opportunity']
            ResearchOpportunity.objects.get_or_create(
                faculty=profile,
                title=opp_data['title'],
                defaults={
                    'poster_role': PosterRole.FACULTY,
                    'description': opp_data['description'],
                    'research_area': opp_data['research_area'],
                    'required_skills': opp_data['required_skills'],
                    'max_teams': opp_data['max_teams'],
                    'status': OpportunityStatus.OPEN,
                },
            )

        dept_interests_map = {
            'CSE': ['Large Language Models', 'Distributed Systems', 'Full-Stack Web Systems'],
            'Data Science': ['Predictive Analytics', 'Time Series Forecasting', 'Federated Learning'],
            'EEE': ['TinyML & IoT', 'Embedded Systems', 'Edge Signal Processing'],
            'Software Engineering': ['CRDT Collaboration', 'DevOps Automation', 'Web Accessibility'],
        }

        students_created = 0
        for idx, (first_name, last_name, department, batch, student_id) in enumerate(DUMMY_STUDENTS):
            email = f'{first_name.lower()}@gmail.com'
            user, created = User.objects.get_or_create(
                email=email,
                defaults={
                    'first_name': first_name,
                    'last_name': last_name,
                    'role': UserRole.STUDENT,
                    'is_active': True,
                },
            )
            user.first_name = first_name
            user.last_name = last_name
            user.role = UserRole.STUDENT
            user.is_active = True
            user.set_password(DUMMY_PASSWORD)
            user.save()
            if created:
                students_created += 1

            student_profile, _ = StudentProfile.objects.update_or_create(
                user=user,
                defaults={
                    'student_id': student_id,
                    'department': department,
                    'batch_or_semester': batch,
                    'research_interests': dept_interests_map.get(
                        department,
                        ['Artificial Intelligence', 'Software Systems'],
                    ),
                    'whatsapp_number': f'+880181200{idx + 1001:04d}',
                    'social_links': {
                        'linkedin': f'https://www.linkedin.com/in/{first_name.lower()}-{last_name.lower()}',
                        'github': f'https://github.com/{first_name.lower()}{last_name.lower()}',
                    },
                },
            )

            student_topics = {
                'amina@gmail.com': {
                    'title': 'Multilingual Bangla-English RAG Assistant for University Advising',
                    'description': (
                        'Seeking 1–2 peers and a faculty advisor to build a retrieval-augmented '
                        'academic advising assistant supporting code-mixed Bangla/English queries.'
                    ),
                    'research_area': 'Natural Language Processing',
                    'required_skills': ['Python', 'Transformers', 'React', 'PostgreSQL'],
                    'max_teams': 1,
                },
                'farhan@gmail.com': {
                    'title': 'Real-Time Campus Energy Anomaly Forecasting with Lightweight Transformers',
                    'description': (
                        'Proposed student-initiated capstone exploring smart-meter forecasting across '
                        'university labs to detect equipment inefficiencies.'
                    ),
                    'research_area': 'Data Science',
                    'required_skills': ['Python', 'PyTorch', 'Time Series', 'Docker'],
                    'max_teams': 1,
                },
                'zara@gmail.com': {
                    'title': 'Privacy-Preserving Federated Dropout Prediction for Higher Education',
                    'description': (
                        'Looking for collaborators interested in differential privacy and federated '
                        'early-warning analytics for undergraduate advising cohorts.'
                    ),
                    'research_area': 'Data Science',
                    'required_skills': ['Python', 'Scikit-Learn', 'Flower FL', 'FastAPI'],
                    'max_teams': 1,
                },
            }
            if email in student_topics:
                topic = student_topics[email]
                ResearchOpportunity.objects.get_or_create(
                    student=student_profile,
                    title=topic['title'],
                    defaults={
                        'poster_role': PosterRole.STUDENT,
                        'description': topic['description'],
                        'research_area': topic['research_area'],
                        'required_skills': topic['required_skills'],
                        'max_teams': topic['max_teams'],
                        'status': OpportunityStatus.OPEN,
                    },
                )

        # Ensure active AcademicTerm exists
        active_term = AcademicTerm.get_active_term()
        if active_term is None:
            active_term, _ = AcademicTerm.objects.update_or_create(
                name='Fall 2026',
                defaults={
                    'is_active': True,
                    'start_date': date(2026, 9, 1),
                    'end_date': date(2026, 12, 31),
                },
            )

        # Ensure demo CSE coordinator exists for quota-approval workflows
        coord_user, _ = User.objects.get_or_create(
            email='coordinator@gmail.com',
            defaults={
                'first_name': 'Sadia',
                'last_name': 'Rahman',
                'role': UserRole.COORDINATOR,
                'is_active': True,
            },
        )
        coord_user.first_name = 'Sadia'
        coord_user.last_name = 'Rahman'
        coord_user.role = UserRole.COORDINATOR
        coord_user.is_active = True
        coord_user.set_password(DUMMY_PASSWORD)
        coord_user.save()
        CoordinatorProfile.objects.update_or_create(
            user=coord_user,
            defaults={'department': 'CSE'},
        )

        # Seed 1 formed CSE team + project + FACULTY_ACCEPTED request for Coordinator approval demo
        bilal_profile = StudentProfile.objects.filter(user__email='bilal@gmail.com').first()
        chaiti_profile = StudentProfile.objects.filter(user__email='chaiti@gmail.com').first()
        tariq_profile = FacultyProfile.objects.filter(user__email='tariq@gmail.com').first()
        if bilal_profile and chaiti_profile and tariq_profile:
            demo_team = Team.objects.filter(name='Apex AI Research').first()
            bilal_has_team = TeamMembership.objects.filter(
                student=bilal_profile,
                is_active=True,
            ).exists()
            chaiti_has_team = TeamMembership.objects.filter(
                student=chaiti_profile,
                is_active=True,
            ).exists()
            if demo_team is None and not bilal_has_team and not chaiti_has_team:
                now = timezone.now()
                demo_team = Team.objects.create(
                    name='Apex AI Research',
                    department='CSE',
                    leader=bilal_profile,
                    status=TeamStatus.FORMED,
                    formed_at=now,
                )
                TeamMembership.objects.create(
                    team=demo_team,
                    student=bilal_profile,
                    role=MembershipRole.LEADER,
                    is_active=True,
                )
                TeamMembership.objects.create(
                    team=demo_team,
                    student=chaiti_profile,
                    role=MembershipRole.MEMBER,
                    is_active=True,
                )

            if demo_team is not None and demo_team.status == TeamStatus.FORMED:
                demo_project, _ = Project.objects.get_or_create(
                    team=demo_team,
                    academic_term=active_term,
                    defaults={
                        'department': demo_team.department,
                        'title': 'Deterministic Edge State Replay for Distributed Research Clusters',
                        'problem_summary': (
                            'Design and benchmark a lightweight state-checkpointing layer for '
                            'campus edge clusters supporting low-latency research pipelines.'
                        ),
                        'keywords': ['Distributed Systems', 'Kubernetes', 'Checkpointing', 'Go'],
                        'project_type': Project.Type.THESIS,
                        'status': Project.Status.SUPERVISION_PENDING,
                    },
                )
                if not SupervisionRequest.objects.filter(project=demo_project).exists():
                    SupervisionRequest.objects.create(
                        project=demo_project,
                        faculty=tariq_profile,
                        requested_by=bilal_profile.user,
                        pitch_message=(
                            'Our formed 9th-semester CSE team has prototyped container snapshot diffs '
                            'and would appreciate your supervision this term.'
                        ),
                        status=SupervisionRequest.Status.FACULTY_ACCEPTED,
                        faculty_note='Strong distributed systems fit and both members are 9th semester.',
                        responded_at=timezone.now(),
                    )

        # Ensure demo Defense Panel user exists for defense evaluation chamber demos
        panel_user, _ = User.objects.get_or_create(
            email='panel@gmail.com',
            defaults={
                'first_name': 'Kamrul',
                'last_name': 'Hasan',
                'role': UserRole.DEFENSE_PANEL,
                'is_active': True,
            },
        )
        panel_user.first_name = 'Kamrul'
        panel_user.last_name = 'Hasan'
        panel_user.role = UserRole.DEFENSE_PANEL
        panel_user.is_active = True
        panel_user.set_password(DUMMY_PASSWORD)
        panel_user.save()

        # Ensure default MilestoneTemplate and Rubric entries exist for all seeded departments in the active term
        for dept_name in collect_known_departments():
            ensure_default_templates_for_department(dept_name, active_term)
            ensure_default_rubrics_for_department(dept_name, active_term)

        self.stdout.write(
            self.style.SUCCESS(
                f'Seed complete: {len(DUMMY_FACULTY)} faculty ({faculty_created} new) '
                f'and {len(DUMMY_STUDENTS)} students ({students_created} new) ready.'
            )
        )
