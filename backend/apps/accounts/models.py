from io import BytesIO
import os
import uuid

from django.conf import settings
from django.contrib.auth.models import AbstractUser, BaseUserManager
from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from django.db import models
from PIL import Image, ImageOps, UnidentifiedImageError

MAX_PROFILE_PICTURE_SIZE_BYTES = 2 * 1024 * 1024
ALLOWED_PROFILE_IMAGE_EXTENSIONS = {'.jpg', '.jpeg', '.png', '.webp'}
ALLOWED_PROFILE_IMAGE_FORMATS = {'JPEG', 'PNG', 'WEBP'}


def validate_profile_picture(file_obj) -> None:
    """Validate uploaded profile picture format, integrity, and max size (2 MB)."""
    if file_obj is None:
        return

    file_size = getattr(file_obj, 'size', None)
    if file_size is not None and file_size > MAX_PROFILE_PICTURE_SIZE_BYTES:
        raise ValidationError('Profile picture must be 2 MB or smaller.')

    ext = os.path.splitext(getattr(file_obj, 'name', '') or '')[1].lower()
    if ext not in ALLOWED_PROFILE_IMAGE_EXTENSIONS:
        raise ValidationError('Only JPG, JPEG, PNG, and WebP images are supported.')

    try:
        if hasattr(file_obj, 'seek'):
            file_obj.seek(0)
        with Image.open(file_obj) as image:
            image_format = (image.format or '').upper()
            image.verify()
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise ValidationError(
            'Upload a valid image file (JPG, JPEG, PNG, or WebP).'
        ) from exc
    finally:
        if hasattr(file_obj, 'seek'):
            file_obj.seek(0)

    if image_format not in ALLOWED_PROFILE_IMAGE_FORMATS:
        raise ValidationError('Only JPG, JPEG, PNG, and WebP images are supported.')


def _build_profile_picture_path(role_folder: str, instance, filename: str) -> str:
    ext = os.path.splitext(filename or '')[1].lower()
    if ext not in ALLOWED_PROFILE_IMAGE_EXTENSIONS:
        ext = '.png'
    return f'profile_pictures/{role_folder}/user_{instance.user_id}/{uuid.uuid4().hex}{ext}'


def student_profile_picture_path(instance, filename: str) -> str:
    return _build_profile_picture_path('students', instance, filename)


def faculty_profile_picture_path(instance, filename: str) -> str:
    return _build_profile_picture_path('faculty', instance, filename)


def delete_stored_picture(file_field) -> None:
    """Safely remove an orphaned profile picture from disk storage and StoredMedia."""
    if not file_field:
        return
    file_name = getattr(file_field, 'name', '')
    storage = getattr(file_field, 'storage', None)
    if file_name:
        try:
            StoredMedia.objects.filter(name=file_name).delete()
        except Exception:
            pass
    if file_name and storage is not None:
        try:
            storage.delete(file_name)
        except OSError:
            pass


def optimize_profile_picture(uploaded_file) -> tuple[ContentFile, str]:
    """Resize/compress an uploaded avatar to <= 512x512 for fast loading and compact DB storage."""
    if hasattr(uploaded_file, 'seek'):
        uploaded_file.seek(0)
    with Image.open(uploaded_file) as raw_img:
        img = ImageOps.exif_transpose(raw_img)
        img.thumbnail((512, 512), Image.Resampling.LANCZOS)
        buf = BytesIO()
        if img.mode in ('RGBA', 'LA', 'P'):
            img.save(buf, format='WEBP', quality=82, method=4)
            ext = '.webp'
            content_type = 'image/webp'
        else:
            img.convert('RGB').save(buf, format='JPEG', quality=82, optimize=True)
            ext = '.jpg'
            content_type = 'image/jpeg'
    content = buf.getvalue()
    return ContentFile(content, name=f'avatar{ext}'), content_type


class StoredMedia(models.Model):
    """
    Persistent PostgreSQL-backed copy of uploaded media files (avatars).

    Ensures profile pictures survive ephemeral disk resets on free hosting
    (e.g. Render) without requiring an external paid storage bucket.
    """

    name = models.CharField(max_length=255, unique=True, db_index=True)
    content_type = models.CharField(max_length=100, default='image/jpeg')
    data = models.BinaryField()
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-updated_at']

    def __str__(self) -> str:
        return f'{self.name} ({self.content_type})'


class UserRole(models.TextChoices):
    STUDENT = 'STUDENT', 'Student'
    FACULTY = 'FACULTY', 'Faculty'
    COORDINATOR = 'COORDINATOR', 'Coordinator'
    ADMIN = 'ADMIN', 'Admin'
    DEFENSE_PANEL = 'DEFENSE_PANEL', 'Defense Panel'


