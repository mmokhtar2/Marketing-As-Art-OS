"""Chronos-2 on the CPU, if it is installed and its files are already on this machine.

By default nothing is downloaded: the pinned model must have been put in the Hugging Face cache beforehand (for
example while building the worker image). ORDI_CHRONOS_ALLOW_DOWNLOAD=true allows a download.
Anything that goes wrong is ModelUnavailable, and the forecast falls back to the statistical baseline.
"""
from __future__ import annotations

import os
from functools import lru_cache

import numpy as np

DEFAULT_MODEL = "amazon/chronos-2"
DEFAULT_REVISION = "29ec3766d36d6f73f0696f85560a422f50e8498c"


class ModelUnavailable(RuntimeError):
    pass


class ChronosModel:
    def __init__(self):
        try:
            import torch
            from chronos import Chronos2Pipeline
        except ImportError as error:
            raise ModelUnavailable(f"the model packages are not installed ({error.name or 'chronos'})") from None
        self._torch = torch
        self.model_id = os.getenv("ORDI_CHRONOS_MODEL") or DEFAULT_MODEL
        pinned = DEFAULT_REVISION if self.model_id == DEFAULT_MODEL else None
        self.revision = os.getenv("ORDI_CHRONOS_REVISION") or pinned
        download = os.getenv("ORDI_CHRONOS_ALLOW_DOWNLOAD", "").strip().lower() == "true"
        torch.set_num_threads(1)
        torch.manual_seed(0)
        try:
            self._pipeline = Chronos2Pipeline.from_pretrained(
                self.model_id, revision=self.revision, device_map="cpu", local_files_only=not download)
        except Exception as error:  # noqa: BLE001
            raise ModelUnavailable(f"the model files could not be loaded ({type(error).__name__})") from None

    def predict(self, history: np.ndarray, horizon: int, quantiles: list[float]) -> np.ndarray:
        """An array of shape (horizon, len(quantiles))."""
        context = self._torch.tensor(np.asarray(history, dtype=np.float32), dtype=self._torch.float32)
        levels, _ = self._pipeline.predict_quantiles([context], prediction_length=horizon,
                                                     quantile_levels=list(quantiles))
        return np.asarray(levels[0], dtype=float)[0]          # one series, one variable


@lru_cache(maxsize=1)
def load() -> ChronosModel:
    return ChronosModel()
