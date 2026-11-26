"""The real Chronos-2 model. Opt in: it needs ordi/worker/requirements-chronos.txt and the model files.

    ORDI_TEST_REAL_CHRONOS=1 python -m pytest ordi/tests/test_chronos_real.py
    (add ORDI_CHRONOS_ALLOW_DOWNLOAD=true to let it fetch the pinned model the first time)

It is skipped everywhere else, so no test run downloads model weights.
"""
import os

import numpy as np
import pytest

pytestmark = [pytest.mark.real_chronos,
              pytest.mark.skipif(os.getenv("ORDI_TEST_REAL_CHRONOS") != "1",
                                 reason="opt in with ORDI_TEST_REAL_CHRONOS=1")]


def test_the_real_model_returns_ordered_quantiles_and_is_repeatable():
    from ordi.capabilities.forecast import chronos

    model = chronos.load()
    history = np.tile([10.0, 14, 18, 25, 31, 22, 12], 20)
    first = model.predict(history, 7, [0.1, 0.5, 0.9])
    assert first.shape == (7, 3) and np.isfinite(first).all()
    assert (np.diff(first, axis=1) >= 0).all()
    assert np.allclose(first, model.predict(history, 7, [0.1, 0.5, 0.9]))


def test_a_full_forecast_runs_with_the_real_model():
    from ordi.tests.series import dated, forecast, seasonal

    result = forecast(dated(seasonal(140, noise=1.0)), horizon=7)
    assert result["status"] == "succeeded"
    assert result["outputs"]["chronos"]["status"] in ("used", "not_beaten"), result["outputs"]["chronos"]
