"""
URL configuration for Thesis and Project Management System (TPMS).
"""

from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path

admin.site.site_header = 'Thesis and Project Management System (TPMS)'
admin.site.site_title = 'TPMS Admin'
admin.site.index_title = 'TPMS Administration'

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/', include('apps.core.urls')),
    path('api/', include('apps.accounts.urls')),
    path('api/', include('apps.research.urls')),
    path('api/', include('apps.teams.urls')),
    path('api/', include('apps.projects.urls')),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