class UserManager(BaseUserManager):
    """Custom manager using email as the unique login identifier."""

    use_in_migrations = True

    def get_by_natural_key(self, username):
        return self.get(**{f'{self.model.USERNAME_FIELD}__iexact': username})

    def _create_user(self, email, password, **extra_fields):
        if not email:
            raise ValueError('An email address must be provided.')
        normalized_email = self.normalize_email(email).strip().lower()
        user = self.model(email=normalized_email, **extra_fields)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_user(self, email, password=None, **extra_fields):
        extra_fields.setdefault('is_staff', False)
        extra_fields.setdefault('is_superuser', False)
        extra_fields.setdefault('role', UserRole.STUDENT)
        return self._create_user(email, password, **extra_fields)

    def create_superuser(self, email, password=None, **extra_fields):
        extra_fields.setdefault('is_staff', True)
        extra_fields.setdefault('is_superuser', True)
        extra_fields.setdefault('is_active', True)
        extra_fields.setdefault('role', UserRole.ADMIN)

        if extra_fields.get('is_staff') is not True:
            raise ValueError('Superuser must have is_staff=True.')
        if extra_fields.get('is_superuser') is not True:
            raise ValueError('Superuser must have is_superuser=True.')

        return self._create_user(email, password, **extra_fields)


class User(AbstractUser):
    """
    Custom Thesis and Project Management System (TPMS) user model.

    Application roles (`role`) are intentionally kept separate from Django's
    internal admin flags (`is_staff`, `is_superuser`).
    """

    username = None
    email = models.EmailField('email address', unique=True)
    recovery_email = models.EmailField(
        'recovery email address',
        blank=True,
        default='',
        db_default='',
        db_index=True,
    )
    first_name = models.CharField('first name', max_length=150)
    last_name = models.CharField('last name', max_length=150)
    role = models.CharField(
        max_length=20,
        choices=UserRole.choices,
        default=UserRole.STUDENT,
        db_index=True,
    )
    is_email_verified = models.BooleanField(
        default=True,
        db_default=True,
        db_index=True,
    )

    USERNAME_FIELD = 'email'
    REQUIRED_FIELDS = ['first_name', 'last_name']

    objects = UserManager()

    class Meta:
        ordering = ['email']

    def save(self, *args, **kwargs):
        if self.email:
            self.email = self.email.strip().lower()
        if self.recovery_email:
            self.recovery_email = self.recovery_email.strip().lower()
        super().save(*args, **kwargs)

    @property
    def full_name(self) -> str:
        return f'{self.first_name} {self.last_name}'.strip()

    def __str__(self) -> str:
        return f'{self.email} ({self.get_role_display()})'


