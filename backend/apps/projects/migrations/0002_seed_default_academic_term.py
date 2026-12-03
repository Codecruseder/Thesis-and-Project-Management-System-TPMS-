from datetime import date

from django.db import migrations


def seed_default_term(apps, schema_editor):
    AcademicTerm = apps.get_model('projects', 'AcademicTerm')
    if not AcademicTerm.objects.filter(is_active=True).exists():
        AcademicTerm.objects.get_or_create(
            name='Fall 2026',
            defaults={
                'is_active': True,
                'start_date': date(2026, 9, 1),
                'end_date': date(2026, 12, 31),
            },
        )


def reverse_default_term(apps, schema_editor):
    AcademicTerm = apps.get_model('projects', 'AcademicTerm')
    AcademicTerm.objects.filter(name='Fall 2026').delete()


class Migration(migrations.Migration):
    dependencies = [
        ('projects', '0001_initial'),
    ]

    operations = [
        migrations.RunPython(seed_default_term, reverse_default_term),
    ]
