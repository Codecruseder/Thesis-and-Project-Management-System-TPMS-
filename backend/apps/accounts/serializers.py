from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from rest_framework import serializers

from .models import CoordinatorProfile, FacultyProfile, StudentProfile, User, UserRole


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


class StudentProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = StudentProfile
        fields = [
            'student_id',
            'department',
            'batch_or_semester',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['created_at', 'updated_at']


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


class FacultyProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = FacultyProfile
        fields = [
            'department',
            'designation',
            'biography',
            'research_interests',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['created_at', 'updated_at']

    def validate_research_interests(self, value):
        return _clean_research_interests(value)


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
    student_profile = serializers.SerializerMethodField()
    faculty_profile = serializers.SerializerMethodField()
    coordinator_profile = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id',
            'email',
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
        normalized = value.strip().lower()
        if User.objects.filter(email__iexact=normalized).exists():
            raise serializers.ValidationError(
                'An account with this email address already exists.'
            )
        return normalized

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
                password=password,
                first_name=validated_data['first_name'],
                last_name=validated_data['last_name'],
                role=UserRole.STUDENT,
            )
            StudentProfile.objects.create(
                user=user,
                student_id=student_id,
                department=department,
                batch_or_semester=batch_or_semester,
            )
        return user


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_email(self, value: str) -> str:
        return value.strip().lower()


class ProfileUpdateSerializer(serializers.Serializer):
    """Allows authenticated users to update their own editable profile fields."""

    first_name = serializers.CharField(max_length=150, required=False)
    last_name = serializers.CharField(max_length=150, required=False)
    department = serializers.CharField(max_length=120, required=False)
    batch_or_semester = serializers.CharField(max_length=60, required=False)

    def validate(self, attrs):
        _reject_immutable_fields(
            self.initial_data,
            {
                'role': 'You cannot change your own role.',
                'is_staff': 'You cannot modify staff privileges.',
                'is_superuser': 'You cannot modify superuser privileges.',
                'is_active': 'You cannot change your account active status.',
                'email': 'Email address cannot be changed through profile updates.',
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
        for field in ('first_name', 'last_name'):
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
                    for field in ('department', 'batch_or_semester'):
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
            'updated_at',
        ]
        read_only_fields = fields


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
    is_active = serializers.BooleanField(source='user.is_active', read_only=True)
    date_joined = serializers.DateTimeField(source='user.date_joined', read_only=True)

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
            'is_active',
            'date_joined',
            'created_at',
            'updated_at',
        ]
        read_only_fields = fields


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
    department = serializers.CharField(max_length=120, required=False)
    designation = serializers.CharField(max_length=120, required=False)
    biography = serializers.CharField(required=False, allow_blank=True)
    research_interests = serializers.ListField(
        child=serializers.CharField(),
        required=False,
    )

    def validate_research_interests(self, value):
        return _clean_research_interests(value)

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
        for field in ('department', 'designation', 'biography', 'research_interests'):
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
