from django.db.models import Q, TextField, Value
from django.db.models.functions import Cast, Concat
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import FacultyProfile, UserRole
from apps.accounts.permissions import IsFaculty

from .models import OpportunityStatus, ResearchOpportunity
from .permissions import IsOpportunityOwner
from .serializers import (
    OpportunityStatusSerializer,
    ResearchOpportunitySerializer,
    ResearchOpportunityWriteSerializer,
)


def _open_opportunities_queryset():
    return (
        ResearchOpportunity.objects.select_related('faculty__user')
        .filter(
            status=OpportunityStatus.OPEN,
            faculty__user__is_active=True,
            faculty__user__role=UserRole.FACULTY,
        )
        .order_by('-created_at', '-id')
    )


class ResearchOpportunityListView(APIView):
    """
    Read-only discovery endpoint for authenticated users to browse all OPEN
    research opportunities across active faculty members.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        base_qs = _open_opportunities_queryset()
        departments = sorted(
            {
                dept.strip()
                for dept in base_qs.values_list('faculty__department', flat=True)
                if dept and dept.strip()
            }
        )

        queryset = base_qs
        search = request.query_params.get('search', '').strip()
        department = request.query_params.get('department', '').strip()
        faculty_id = request.query_params.get('faculty', '').strip()

        if department:
            queryset = queryset.filter(faculty__department__iexact=department)

        if faculty_id:
            if faculty_id.isdigit():
                queryset = queryset.filter(faculty_id=int(faculty_id))
            else:
                queryset = queryset.none()

        if search:
            queryset = queryset.annotate(
                faculty_full_name=Concat(
                    'faculty__user__first_name',
                    Value(' '),
                    'faculty__user__last_name',
                ),
                skills_text=Cast('required_skills', output_field=TextField()),
            ).filter(
                Q(title__icontains=search)
                | Q(research_area__icontains=search)
                | Q(skills_text__icontains=search)
                | Q(faculty__user__first_name__icontains=search)
                | Q(faculty__user__last_name__icontains=search)
                | Q(faculty_full_name__icontains=search)
            )

        serializer = ResearchOpportunitySerializer(queryset, many=True)
        return Response(
            {
                'opportunities': serializer.data,
                'departments': departments,
            },
            status=status.HTTP_200_OK,
        )


class ResearchOpportunityDetailView(APIView):
    """
    Read-only detail endpoint for a single OPEN research opportunity
    (or closed opportunity if viewed by its publishing faculty owner).
    """

    permission_classes = [IsAuthenticated]

    def get(self, request, pk: int):
        opportunity = get_object_or_404(
            ResearchOpportunity.objects.select_related('faculty__user'),
            pk=pk,
            faculty__user__is_active=True,
            faculty__user__role=UserRole.FACULTY,
        )
        is_owner = (
            request.user.role == UserRole.FACULTY
            and opportunity.faculty.user_id == request.user.id
        )
        if opportunity.status != OpportunityStatus.OPEN and not is_owner:
            return Response(
                {'detail': 'Research opportunity not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        return Response(
            {'opportunity': ResearchOpportunitySerializer(opportunity).data},
            status=status.HTTP_200_OK,
        )


class FacultyOpportunityListCreateView(APIView):
    """Allows an authenticated faculty member to list and publish their own opportunities."""

    permission_classes = [IsAuthenticated, IsFaculty]

    def get(self, request):
        profile, _ = FacultyProfile.objects.get_or_create(user=request.user)
        queryset = (
            ResearchOpportunity.objects.select_related('faculty__user')
            .filter(faculty=profile)
            .order_by('-created_at', '-id')
        )
        return Response(
            {'opportunities': ResearchOpportunitySerializer(queryset, many=True).data},
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        profile, _ = FacultyProfile.objects.get_or_create(user=request.user)
        serializer = ResearchOpportunityWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        opportunity = serializer.save(faculty=profile)
        return Response(
            {'opportunity': ResearchOpportunitySerializer(opportunity).data},
            status=status.HTTP_201_CREATED,
        )


class FacultyOpportunityDetailView(APIView):
    """Allows the publishing faculty member to view or edit their own opportunity."""

    permission_classes = [IsAuthenticated, IsFaculty, IsOpportunityOwner]

    def get_opportunity(self, request, pk: int) -> ResearchOpportunity:
        opportunity = get_object_or_404(
            ResearchOpportunity.objects.select_related('faculty__user'),
            pk=pk,
        )
        self.check_object_permissions(request, opportunity)
        return opportunity

    def get(self, request, pk: int):
        opportunity = self.get_opportunity(request, pk)
        return Response(
            {'opportunity': ResearchOpportunitySerializer(opportunity).data},
            status=status.HTTP_200_OK,
        )

    def patch(self, request, pk: int):
        opportunity = self.get_opportunity(request, pk)
        serializer = ResearchOpportunityWriteSerializer(
            instance=opportunity,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        updated = serializer.save()
        return Response(
            {'opportunity': ResearchOpportunitySerializer(updated).data},
            status=status.HTTP_200_OK,
        )


class FacultyOpportunityStatusView(APIView):
    """Allows the publishing faculty member to close or reopen their opportunity."""

    permission_classes = [IsAuthenticated, IsFaculty, IsOpportunityOwner]

    def patch(self, request, pk: int):
        opportunity = get_object_or_404(
            ResearchOpportunity.objects.select_related('faculty__user'),
            pk=pk,
        )
        self.check_object_permissions(request, opportunity)

        serializer = OpportunityStatusSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        opportunity.status = serializer.validated_data['status']
        opportunity.save(update_fields=['status', 'updated_at'])

        return Response(
            {'opportunity': ResearchOpportunitySerializer(opportunity).data},
            status=status.HTTP_200_OK,
        )
