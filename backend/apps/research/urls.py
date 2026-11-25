from django.urls import path

from .views import (
    FacultyOpportunityDetailView,
    FacultyOpportunityListCreateView,
    FacultyOpportunityStatusView,
    ResearchOpportunityDetailView,
    ResearchOpportunityListView,
)

urlpatterns = [
    path(
        'research-opportunities/',
        ResearchOpportunityListView.as_view(),
        name='research-opportunity-list',
    ),
    path(
        'research-opportunities/<int:pk>/',
        ResearchOpportunityDetailView.as_view(),
        name='research-opportunity-detail',
    ),
    path(
        'faculty/opportunities/',
        FacultyOpportunityListCreateView.as_view(),
        name='faculty-opportunity-list',
    ),
    path(
        'faculty/opportunities/<int:pk>/',
        FacultyOpportunityDetailView.as_view(),
        name='faculty-opportunity-detail',
    ),
    path(
        'faculty/opportunities/<int:pk>/status/',
        FacultyOpportunityStatusView.as_view(),
        name='faculty-opportunity-status',
    ),
]
