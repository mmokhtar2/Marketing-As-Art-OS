"""What a prediction result must satisfy before it is returned. Any violation fails the job."""
from __future__ import annotations

from typing import Any

UNIT_MEASURES = ("auc", "pr_auc", "brier")
ERROR_MEASURES = ("log_loss", "mae", "rmse")


def violations(outputs: dict[str, Any]) -> list[str]:
    found = []
    split = outputs["split"]
    if not split["train"]["to"] < split["tuning"]["from"] <= split["tuning"]["to"] < split["test"]["from"]:
        found.append("the training, tuning and test periods are not in time order")
    used = set(outputs["features_used"])
    for item in outputs["leakage"]["rejected"]:
        if item["column"] in used:
            found.append(f"a rejected column was used: {item['column']}")
    for driver in outputs["drivers"]:
        if driver["feature"] not in used or not 0 <= driver["share"] <= 1:
            found.append(f"a driver is not one of the inputs: {driver['feature']}")
    for row in outputs["metrics"]:
        if any(name in row and not 0 <= row[name] <= 1 for name in UNIT_MEASURES) or \
                any(name in row and row[name] < 0 for name in ERROR_MEASURES):
            found.append(f"a metric is out of range for {row['model']}")
    scores = outputs["scores"]
    if outputs["model_used"] == "average" and scores:
        found.append("row scores may not be given when no model beat the average")
    if outputs["scores_listed"] != len(scores) or len(scores) > outputs["scores_total"]:
        found.append("the count of scores is wrong")
    for row in scores:
        if "estimated_probability" in row and not 0 <= row["estimated_probability"] <= 1:
            found.append("a probability is outside 0 to 1")
        if "lo" in row and not row["lo"] <= row["estimate"] <= row["hi"]:
            found.append("an estimate lies outside its range")
    return found
