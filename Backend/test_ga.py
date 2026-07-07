from google.analytics.data_v1beta import BetaAnalyticsDataClient
from google.analytics.data_v1beta.types import RunReportRequest, DateRange, Metric

# Initialize the client (it will automatically use the credentials you just saved!)
client = BetaAnalyticsDataClient()

# REPLACE 'YOUR_PROPERTY_ID' with your actual GA4 property ID (digits only)
property_id = "YOUR_PROPERTY_ID"

request = RunReportRequest(
    property=f"properties/{property_id}",
    date_ranges=[DateRange(start_date="2026-01-01", end_date="today")],
    metrics=[Metric(name="activeUsers")],
)

response = client.run_report(request)

for row in response.rows:
    print(f"Active Users: {row.metric_values[0].value}")