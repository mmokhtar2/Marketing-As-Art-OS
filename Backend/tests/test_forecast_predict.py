"""Found live: /api/forecast/predict answered 500 because it dropped the signed-in user."""
import asyncio

import main
from app.api.access_middleware import _reports_failure


def test_forecast_predict_passes_the_caller_on(monkeypatch):
    seen = []

    async def predict(req, current_user=None):
        seen.append(current_user)
        return {"status": "ok"}

    monkeypatch.setattr(main, "predict_intelligence", predict)
    user = {"id": "u"}
    asyncio.run(main.predict_forecast(main.IntelligencePredictRequest(), current_user=user))
    asyncio.run(main.predict_forecast_get(current_user=user))
    assert seen == [user, user]


def test_a_run_with_no_data_is_not_charged():
    assert _reports_failure(b'{"status": "no_data", "projections": []}')