class StudentProfile(models.Model):
    """Academic profile linked 1-to-1 with a student user."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='student_profile',
    )
    student_id = models.CharField(max_length=50, unique=True)
    department = models.CharField(max_length=120)
    batch_or_semester = models.CharField(max_length=60)
    research_interests = models.JSONField(default=list, blank=True)
    whatsapp_number = models.CharField(max_length=30, blank=True, default='')
    social_links = models.JSONField(default=dict, blank=True)
    profile_picture = models.ImageField(
        upload_to=student_profile_picture_path,
        validators=[validate_profile_picture],
        null=True,
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['student_id']

    def __str__(self) -> str:
        return f'{self.student_id} - {self.user.email}'


class FacultyProfile(models.Model):
    """Academic and research profile linked 1-to-1 with a faculty user."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='faculty_profile',
    )
    department = models.CharField(max_length=120, blank=True, default='')
    designation = models.CharField(max_length=120, blank=True, default='')
    biography = models.TextField(blank=True, default='')
    research_interests = models.JSONField(default=list, blank=True)
    achievements = models.JSONField(default=list, blank=True)
    education = models.JSONField(default=list, blank=True)
    verified_certificates = models.JSONField(default=list, blank=True)
    completed_theses_count = models.PositiveIntegerField(default=0)
    supervised_students_count = models.PositiveIntegerField(default=0)
    max_supervision_quota = models.PositiveIntegerField(default=5)
    whatsapp_number = models.CharField(max_length=30, blank=True, default='')
    social_links = models.JSONField(default=dict, blank=True)
    profile_picture = models.ImageField(
        upload_to=faculty_profile_picture_path,
        validators=[validate_profile_picture],
        null=True,
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['user__last_name', 'user__first_name']

    def __str__(self) -> str:
        return f'{self.user.full_name or self.user.email} ({self.designation or "Faculty"})'


class CoordinatorProfile(models.Model):
    """Department authorization profile linked 1-to-1 with a coordinator user."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='coordinator_profile',
    )
    department = models.CharField(max_length=120, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['department', 'user__email']

    def __str__(self) -> str:
        dept = self.department or 'Unassigned Department'
        return f'{self.user.full_name or self.user.email} ({dept})'


class NotificationType(models.TextChoices):
    TEAM_INVITE = 'TEAM_INVITE', 'Team Invitation'
    TEAM_INVITE_ACCEPTED = 'TEAM_INVITE_ACCEPTED', 'Team Invitation Accepted'
    TEAM_INVITE_DECLINED = 'TEAM_INVITE_DECLINED', 'Team Invitation Declined'
    TEAM_JOIN_REQUEST = 'TEAM_JOIN_REQUEST', 'Team Join Request'
    TEAM_JOIN_REQUEST_ACCEPTED = 'TEAM_JOIN_REQUEST_ACCEPTED', 'Team Join Request Accepted'
    TEAM_JOIN_REQUEST_DECLINED = 'TEAM_JOIN_REQUEST_DECLINED', 'Team Join Request Declined'
    TEAM_MEMBER_REMOVED = 'TEAM_MEMBER_REMOVED', 'Team Member Removed'
    TEAM_LEADERSHIP_TRANSFERRED = 'TEAM_LEADERSHIP_TRANSFERRED', 'Leadership Transferred'
    OPPORTUNITY_APPLICATION = 'OPPORTUNITY_APPLICATION', 'Research Application'
    APPLICATION_ACCEPTED = 'APPLICATION_ACCEPTED', 'Application Accepted'
    APPLICATION_REJECTED = 'APPLICATION_REJECTED', 'Application Rejected'
    PROJECT_CREATED = 'PROJECT_CREATED', 'Project Initialized'
    SUPERVISION_REQUEST_SENT = 'SUPERVISION_REQUEST_SENT', 'Supervision Request Received'
    SUPERVISION_FACULTY_ACCEPTED = 'SUPERVISION_FACULTY_ACCEPTED', 'Faculty Accepted Supervision'
    SUPERVISION_FACULTY_DECLINED = 'SUPERVISION_FACULTY_DECLINED', 'Faculty Declined Supervision'
    SUPERVISION_CONFIRMED = 'SUPERVISION_CONFIRMED', 'Supervision Confirmed'
    SUPERVISION_REJECTED = 'SUPERVISION_REJECTED', 'Coordinator Rejected Supervision'
    PROJECT_STATUS_UPDATED = 'PROJECT_STATUS_UPDATED', 'Project Status Updated'
    MILESTONE_SUBMITTED = 'MILESTONE_SUBMITTED', 'Milestone Submitted'
    MILESTONE_REVISION_REQUIRED = 'MILESTONE_REVISION_REQUIRED', 'Milestone Revision Required'
    MILESTONE_APPROVED = 'MILESTONE_APPROVED', 'Milestone Approved'
    MILESTONE_COMMENT = 'MILESTONE_COMMENT', 'Milestone Feedback'
    MILESTONE_FEEDBACK_REPLY = 'MILESTONE_FEEDBACK_REPLY', 'Feedback Reply'
    MILESTONE_GRADED = 'MILESTONE_GRADED', 'Milestone Graded'
    DEFENSE_SCHEDULED = 'DEFENSE_SCHEDULED', 'Defense Scheduled'
    DEFENSE_EVALUATED = 'DEFENSE_EVALUATED', 'Defense Evaluation Update'
    DEFENSE_COMPLETED = 'DEFENSE_COMPLETED', 'Defense Completed & Grades Published'
    PASSWORD_UPDATED = 'PASSWORD_UPDATED', 'Password Updated'
    SYSTEM = 'SYSTEM', 'System'


class Notification(models.Model):
    """Persistent in-app notification delivered to any authenticated TPMS user."""

    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='notifications',
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='triggered_notifications',
    )
    notification_type = models.CharField(
        max_length=40,
        choices=NotificationType.choices,
        default=NotificationType.SYSTEM,
        db_index=True,
    )
    title = models.CharField(max_length=160)
    message = models.TextField()
    link = models.CharField(max_length=255, blank=True, default='')
    is_read = models.BooleanField(default=False, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at', '-id']

    def __str__(self) -> str:
        return f'{self.recipient.email}: {self.title} ({"read" if self.is_read else "unread"})'


class EmailVerificationPurpose(models.TextChoices):
    REGISTER = 'REGISTER', 'Account Activation'
    CHANGE_EMAIL = 'CHANGE_EMAIL', 'Email Change'


class EmailVerificationToken(models.Model):
    """Stores hashed 6-digit codes and one-click link tokens for email verification."""

    MAX_ATTEMPTS = 5

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='email_verification_tokens',
    )
    purpose = models.CharField(
        max_length=20,
        choices=EmailVerificationPurpose.choices,
        default=EmailVerificationPurpose.REGISTER,
        db_index=True,
    )
    target_email = models.EmailField('email address to verify', db_index=True)
    code_hash = models.CharField(max_length=64)
    link_token_hash = models.CharField(max_length=64, db_index=True)
    attempts = models.PositiveSmallIntegerField(default=0)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at', '-id']

    def __str__(self) -> str:
        return f'{self.user_id} {self.purpose} -> {self.target_email}'
