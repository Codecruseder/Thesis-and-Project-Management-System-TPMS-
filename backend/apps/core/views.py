from datetime import datetime, timezone

from django.conf import settings
from django.db import DatabaseError, connection
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response


@api_view(['GET'])
@permission_classes([AllowAny])
def health_check(request):
    """
    Report API and PostgreSQL database connectivity for readiness checks.
    """
    payload = {
        'service': 'capstoneconnect-api',
        'timestamp': datetime.now(timezone.utc).isoformat(),
    }

    try:
        with connection.cursor() as cursor:
            cursor.execute('SELECT 1')
        payload['status'] = 'ok'
        payload['database'] = 'connected'
        return Response(payload, status=status.HTTP_200_OK)
    except DatabaseError as exc:
        payload['status'] = 'degraded'
        payload['database'] = 'disconnected'
        if settings.DEBUG:
            payload['detail'] = str(exc)
        return Response(payload, status=status.HTTP_503_SERVICE_UNAVAILABLE)
