"""
URL configuration for Thesis and Project Management System (TPMS).
"""

import mimetypes
from pathlib import Path

from django.conf import settings
from django.contrib import admin
from django.http import FileResponse, Http404, HttpResponse
from django.urls import include, path, re_path

admin.site.site_header = 'Thesis and Project Management System (TPMS)'
admin.site.site_title = 'TPMS Admin'
admin.site.index_title = 'TPMS Administration'


def serve_media(request, path: str):
    """
    Serve uploaded media in both development and production (DEBUG=False).

    Checks local MEDIA_ROOT first; falls back to PostgreSQL StoredMedia so
    avatars persist across ephemeral disk restarts (e.g. Render free tier).
    """
    normalized = path.lstrip('/').replace('\\', '/')
    if not normalized or '..' in normalized.split('/'):
        raise Http404('Invalid media path.')

    media_root = Path(settings.MEDIA_ROOT).resolve()
    disk_path = (media_root / normalized).resolve()
    if media_root in disk_path.parents and disk_path.is_file():
        content_type, _ = mimetypes.guess_type(str(disk_path))
        response = FileResponse(
            open(disk_path, 'rb'),
            content_type=content_type or 'application/octet-stream',
        )
        response['Cache-Control'] = 'public, max-age=31536000, immutable'
        return response

    from apps.accounts.models import StoredMedia

    blob = StoredMedia.objects.filter(name=normalized).first()
    if blob is not None:
        response = HttpResponse(
            bytes(blob.data),
            content_type=blob.content_type or 'application/octet-stream',
        )
        response['Cache-Control'] = 'public, max-age=31536000, immutable'
        return response

    raise Http404('Media file not found.')


urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/', include('apps.core.urls')),
    path('api/', include('apps.accounts.urls')),
    path('api/', include('apps.research.urls')),
    path('api/', include('apps.teams.urls')),
    path('api/', include('apps.projects.urls')),
    re_path(r'^media/(?P<path>.*)$', serve_media),
]
