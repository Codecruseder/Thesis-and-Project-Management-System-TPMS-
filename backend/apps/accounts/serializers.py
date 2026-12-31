import re
from urllib.parse import urlparse

from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.utils.encoding import force_str
from django.utils.http import urlsafe_base64_decode
from rest_framework import serializers

from .email_verification import validate_gmail_address
from .models import (
    CoordinatorProfile,
    FacultyProfile,
    Notification,
    StudentProfile,
    User,
    UserRole,
    validate_profile_picture,
)


def get_profile_picture_url(profile) -> str | None:
    """Return a /media/... URL only when the file exists on disk or in StoredMedia."""
    from pathlib import Path

    from django.conf import settings

    from .models import StoredMedia

    picture = getattr(profile, 'profile_picture', None)
    if not picture:
        return None
    name = (getattr(picture, 'name', '') or '').lstrip('/').replace('\\', '/')
    if not name:
        return None

    media_root = Path(settings.MEDIA_ROOT).resolve()
    disk_path = (media_root / name).resolve()
    exists = (
        media_root in disk_path.parents and disk_path.is_file()
    ) or StoredMedia.objects.filter(name=name).exists()
    if not exists:
        return None

    try:
        return picture.url
    except ValueError:
        return None


class ProfilePictureUploadSerializer(serializers.Serializer):
    """Validates multipart profile picture uploads using backend format and size checks."""

    profile_picture = serializers.ImageField(
        required=True,
        allow_empty_file=False,
        validators=[validate_profile_picture],
    )


def _reject_immutable_fields(initial_data, forbidden_fields: dict[str, str]):
    """Raise a clear ValidationError if a client tries to mutate protected fields."""
    if not isinstance(initial_data, dict):
        return
    errors = {
        field: message
        for field, message in forbidden_fields.items()
        if field in initial_data
    }
    if errors:
        raise serializers.ValidationError(errors)


ALLOWED_SOCIAL_LINK_KEYS = ('linkedin', 'github', 'facebook', 'instagram', 'youtube')


def _clean_whatsapp_number(value: str | None) -> str:
    raw = (value or '').strip()
    if not raw:
        return ''
    normalized = re.sub(r'[\s\-().]+', '', raw)
    if not re.fullmatch(r'\+?\d{7,15}', normalized):
        raise serializers.ValidationError(
            'Enter a valid WhatsApp number (7 to 15 digits, optional leading +).'
        )
    return normalized


def _clean_social_links(value) -> dict[str, str]:
    if value is None:
        return {}
    if not isinstance(value, dict):
        raise serializers.ValidationError('Social links must be an object.')
    cleaned: dict[str, str] = {}
    for key in ALLOWED_SOCIAL_LINK_KEYS:
        raw_url = str(value.get(key, '') or '').strip()
        if not raw_url:
            continue
        lower = raw_url.lower()
        if lower.startswith(('javascript:', 'data:', 'vbscript:')):
            raise serializers.ValidationError(
                {key: f'Invalid URL scheme for {key.capitalize()}.'}
            )
        candidate = (
            raw_url
            if raw_url.startswith(('http://', 'https://'))
            else f'https://{raw_url}'
        )
        parsed = urlparse(candidate)
        if parsed.scheme not in ('http', 'https') or not parsed.netloc or '.' not in parsed.netloc:
            raise serializers.ValidationError(
                {key: f'Enter a valid URL for {key.capitalize()}.'}
            )
        cleaned[key] = candidate[:300]
    return cleaned


