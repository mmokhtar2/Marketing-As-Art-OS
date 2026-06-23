from app.engines.prediction import prediction_engine
import uuid

# Use valid UUIDs (or fetch real IDs from your database)
TEST_BRAND_ID = "00000000-0000-0000-0000-000000000000" 
TEST_OUTPUT_ID = "00000000-0000-0000-0000-000000000001"

response = prediction_engine.store_prediction_outcome(
    brand_id=TEST_BRAND_ID,
    output_id=TEST_OUTPUT_ID,
    platform="meta",           # REQUIRED by your SQL schema
    content_type="post",       # REQUIRED by your SQL schema
    model_used="claude",
    predicted_score=0.87,      # Note: Your SQL is NUMERIC(5,4), 87 might be too large
    task_type="strategy",
)

print(response)