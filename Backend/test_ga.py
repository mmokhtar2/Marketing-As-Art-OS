import os
import pytest
from google.oauth2 import service_account
from google.analytics.data_v1beta import BetaAnalyticsDataClient
from google.analytics.data_v1beta.types import RunReportRequest, DateRange, Metric, Dimension

SCOPES = ["https://www.googleapis.com/auth/analytics.readonly"]
KEY_PATH = os.path.join(os.path.dirname(__file__), "credentials", "maa-analytics-key.json")
PROPERTY_ID = "YOUR_GA4_PROPERTY_ID"  # Replace with your numeric GA4 Property ID (e.g. "312345678")

def test_google_analytics_report():
    credentials = service_account.Credentials.from_service_account_file(
        KEY_PATH, 
        scopes=SCOPES
    )
    client = BetaAnalyticsDataClient(credentials=credentials)
    
    request = RunReportRequest(
        property=f"properties/{PROPERTY_ID}",
        dimensions=[Dimension(name="city")],
        metrics=[Metric(name="activeUsers")],
        date_ranges=[DateRange(start_date="7daysAgo", end_date="today")],
    )
    
    response = client.run_report(request)
    assert response is not None