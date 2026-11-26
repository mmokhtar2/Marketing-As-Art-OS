"""causal: an average treatment effect, gated on the data and refuted before it may be called causal."""
from __future__ import annotations

VERSION = "1.0.0"


def run(context):
    from ordi.capabilities.causal import solve      # DoWhy and EconML load only in a job that needs them

    return solve.run(context)
