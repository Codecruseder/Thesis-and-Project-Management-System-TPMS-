from unittest.mock import patch

from django.db import DatabaseError
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase


class HealthCheckTests(APITestCase):
    def test_health_check_returns_ok_when_database_is_reachable(self):
        with patch('apps.core.views.connection.cursor') as mock_cursor:
            mock_cursor.return_value.__enter__.return_value.execute.return_value = None
            response = self.client.get(reverse('health-check'))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['status'], 'ok')
        self.assertEqual(response.data['database'], 'connected')
        self.assertEqual(response.data['service'], 'capstoneconnect-api')

    def test_health_check_returns_503_when_database_fails(self):
        with patch('apps.core.views.connection.cursor', side_effect=DatabaseError('connection refused')):
            response = self.client.get(reverse('health-check'))

        self.assertEqual(response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertEqual(response.data['status'], 'degraded')
        self.assertEqual(response.data['database'], 'disconnected')