class StudentProfileSerializer(serializers.ModelSerializer):
    profile_picture = serializers.SerializerMethodField()

    class Meta:
        model = StudentProfile
        fields = [
            'student_id',
            'department',
            'batch_or_semester',
            'research_interests',
            'whatsapp_number',
            'social_links',
            'profile_picture',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['profile_picture', 'created_at', 'updated_at']

    def get_profile_picture(self, obj: StudentProfile) -> str | None:
        return get_profile_picture_url(obj)


def _clean_research_interests(value) -> list[str]:
    if not isinstance(value, list):
        raise serializers.ValidationError(
            'Research interests must be a list of strings.'
        )
    cleaned: list[str] = []
    seen: set[str] = set()
    for item in value:
        if not isinstance(item, str):
            raise serializers.ValidationError(
                'Each research interest must be a string.'
            )
        trimmed = item.strip()
        if trimmed and trimmed.lower() not in seen:
            seen.add(trimmed.lower())
            cleaned.append(trimmed)
    return cleaned


def _clean_achievements(value) -> list[dict]:
    if not isinstance(value, list):
        raise serializers.ValidationError('Achievements must be a list of items.')
    cleaned: list[dict] = []
    for item in value:
        if isinstance(item, str):
            title = item.strip()
            if title:
                cleaned.append({'title': title, 'issuer': '', 'year': '', 'description': ''})
            continue
        if not isinstance(item, dict):
            raise serializers.ValidationError('Each achievement must be an object.')
        title = str(item.get('title', '') or '').strip()
        issuer = str(item.get('issuer', '') or '').strip()
        year = str(item.get('year', '') or '').strip()
        description = str(item.get('description', '') or '').strip()
        if not any([title, issuer, year, description]):
            continue
        if not title:
            raise serializers.ValidationError('Each achievement must include a title.')
        cleaned.append({
            'title': title[:200],
            'issuer': issuer[:150],
            'year': year[:20],
            'description': description[:500],
        })
    return cleaned


def _clean_education(value) -> list[dict]:
    if not isinstance(value, list):
        raise serializers.ValidationError('Education must be a list of degree entries.')
    cleaned: list[dict] = []
    for item in value:
        if not isinstance(item, dict):
            raise serializers.ValidationError('Each education entry must be an object.')
        degree = str(item.get('degree', '') or '').strip()
        institution = str(item.get('institution', '') or '').strip()
        field_of_study = str(item.get('field_of_study', '') or '').strip()
        start_year = str(item.get('start_year', '') or '').strip()
        end_year = str(item.get('end_year', '') or '').strip()
        if not any([degree, institution, field_of_study, start_year, end_year]):
            continue
        if not degree or not institution:
            raise serializers.ValidationError(
                'Each education entry must include both a degree and an institution.'
            )
        cleaned.append({
            'degree': degree[:150],
            'institution': institution[:180],
            'field_of_study': field_of_study[:150],
            'start_year': start_year[:16],
            'end_year': end_year[:16],
        })
    return cleaned


def _clean_verified_certificates(value) -> list[dict]:
    if not isinstance(value, list):
        raise serializers.ValidationError(
            'Verified certificates must be a list of certificate entries.'
        )
    cleaned: list[dict] = []
    for item in value:
        if not isinstance(item, dict):
            raise serializers.ValidationError('Each certificate entry must be an object.')
        name = str(item.get('name', '') or '').strip()
        issuer = str(item.get('issuer', '') or '').strip()
        issue_date = str(item.get('issue_date', '') or '').strip()
        credential_id = str(item.get('credential_id', '') or '').strip()
        credential_url = str(item.get('credential_url', '') or '').strip()
        is_verified = bool(item.get('is_verified', True))
        if not any([name, issuer, issue_date, credential_id, credential_url]):
            continue
        if not name or not issuer:
            raise serializers.ValidationError(
                'Each certificate entry must include both a certificate name and issuer.'
            )
        if credential_url and not (
            credential_url.startswith('https://') or credential_url.startswith('http://')
        ):
            raise serializers.ValidationError(
                'Certificate verification URL must start with http:// or https://.'
            )
        cleaned.append({
            'name': name[:180],
            'issuer': issuer[:150],
            'issue_date': issue_date[:40],
            'credential_id': credential_id[:100],
            'credential_url': credential_url[:300],
            'is_verified': is_verified,
        })
    return cleaned


def _resolve_faculty_quota(obj: FacultyProfile) -> dict[str, int]:
    cached = getattr(obj, '_cached_quota_summary', None)
    if cached is not None:
        return cached
    confirmed_annotated = getattr(obj, 'confirmed_load_count', None)
    reserved_annotated = getattr(obj, 'reserved_load_count', None)
    quota = int(obj.max_supervision_quota or 0)
    if confirmed_annotated is not None and reserved_annotated is not None:
        confirmed_load = int(confirmed_annotated)
        reserved_load = int(reserved_annotated)
        used_slots = confirmed_load + reserved_load
        summary = {
            'max_supervision_quota': quota,
            'confirmed_load': confirmed_load,
            'reserved_load': reserved_load,
            'used_slots': used_slots,
            'active_load': used_slots,
            'available_slots': max(0, quota - used_slots),
        }
    else:
        from apps.projects.models import AcademicTerm
        from apps.projects.services import get_faculty_quota_summary

        summary = get_faculty_quota_summary(obj, AcademicTerm.get_active_term())
    obj._cached_quota_summary = summary
    return summary


def _resolve_student_current_team(obj: StudentProfile) -> dict | None:
    from apps.teams.models import TeamMembership, TeamStatus
    from apps.teams.services import resolve_department_policy

    membership = (
        TeamMembership.objects.select_related('team')
        .filter(student=obj, is_active=True)
        .exclude(team__status=TeamStatus.DISBANDED)
        .first()
    )
    if membership is None:
        return None
    team = membership.team
    member_count = TeamMembership.objects.filter(team=team, is_active=True).count()
    policy = resolve_department_policy(team.department)
    return {
        'id': team.id,
        'name': team.name,
        'status': team.status,
        'role': membership.role,
        'member_count': member_count,
        'max_members': policy.max_team_size,
    }


class FacultyProfileSerializer(serializers.ModelSerializer):
    profile_picture = serializers.SerializerMethodField()
    confirmed_load = serializers.SerializerMethodField()
    reserved_load = serializers.SerializerMethodField()
    used_slots = serializers.SerializerMethodField()
    active_load = serializers.SerializerMethodField()
    available_slots = serializers.SerializerMethodField()

    class Meta:
        model = FacultyProfile
        fields = [
            'department',
            'designation',
            'biography',
            'research_interests',
            'achievements',
            'education',
            'verified_certificates',
            'completed_theses_count',
            'supervised_students_count',
            'max_supervision_quota',
            'confirmed_load',
            'reserved_load',
            'used_slots',
            'active_load',
            'available_slots',
            'whatsapp_number',
            'social_links',
            'profile_picture',
            'created_at',
            'updated_at',
        ]
        read_only_fields = [
            'completed_theses_count',
            'supervised_students_count',
            'max_supervision_quota',
            'confirmed_load',
            'reserved_load',
            'used_slots',
            'active_load',
            'available_slots',
            'profile_picture',
            'created_at',
            'updated_at',
        ]

    def get_profile_picture(self, obj: FacultyProfile) -> str | None:
        return get_profile_picture_url(obj)

    def get_confirmed_load(self, obj: FacultyProfile) -> int:
        return _resolve_faculty_quota(obj)['confirmed_load']

    def get_reserved_load(self, obj: FacultyProfile) -> int:
        return _resolve_faculty_quota(obj)['reserved_load']

    def get_used_slots(self, obj: FacultyProfile) -> int:
        return _resolve_faculty_quota(obj)['used_slots']

    def get_active_load(self, obj: FacultyProfile) -> int:
        return _resolve_faculty_quota(obj)['used_slots']

    def get_available_slots(self, obj: FacultyProfile) -> int:
        return _resolve_faculty_quota(obj)['available_slots']

    def validate_whatsapp_number(self, value):
        return _clean_whatsapp_number(value)

    def validate_social_links(self, value):
        return _clean_social_links(value)

    def validate_recovery_email(self, value: str) -> str:
        cleaned = (value or '').strip().lower()
        if not cleaned:
            return ''
        try:
            return validate_gmail_address(cleaned, field_label='Recovery Gmail')
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages[0])

    def validate_research_interests(self, value):
        return _clean_research_interests(value)

    def validate_achievements(self, value):
        return _clean_achievements(value)

    def validate_education(self, value):
        return _clean_education(value)

    def validate_verified_certificates(self, value):
        return _clean_verified_certificates(value)


class CoordinatorProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = CoordinatorProfile
        fields = [
            'department',
            'created_at',
            'updated_at',
        ]
        read_only_fields = fields


class UserSerializer(serializers.ModelSerializer):
    role_display = serializers.CharField(source='get_role_display', read_only=True)
    pending_email_change = serializers.SerializerMethodField()
    student_profile = serializers.SerializerMethodField()
    faculty_profile = serializers.SerializerMethodField()
    coordinator_profile = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id',
            'email',
            'recovery_email',
            'is_email_verified',
            'pending_email_change',
            'first_name',
            'last_name',
            'role',
            'role_display',
            'is_active',
            'date_joined',
            'student_profile',
            'faculty_profile',
            'coordinator_profile',
        ]
        read_only_fields = fields

    def get_pending_email_change(self, obj: User) -> str | None:
        from .email_verification import get_pending_email_change

        return get_pending_email_change(obj)

    def get_student_profile(self, obj: User):
        if obj.role != UserRole.STUDENT:
            return None
        profile = getattr(obj, 'student_profile', None)
        if profile is None:
            return None
        return StudentProfileSerializer(profile).data

    def get_faculty_profile(self, obj: User):
        if obj.role != UserRole.FACULTY:
            return None
        profile = getattr(obj, 'faculty_profile', None)
        if profile is None:
            return None
        return FacultyProfileSerializer(profile).data

    def get_coordinator_profile(self, obj: User):
        if obj.role != UserRole.COORDINATOR:
            return None
        profile = getattr(obj, 'coordinator_profile', None)
        if profile is None:
            return None
        return CoordinatorProfileSerializer(profile).data


class StudentRegistrationSerializer(serializers.Serializer):
    email = serializers.EmailField()
    recovery_email = serializers.EmailField(
        required=False,
        allow_blank=True,
        default='',
    )
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    confirm_password = serializers.CharField(
        write_only=True,
        required=False,
        trim_whitespace=False,
    )
    first_name = serializers.CharField(max_length=150)
    last_name = serializers.CharField(max_length=150)
    student_id = serializers.CharField(max_length=50)
    department = serializers.CharField(max_length=120)
    batch_or_semester = serializers.CharField(max_length=60)

    def validate_email(self, value: str) -> str:
        try:
            normalized = validate_gmail_address(value, field_label='Login Gmail')
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages[0])
        if User.objects.filter(email__iexact=normalized).exists():
            raise serializers.ValidationError(
                'An account with this Gmail address already exists.'
            )
        return normalized

    def validate_recovery_email(self, value: str) -> str:
        cleaned = (value or '').strip().lower()
        if not cleaned:
            return ''
        try:
            return validate_gmail_address(cleaned, field_label='Recovery Gmail')
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages[0])

    def validate_student_id(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Student ID is required.')
        if StudentProfile.objects.filter(student_id__iexact=cleaned).exists():
            raise serializers.ValidationError(
                'A student with this student ID is already registered.'
            )
        return cleaned

    def validate_first_name(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('First name is required.')
        return cleaned

    def validate_last_name(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Last name is required.')
        return cleaned

    def validate_department(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Department is required.')
        return cleaned

    def validate_batch_or_semester(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Batch or semester is required.')
        return cleaned

    def validate(self, attrs):
        raw_role = (
            self.initial_data.get('role')
            if isinstance(self.initial_data, dict)
            else None
        )
        if raw_role is not None and str(raw_role).upper() != UserRole.STUDENT:
            raise serializers.ValidationError(
                {'role': 'Public registration is restricted to students only.'}
            )

        _reject_immutable_fields(
            self.initial_data,
            {
                'is_staff': 'Cannot set staff privileges during registration.',
                'is_superuser': 'Cannot set superuser privileges during registration.',
                'is_active': 'Cannot override account activation status during registration.',
            },
        )

        confirm_password = attrs.get('confirm_password')
        if confirm_password is not None and attrs['password'] != confirm_password:
            raise serializers.ValidationError(
                {'confirm_password': 'Passwords do not match.'}
            )

        candidate_user = User(
            email=attrs['email'],
            first_name=attrs['first_name'],
            last_name=attrs['last_name'],
            role=UserRole.STUDENT,
        )
        try:
            validate_password(attrs['password'], user=candidate_user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({'password': list(exc.messages)})
        return attrs

    def create(self, validated_data):
        validated_data.pop('confirm_password', None)
        password = validated_data.pop('password')
        student_id = validated_data.pop('student_id')
        department = validated_data.pop('department')
        batch_or_semester = validated_data.pop('batch_or_semester')

        with transaction.atomic():
            user = User.objects.create_user(
                email=validated_data['email'],
                recovery_email=validated_data.get('recovery_email', ''),
                password=password,
                first_name=validated_data['first_name'],
                last_name=validated_data['last_name'],
                role=UserRole.STUDENT,
                is_active=False,
                is_email_verified=False,
            )
            StudentProfile.objects.create(
                user=user,
                student_id=student_id,
                department=department,
                batch_or_semester=batch_or_semester,
            )
        return user


class LoginSerializer(serializers.Serializer):
    identifier = serializers.CharField(required=False, allow_blank=True)
    email = serializers.CharField(required=False, allow_blank=True)
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate(self, attrs):
        raw_identifier = attrs.get('identifier') or attrs.get('email') or ''
        cleaned = raw_identifier.strip()
        if not cleaned:
            raise serializers.ValidationError(
                {'identifier': 'Email address or Student ID is required.'}
            )
        attrs['identifier'] = cleaned
        return attrs


class ProfileUpdateSerializer(serializers.Serializer):
    """Allows authenticated users to update their own editable profile fields."""

    first_name = serializers.CharField(max_length=150, required=False)
    last_name = serializers.CharField(max_length=150, required=False)
    recovery_email = serializers.EmailField(required=False, allow_blank=True)
    department = serializers.CharField(max_length=120, required=False)
    batch_or_semester = serializers.CharField(max_length=60, required=False)
    research_interests = serializers.ListField(
        child=serializers.CharField(),
        required=False,
    )
    whatsapp_number = serializers.CharField(
        max_length=30,
        required=False,
        allow_blank=True,
    )
    social_links = serializers.JSONField(required=False)
    max_supervision_quota = serializers.IntegerField(
        min_value=1,
        max_value=50,
        required=False,
    )

    def validate_recovery_email(self, value: str) -> str:
        cleaned = (value or '').strip().lower()
        if not cleaned:
            return ''
        try:
            return validate_gmail_address(cleaned, field_label='Recovery Gmail')
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages[0])

    def validate_research_interests(self, value):
        return _clean_research_interests(value)

    def validate_whatsapp_number(self, value):
        return _clean_whatsapp_number(value)

    def validate_social_links(self, value):
        return _clean_social_links(value)

    def validate(self, attrs):
        _reject_immutable_fields(
            self.initial_data,
            {
                'role': 'You cannot change your own role.',
                'is_staff': 'You cannot modify staff privileges.',
                'is_superuser': 'You cannot modify superuser privileges.',
                'is_active': 'You cannot change your account active status.',
                'email': 'Use the email verification flow in Edit Profile to update your email address.',
                'student_id': 'Student ID cannot be changed after registration.',
            },
        )
        for key in ('first_name', 'last_name', 'department', 'batch_or_semester'):
            if key in attrs:
                cleaned = attrs[key].strip()
                if not cleaned:
                    raise serializers.ValidationError(
                        {key: f'{key.replace("_", " ").capitalize()} cannot be blank.'}
                    )
                attrs[key] = cleaned
        return attrs

    def update(self, instance: User, validated_data):
        user_fields_changed = []
        for field in ('first_name', 'last_name', 'recovery_email'):
            if field in validated_data:
                setattr(instance, field, validated_data[field])
                user_fields_changed.append(field)

        with transaction.atomic():
            if user_fields_changed:
                instance.save(update_fields=user_fields_changed)

            if instance.role == UserRole.STUDENT:
                profile = getattr(instance, 'student_profile', None)
                if profile is not None:
                    profile_fields_changed = []
                    for field in (
                        'department',
                        'batch_or_semester',
                        'research_interests',
                        'whatsapp_number',
                        'social_links',
                    ):
                        if field in validated_data:
                            setattr(profile, field, validated_data[field])
                            profile_fields_changed.append(field)
                    if profile_fields_changed:
                        profile.save(update_fields=profile_fields_changed + ['updated_at'])

        instance.refresh_from_db()
        return instance


class FacultyProfileUpdateSerializer(FacultyProfileSerializer):
    """Validates updates to the authenticated faculty member's own profile."""

    def validate(self, attrs):
        _reject_immutable_fields(
            self.initial_data,
            {
                'role': 'You cannot change your own role.',
                'user': 'Cannot reassign faculty profile ownership.',
                'completed_theses_count': 'Completed theses count is managed by the system.',
                'supervised_students_count': 'Supervised students count is managed by the system.',
                'max_supervision_quota': 'Supervision quota is managed by administrators.',
            },
        )
        for key in ('department', 'designation'):
            if key in attrs and isinstance(attrs[key], str):
                attrs[key] = attrs[key].strip()
        return attrs


class FacultyDirectorySerializer(serializers.ModelSerializer):
    """Read-only public-directory view of an active faculty member's profile."""

    user_id = serializers.IntegerField(source='user.id', read_only=True)
    first_name = serializers.CharField(source='user.first_name', read_only=True)
    last_name = serializers.CharField(source='user.last_name', read_only=True)
    full_name = serializers.CharField(source='user.full_name', read_only=True)
    email = serializers.EmailField(source='user.email', read_only=True)
    profile_picture = serializers.SerializerMethodField()
    confirmed_load = serializers.SerializerMethodField()
    reserved_load = serializers.SerializerMethodField()
    used_slots = serializers.SerializerMethodField()
    active_load = serializers.SerializerMethodField()
    available_slots = serializers.SerializerMethodField()

    class Meta:
        model = FacultyProfile
        fields = [
            'id',
            'user_id',
            'first_name',
            'last_name',
            'full_name',
            'email',
            'department',
            'designation',
            'biography',
            'research_interests',
            'achievements',
            'education',
            'verified_certificates',
            'completed_theses_count',
            'supervised_students_count',
            'max_supervision_quota',
            'confirmed_load',
            'reserved_load',
            'used_slots',
            'active_load',
            'available_slots',
            'whatsapp_number',
            'social_links',
            'profile_picture',
            'updated_at',
        ]
        read_only_fields = fields

    def get_profile_picture(self, obj: FacultyProfile) -> str | None:
        return get_profile_picture_url(obj)

    def get_confirmed_load(self, obj: FacultyProfile) -> int:
        return _resolve_faculty_quota(obj)['confirmed_load']

    def get_reserved_load(self, obj: FacultyProfile) -> int:
        return _resolve_faculty_quota(obj)['reserved_load']

    def get_used_slots(self, obj: FacultyProfile) -> int:
        return _resolve_faculty_quota(obj)['used_slots']

    def get_active_load(self, obj: FacultyProfile) -> int:
        return _resolve_faculty_quota(obj)['used_slots']

    def get_available_slots(self, obj: FacultyProfile) -> int:
        return _resolve_faculty_quota(obj)['available_slots']


class StudentDirectorySerializer(serializers.ModelSerializer):
    """Read-only directory view of an active student profile."""

    user_id = serializers.IntegerField(source='user.id', read_only=True)
    first_name = serializers.CharField(source='user.first_name', read_only=True)
    last_name = serializers.CharField(source='user.last_name', read_only=True)
    full_name = serializers.CharField(source='user.full_name', read_only=True)
    email = serializers.EmailField(source='user.email', read_only=True)
    profile_picture = serializers.SerializerMethodField()
    current_team = serializers.SerializerMethodField()

    class Meta:
        model = StudentProfile
        fields = [
            'id',
            'user_id',
            'first_name',
            'last_name',
            'full_name',
            'email',
            'student_id',
            'department',
            'batch_or_semester',
            'research_interests',
            'whatsapp_number',
            'social_links',
            'profile_picture',
            'current_team',
            'updated_at',
        ]
        read_only_fields = fields

    def get_profile_picture(self, obj: StudentProfile) -> str | None:
        return get_profile_picture_url(obj)

    def get_current_team(self, obj: StudentProfile) -> dict | None:
        team_map = self.context.get('current_team_map')
        if team_map is not None:
            return team_map.get(obj.pk)
        return _resolve_student_current_team(obj)


class StudentDirectoryDetailSerializer(StudentDirectorySerializer):
    """Student profile detail view including OPEN student-published opportunities and invite status."""

    open_opportunities = serializers.SerializerMethodField()
    pending_invitation = serializers.SerializerMethodField()

    class Meta(StudentDirectorySerializer.Meta):
        fields = StudentDirectorySerializer.Meta.fields + [
            'open_opportunities',
            'pending_invitation',
        ]
        read_only_fields = fields

    def get_pending_invitation(self, obj: StudentProfile) -> dict | None:
        return self.context.get('pending_invitation')

    def get_open_opportunities(self, obj: StudentProfile):
        qs = obj.research_opportunities.filter(status='OPEN').order_by(
            '-created_at',
            '-id',
        )
        return [
            {
                'id': opp.id,
                'title': opp.title,
                'research_area': opp.research_area,
                'required_skills': opp.required_skills,
                'max_teams': opp.max_teams,
                'status': opp.status,
                'created_at': opp.created_at,
            }
            for opp in qs
        ]


class FacultyRankingSerializer(serializers.ModelSerializer):
    """Public leaderboard representation of active faculty ranked by theses & students."""

    full_name = serializers.CharField(source='user.full_name', read_only=True)
    first_name = serializers.CharField(source='user.first_name', read_only=True)
    last_name = serializers.CharField(source='user.last_name', read_only=True)
    profile_picture = serializers.SerializerMethodField()
    open_opportunities_count = serializers.IntegerField(read_only=True)
    completed_theses_count = serializers.SerializerMethodField()
    supervised_students_count = serializers.SerializerMethodField()
    completed_projects_count = serializers.SerializerMethodField()
    active_supervisions_count = serializers.SerializerMethodField()
    confirmed_load = serializers.SerializerMethodField()
    reserved_load = serializers.SerializerMethodField()
    used_slots = serializers.SerializerMethodField()
    active_load = serializers.SerializerMethodField()
    available_slots = serializers.SerializerMethodField()

    class Meta:
        model = FacultyProfile
        fields = [
            'id',
            'first_name',
            'last_name',
            'full_name',
            'department',
            'designation',
            'profile_picture',
            'completed_theses_count',
            'supervised_students_count',
            'completed_projects_count',
            'active_supervisions_count',
            'max_supervision_quota',
            'confirmed_load',
            'reserved_load',
            'used_slots',
            'active_load',
            'available_slots',
            'open_opportunities_count',
        ]
        read_only_fields = fields

    def get_profile_picture(self, obj: FacultyProfile) -> str | None:
        return get_profile_picture_url(obj)

    def get_completed_projects_count(self, obj: FacultyProfile) -> int:
        return int(getattr(obj, 'completed_projects_count', 0) or 0)

    def get_active_supervisions_count(self, obj: FacultyProfile) -> int:
        return int(getattr(obj, 'active_supervisions_count', 0) or 0)

    def get_completed_theses_count(self, obj: FacultyProfile) -> int:
        return int(obj.completed_theses_count or 0) + self.get_completed_projects_count(obj)

    def get_supervised_students_count(self, obj: FacultyProfile) -> int:
        return int(obj.supervised_students_count or 0) + int(
            getattr(obj, 'supervised_team_members_count', 0) or 0
        )

    def get_confirmed_load(self, obj: FacultyProfile) -> int:
        return _resolve_faculty_quota(obj)['confirmed_load']

    def get_reserved_load(self, obj: FacultyProfile) -> int:
        return _resolve_faculty_quota(obj)['reserved_load']

    def get_used_slots(self, obj: FacultyProfile) -> int:
        return _resolve_faculty_quota(obj)['used_slots']

    def get_active_load(self, obj: FacultyProfile) -> int:
        return _resolve_faculty_quota(obj)['used_slots']

    def get_available_slots(self, obj: FacultyProfile) -> int:
        return _resolve_faculty_quota(obj)['available_slots']


class FacultyDirectoryDetailSerializer(FacultyDirectorySerializer):
    """Faculty profile detail view including OPEN research opportunities."""

    open_opportunities = serializers.SerializerMethodField()

    class Meta(FacultyDirectorySerializer.Meta):
        fields = FacultyDirectorySerializer.Meta.fields + ['open_opportunities']
        read_only_fields = fields

    def get_open_opportunities(self, obj: FacultyProfile):
        qs = obj.research_opportunities.filter(status='OPEN').order_by(
            '-created_at',
            '-id',
        )
        return [
            {
                'id': opp.id,
                'title': opp.title,
                'research_area': opp.research_area,
                'required_skills': opp.required_skills,
                'max_teams': opp.max_teams,
                'status': opp.status,
                'created_at': opp.created_at,
            }
            for opp in qs
        ]


class FacultyManageSerializer(serializers.ModelSerializer):
    """Management representation of a faculty user and their FacultyProfile."""

    user_id = serializers.IntegerField(source='user.id', read_only=True)
    first_name = serializers.CharField(source='user.first_name', read_only=True)
    last_name = serializers.CharField(source='user.last_name', read_only=True)
    full_name = serializers.CharField(source='user.full_name', read_only=True)
    email = serializers.EmailField(source='user.email', read_only=True)
    profile_picture = serializers.SerializerMethodField()
    is_active = serializers.BooleanField(source='user.is_active', read_only=True)
    date_joined = serializers.DateTimeField(source='user.date_joined', read_only=True)
    confirmed_load = serializers.SerializerMethodField()
    reserved_load = serializers.SerializerMethodField()
    used_slots = serializers.SerializerMethodField()
    active_load = serializers.SerializerMethodField()
    available_slots = serializers.SerializerMethodField()

    class Meta:
        model = FacultyProfile
        fields = [
            'id',
            'user_id',
            'first_name',
            'last_name',
            'full_name',
            'email',
            'department',
            'designation',
            'biography',
            'research_interests',
            'achievements',
            'education',
            'verified_certificates',
            'completed_theses_count',
            'supervised_students_count',
            'max_supervision_quota',
            'confirmed_load',
            'reserved_load',
            'used_slots',
            'active_load',
            'available_slots',
            'whatsapp_number',
            'social_links',
            'profile_picture',
            'is_active',
            'date_joined',
            'created_at',
            'updated_at',
        ]
        read_only_fields = fields

    def get_profile_picture(self, obj: FacultyProfile) -> str | None:
        return get_profile_picture_url(obj)

    def get_confirmed_load(self, obj: FacultyProfile) -> int:
        return _resolve_faculty_quota(obj)['confirmed_load']

    def get_reserved_load(self, obj: FacultyProfile) -> int:
        return _resolve_faculty_quota(obj)['reserved_load']

    def get_used_slots(self, obj: FacultyProfile) -> int:
        return _resolve_faculty_quota(obj)['used_slots']

    def get_active_load(self, obj: FacultyProfile) -> int:
        return _resolve_faculty_quota(obj)['used_slots']

    def get_available_slots(self, obj: FacultyProfile) -> int:
        return _resolve_faculty_quota(obj)['available_slots']


class FacultyCreateSerializer(serializers.Serializer):
    """Validates and provisions a FACULTY User and FacultyProfile."""

    first_name = serializers.CharField(max_length=150)
    last_name = serializers.CharField(max_length=150)
    email = serializers.EmailField()
    department = serializers.CharField(max_length=120)
    designation = serializers.CharField(max_length=120)
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_email(self, value: str) -> str:
        normalized = value.strip().lower()
        if User.objects.filter(email__iexact=normalized).exists():
            raise serializers.ValidationError(
                'An account with this email address already exists.'
            )
        return normalized

    def validate_recovery_email(self, value: str) -> str:
        return (value or '').strip().lower()

    def validate_first_name(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('First name is required.')
        return cleaned

    def validate_last_name(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Last name is required.')
        return cleaned

    def validate_department(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Department is required.')
        return cleaned

    def validate_designation(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Designation is required.')
        return cleaned

    def validate(self, attrs):
        _reject_immutable_fields(
            self.initial_data,
            {
                'role': 'Faculty creation always assigns the FACULTY role.',
                'is_staff': 'Cannot assign staff privileges via faculty management.',
                'is_superuser': 'Cannot assign superuser privileges via faculty management.',
            },
        )
        candidate_user = User(
            email=attrs['email'],
            first_name=attrs['first_name'],
            last_name=attrs['last_name'],
            role=UserRole.FACULTY,
        )
        try:
            validate_password(attrs['password'], user=candidate_user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({'password': list(exc.messages)})
        return attrs

    def create(self, validated_data):
        password = validated_data.pop('password')
        department = validated_data.pop('department')
        designation = validated_data.pop('designation')

        with transaction.atomic():
            user = User.objects.create_user(
                email=validated_data['email'],
                password=password,
                first_name=validated_data['first_name'],
                last_name=validated_data['last_name'],
                role=UserRole.FACULTY,
            )
            profile, _ = FacultyProfile.objects.update_or_create(
                user=user,
                defaults={
                    'department': department,
                    'designation': designation,
                },
            )
        return profile


class FacultyManageUpdateSerializer(serializers.Serializer):
    """Validates updates to a faculty member's user and academic profile."""

    first_name = serializers.CharField(max_length=150, required=False)
    last_name = serializers.CharField(max_length=150, required=False)
    recovery_email = serializers.EmailField(required=False, allow_blank=True)
    department = serializers.CharField(max_length=120, required=False)
    designation = serializers.CharField(max_length=120, required=False)
    biography = serializers.CharField(required=False, allow_blank=True)
    research_interests = serializers.ListField(
        child=serializers.CharField(),
        required=False,
    )
    achievements = serializers.JSONField(required=False)
    education = serializers.JSONField(required=False)
    verified_certificates = serializers.JSONField(required=False)
    whatsapp_number = serializers.CharField(
        max_length=30,
        required=False,
        allow_blank=True,
    )
    social_links = serializers.JSONField(required=False)
    max_supervision_quota = serializers.IntegerField(
        min_value=1,
        max_value=50,
        required=False,
    )

    def validate_recovery_email(self, value: str) -> str:
        cleaned = (value or '').strip().lower()
        if not cleaned:
            return ''
        try:
            return validate_gmail_address(cleaned, field_label='Recovery Gmail')
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages[0])

    def validate_research_interests(self, value):
        return _clean_research_interests(value)

    def validate_achievements(self, value):
        return _clean_achievements(value)

    def validate_education(self, value):
        return _clean_education(value)

    def validate_verified_certificates(self, value):
        return _clean_verified_certificates(value)

    def validate_whatsapp_number(self, value):
        return _clean_whatsapp_number(value)

    def validate_social_links(self, value):
        return _clean_social_links(value)

    def validate(self, attrs):
        _reject_immutable_fields(
            self.initial_data,
            {
                'role': 'User role cannot be changed through faculty management.',
                'is_staff': 'Staff privileges cannot be modified here.',
                'is_superuser': 'Superuser privileges cannot be modified here.',
                'email': 'Email address cannot be modified through faculty editing.',
                'password': 'Password cannot be modified through faculty editing.',
                'is_active': 'Use the activation endpoint to change active status.',
            },
        )
        for key in ('first_name', 'last_name', 'department', 'designation'):
            if key in attrs:
                cleaned = attrs[key].strip()
                if not cleaned:
                    raise serializers.ValidationError(
                        {key: f'{key.replace("_", " ").capitalize()} cannot be blank.'}
                    )
                attrs[key] = cleaned
        return attrs

    def update(self, instance: FacultyProfile, validated_data):
        user = instance.user
        user_fields = []
        for field in ('first_name', 'last_name'):
            if field in validated_data:
                setattr(user, field, validated_data[field])
                user_fields.append(field)

        profile_fields = []
        for field in (
            'department',
            'designation',
            'biography',
            'research_interests',
            'achievements',
            'education',
            'verified_certificates',
            'whatsapp_number',
            'social_links',
            'max_supervision_quota',
        ):
            if field in validated_data:
                setattr(instance, field, validated_data[field])
                profile_fields.append(field)

        with transaction.atomic():
            if user_fields:
                user.save(update_fields=user_fields)
            if profile_fields:
                instance.save(update_fields=profile_fields + ['updated_at'])

        instance.refresh_from_db()
        return instance


class FacultyActivationSerializer(serializers.Serializer):
    is_active = serializers.BooleanField()


def resolve_user_from_reset_token(uid: str, token: str) -> User | None:
    """Resolve an active user if the signed password reset uid/token pair is valid."""
    if not uid or not token:
        return None
    try:
        decoded_pk = force_str(urlsafe_base64_decode(uid))
        user = User.objects.filter(pk=decoded_pk, is_active=True).first()
    except (TypeError, ValueError, OverflowError):
        return None
    if user is None:
        return None
    if not default_token_generator.check_token(user, token):
        return None
    return user


class PasswordResetRequestSerializer(serializers.Serializer):
    """Validates an email address submitted to request a password reset link."""

    email = serializers.EmailField()

    def validate_email(self, value: str) -> str:
        return value.strip().lower()


class PasswordResetTokenSerializer(serializers.Serializer):
    """Validates a password reset uid and single-use token without consuming it."""

    uid = serializers.CharField(trim_whitespace=True)
    token = serializers.CharField(trim_whitespace=True)

    def validate(self, attrs):
        user = resolve_user_from_reset_token(attrs['uid'], attrs['token'])
        if user is None:
            raise serializers.ValidationError(
                {'detail': 'This password reset link is invalid or has expired.'}
            )
        attrs['user'] = user
        return attrs


class PasswordResetCompleteSerializer(PasswordResetTokenSerializer):
    """Validates reset token, password confirmation, and password policy before saving."""

    new_password = serializers.CharField(write_only=True, trim_whitespace=False)
    confirm_password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate(self, attrs):
        attrs = super().validate(attrs)
        if attrs['new_password'] != attrs['confirm_password']:
            raise serializers.ValidationError(
                {'confirm_password': 'Passwords do not match.'}
            )
        try:
            validate_password(attrs['new_password'], user=attrs['user'])
        except DjangoValidationError as exc:
            raise serializers.ValidationError({'new_password': list(exc.messages)})
        return attrs

    def save(self, **kwargs):
        user: User = self.validated_data['user']
        user.set_password(self.validated_data['new_password'])
        user.save(update_fields=['password'])
        return user


class StudentManageSerializer(serializers.ModelSerializer):
    """Admin management representation of a student user and their StudentProfile."""

    user_id = serializers.IntegerField(source='user.id', read_only=True)
    first_name = serializers.CharField(source='user.first_name', read_only=True)
    last_name = serializers.CharField(source='user.last_name', read_only=True)
    full_name = serializers.CharField(source='user.full_name', read_only=True)
    email = serializers.EmailField(source='user.email', read_only=True)
    profile_picture = serializers.SerializerMethodField()
    is_active = serializers.BooleanField(source='user.is_active', read_only=True)
    date_joined = serializers.DateTimeField(source='user.date_joined', read_only=True)

    class Meta:
        model = StudentProfile
        fields = [
            'id',
            'user_id',
            'first_name',
            'last_name',
            'full_name',
            'email',
            'student_id',
            'department',
            'batch_or_semester',
            'research_interests',
            'whatsapp_number',
            'social_links',
            'profile_picture',
            'is_active',
            'date_joined',
            'created_at',
            'updated_at',
        ]
        read_only_fields = fields

    def get_profile_picture(self, obj: StudentProfile) -> str | None:
        return get_profile_picture_url(obj)


class StudentManageCreateSerializer(serializers.Serializer):
    """Validates and provisions a STUDENT user and StudentProfile by an admin."""

    first_name = serializers.CharField(max_length=150)
    last_name = serializers.CharField(max_length=150)
    email = serializers.EmailField()
    student_id = serializers.CharField(max_length=50)
    department = serializers.CharField(max_length=120)
    batch_or_semester = serializers.CharField(max_length=60)
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_email(self, value: str) -> str:
        try:
            normalized = validate_gmail_address(value, field_label='Login Gmail')
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages[0])
        if User.objects.filter(email__iexact=normalized).exists():
            raise serializers.ValidationError(
                'An account with this Gmail address already exists.'
            )
        return normalized

    def validate_recovery_email(self, value: str) -> str:
        cleaned = (value or '').strip().lower()
        if not cleaned:
            return ''
        try:
            return validate_gmail_address(cleaned, field_label='Recovery Gmail')
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages[0])

    def validate_student_id(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Student ID is required.')
        if StudentProfile.objects.filter(student_id__iexact=cleaned).exists():
            raise serializers.ValidationError(
                'A student with this student ID is already registered.'
            )
        return cleaned

    def validate_first_name(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('First name is required.')
        return cleaned

    def validate_last_name(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Last name is required.')
        return cleaned

    def validate_department(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Department is required.')
        return cleaned

    def validate_batch_or_semester(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Batch or semester is required.')
        return cleaned

    def validate(self, attrs):
        _reject_immutable_fields(
            self.initial_data,
            {
                'role': 'Student creation always assigns the STUDENT role.',
                'is_staff': 'Cannot assign staff privileges via student management.',
                'is_superuser': 'Cannot assign superuser privileges via student management.',
            },
        )
        candidate_user = User(
            email=attrs['email'],
            first_name=attrs['first_name'],
            last_name=attrs['last_name'],
            role=UserRole.STUDENT,
        )
        try:
            validate_password(attrs['password'], user=candidate_user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({'password': list(exc.messages)})
        return attrs

    def create(self, validated_data):
        password = validated_data.pop('password')
        with transaction.atomic():
            user = User.objects.create_user(
                email=validated_data['email'],
                recovery_email=validated_data.get('recovery_email', ''),
                password=password,
                first_name=validated_data['first_name'],
                last_name=validated_data['last_name'],
                role=UserRole.STUDENT,
                is_active=False,
                is_email_verified=False,
            )
            profile = StudentProfile.objects.create(
                user=user,
                student_id=validated_data['student_id'],
                department=validated_data['department'],
                batch_or_semester=validated_data['batch_or_semester'],
            )
        return profile


class StudentManageUpdateSerializer(serializers.Serializer):
    """Validates admin edits to a student account and StudentProfile."""

    first_name = serializers.CharField(max_length=150, required=False)
    last_name = serializers.CharField(max_length=150, required=False)
    student_id = serializers.CharField(max_length=50, required=False)
    department = serializers.CharField(max_length=120, required=False)
    batch_or_semester = serializers.CharField(max_length=60, required=False)
    research_interests = serializers.ListField(
        child=serializers.CharField(),
        required=False,
    )
    whatsapp_number = serializers.CharField(
        max_length=30,
        required=False,
        allow_blank=True,
    )
    social_links = serializers.JSONField(required=False)
    max_supervision_quota = serializers.IntegerField(
        min_value=1,
        max_value=50,
        required=False,
    )

    def validate_recovery_email(self, value: str) -> str:
        cleaned = (value or '').strip().lower()
        if not cleaned:
            return ''
        try:
            return validate_gmail_address(cleaned, field_label='Recovery Gmail')
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages[0])

    def validate_research_interests(self, value):
        return _clean_research_interests(value)

    def validate_whatsapp_number(self, value):
        return _clean_whatsapp_number(value)

    def validate_social_links(self, value):
        return _clean_social_links(value)

    def validate(self, attrs):
        _reject_immutable_fields(
            self.initial_data,
            {
                'role': 'User role cannot be changed through student management.',
                'is_staff': 'Staff privileges cannot be modified here.',
                'is_superuser': 'Superuser privileges cannot be modified here.',
                'email': 'Email address cannot be modified through student editing.',
                'password': 'Use the admin password endpoint to reset passwords.',
                'is_active': 'Use the activation endpoint to change active status.',
            },
        )
        for key in (
            'first_name',
            'last_name',
            'student_id',
            'department',
            'batch_or_semester',
        ):
            if key in attrs:
                cleaned = attrs[key].strip()
                if not cleaned:
                    raise serializers.ValidationError(
                        {key: f'{key.replace("_", " ").capitalize()} cannot be blank.'}
                    )
                attrs[key] = cleaned

        if 'student_id' in attrs and self.instance is not None:
            exists = (
                StudentProfile.objects.filter(student_id__iexact=attrs['student_id'])
                .exclude(pk=self.instance.pk)
                .exists()
            )
            if exists:
                raise serializers.ValidationError(
                    {'student_id': 'Another student already uses this student ID.'}
                )
        return attrs

    def update(self, instance: StudentProfile, validated_data):
        user = instance.user
        user_fields = []
        for field in ('first_name', 'last_name'):
            if field in validated_data:
                setattr(user, field, validated_data[field])
                user_fields.append(field)

        profile_fields = []
        for field in (
            'student_id',
            'department',
            'batch_or_semester',
            'research_interests',
            'whatsapp_number',
            'social_links',
        ):
            if field in validated_data:
                setattr(instance, field, validated_data[field])
                profile_fields.append(field)

        with transaction.atomic():
            if user_fields:
                user.save(update_fields=user_fields)
            if profile_fields:
                instance.save(update_fields=profile_fields + ['updated_at'])

        instance.refresh_from_db()
        return instance


class AdminManageSerializer(serializers.ModelSerializer):
    """Admin management representation for an application ADMIN user."""

    user_id = serializers.IntegerField(source='id', read_only=True)
    full_name = serializers.CharField(read_only=True)

    class Meta:
        model = User
        fields = [
            'id',
            'user_id',
            'first_name',
            'last_name',
            'full_name',
            'email',
            'is_active',
            'is_staff',
            'last_login',
            'date_joined',
        ]
        read_only_fields = fields


class AdminManageCreateSerializer(serializers.Serializer):
    """Validates and provisions an application ADMIN user account."""

    first_name = serializers.CharField(max_length=150)
    last_name = serializers.CharField(max_length=150)
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_email(self, value: str) -> str:
        normalized = value.strip().lower()
        if User.objects.filter(email__iexact=normalized).exists():
            raise serializers.ValidationError(
                'An account with this email address already exists.'
            )
        return normalized

    def validate_recovery_email(self, value: str) -> str:
        return (value or '').strip().lower()

    def validate_first_name(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('First name is required.')
        return cleaned

    def validate_last_name(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Last name is required.')
        return cleaned

    def validate(self, attrs):
        _reject_immutable_fields(
            self.initial_data,
            {
                'role': 'Admin creation always assigns the ADMIN role.',
                'is_superuser': 'Cannot assign superuser privileges via admin management.',
            },
        )
        candidate_user = User(
            email=attrs['email'],
            first_name=attrs['first_name'],
            last_name=attrs['last_name'],
            role=UserRole.ADMIN,
        )
        try:
            validate_password(attrs['password'], user=candidate_user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({'password': list(exc.messages)})
        return attrs

    def create(self, validated_data):
        password = validated_data.pop('password')
        return User.objects.create_user(
            email=validated_data['email'],
            password=password,
            first_name=validated_data['first_name'],
            last_name=validated_data['last_name'],
            role=UserRole.ADMIN,
        )


class AdminManageUpdateSerializer(serializers.Serializer):
    """Validates admin edits to an ADMIN user's profile fields."""

    first_name = serializers.CharField(max_length=150, required=False)
    last_name = serializers.CharField(max_length=150, required=False)

    def validate(self, attrs):
        _reject_immutable_fields(
            self.initial_data,
            {
                'role': 'User role cannot be changed through admin management.',
                'is_staff': 'Staff privileges cannot be modified here.',
                'is_superuser': 'Superuser privileges cannot be modified here.',
                'email': 'Email address cannot be modified through admin editing.',
                'password': 'Use the admin password endpoint to reset passwords.',
                'is_active': 'Use the activation endpoint to change active status.',
            },
        )
        for key in ('first_name', 'last_name'):
            if key in attrs:
                cleaned = attrs[key].strip()
                if not cleaned:
                    raise serializers.ValidationError(
                        {key: f'{key.replace("_", " ").capitalize()} cannot be blank.'}
                    )
                attrs[key] = cleaned
        return attrs

    def update(self, instance: User, validated_data):
        updated_fields = []
        for field in ('first_name', 'last_name'):
            if field in validated_data:
                setattr(instance, field, validated_data[field])
                updated_fields.append(field)
        if updated_fields:
            instance.save(update_fields=updated_fields)
        instance.refresh_from_db()
        return instance


class AdminDirectPasswordSerializer(serializers.Serializer):
    """Validates direct password change or recovery actions triggered by an ADMIN."""

    MODE_SET = 'set'
    MODE_TEMPORARY = 'temporary'
    MODE_RESET_LINK = 'reset_link'

    mode = serializers.ChoiceField(
        choices=[MODE_SET, MODE_TEMPORARY, MODE_RESET_LINK],
        default=MODE_SET,
    )
    new_password = serializers.CharField(
        write_only=True,
        required=False,
        trim_whitespace=False,
    )
    confirm_password = serializers.CharField(
        write_only=True,
        required=False,
        trim_whitespace=False,
    )
    send_email = serializers.BooleanField(required=False, default=False)

    def validate(self, attrs):
        target_user: User | None = self.context.get('target_user')
        mode = attrs.get('mode', self.MODE_SET)

        if mode == self.MODE_SET:
            new_password = attrs.get('new_password')
            if not new_password:
                raise serializers.ValidationError(
                    {'new_password': 'A new password is required.'}
                )
            confirm_password = attrs.get('confirm_password')
            if confirm_password is not None and new_password != confirm_password:
                raise serializers.ValidationError(
                    {'confirm_password': 'Passwords do not match.'}
                )
            try:
                validate_password(new_password, user=target_user)
            except DjangoValidationError as exc:
                raise serializers.ValidationError({'new_password': list(exc.messages)})

        elif mode == self.MODE_RESET_LINK:
            if target_user is not None and not target_user.is_active:
                raise serializers.ValidationError(
                    {
                        'detail': (
                            'Reactivate this account first or set a password directly '
                            'before generating a password reset link.'
                        )
                    }
                )
        return attrs


class NotificationSerializer(serializers.ModelSerializer):
    """Read representation of persisted in-app user notifications."""

    notification_type_display = serializers.CharField(
        source='get_notification_type_display',
        read_only=True,
    )
    actor_name = serializers.SerializerMethodField()

    class Meta:
        model = Notification
        fields = [
            'id',
            'notification_type',
            'notification_type_display',
            'title',
            'message',
            'link',
            'is_read',
            'actor_name',
            'created_at',
        ]
        read_only_fields = fields

    def get_actor_name(self, obj: Notification) -> str | None:
        if obj.actor is None:
            return None
        return obj.actor.full_name or obj.actor.email
