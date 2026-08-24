"""
The model-call guard — the single enforcement point for "the LLM never runs
below KCS 0.70".

WHY THIS MODULE EXISTS
----------------------
The pre-launch program requires this claim be verified via model-call
INSTRUMENTATION, not by observing that output is merely hidden from the user:
a model could be invoked (incurring cost, latency and hallucination risk) and
its output discarded, and a UI-level test could not tell the difference.

So generation does not simply "check" the gate — it is structurally impossible
to reach the model without a passing Phase 1 result. `invoke_model()` is the
only sanctioned path, it demands a `Phase1Result`, and it raises before the
callable is touched if that result did not pass.

Every attempt is counted, so a test can assert `calls_made == 0` after driving
a sub-threshold request. That assertion is the actual P0 evidence.
"""
from __future__ import annotations

import logging
import threading
from dataclasses import dataclass, field
from typing import Any, Callable, Optional

from .gates import Phase1Result
from .ikp import IKPEnvelope, IKPReason

logger = logging.getLogger("maa.skb.guard")


class UngovernedGenerationError(RuntimeError):
    """Raised when something tries to reach the model without a passing
    Phase 1 gate. This is a programming error, not a user error — it means a
    caller bypassed the SKB, which is the exact failure the architecture
    forbids ('never design a silent fallback to raw LLM generation')."""


@dataclass
class _Counters:
    attempts: int = 0          # times invoke_model() was entered
    calls_made: int = 0        # times the model callable was actually executed
    blocked: int = 0           # times the guard refused
    break_glass: int = 0       # expert overrides used
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)

    def reset(self) -> None:
        with self._lock:
            self.attempts = self.calls_made = self.blocked = self.break_glass = 0


COUNTERS = _Counters()


def invoke_model(
    phase1: Phase1Result,
    model_callable: Callable[..., Any],
    *args: Any,
    break_glass_key: Optional[str] = None,
    expected_break_glass_key: Optional[str] = None,
    **kwargs: Any,
) -> Any:
    """The ONLY sanctioned way to reach a generative model.

    Raises UngovernedGenerationError if Phase 1 did not pass, WITHOUT touching
    `model_callable`. The counters make that observable to a test.

    Break Glass (spec §9.4): an internal expert may force generation for an
    experimental pilot. It requires a key that matches a server-side secret,
    is counted separately, and the caller is responsible for watermarking the
    result 'UNVALIDATED BY MARKETING SCIENCE'. It is never available to a
    self-serve client and never triggered automatically.
    """
    with COUNTERS._lock:
        COUNTERS.attempts += 1

    if not phase1.passed:
        override = bool(
            break_glass_key
            and expected_break_glass_key
            and break_glass_key == expected_break_glass_key
        )
        if not override:
            with COUNTERS._lock:
                COUNTERS.blocked += 1
            logger.warning(
                "[SKB] generation BLOCKED before model call — %s",
                phase1.blocking_reason,
            )
            raise UngovernedGenerationError(
                f"Phase 1 did not pass ({phase1.blocking_reason}). "
                "The model was not invoked. Route this request to the IKP."
            )
        with COUNTERS._lock:
            COUNTERS.break_glass += 1
        logger.warning(
            "[SKB] BREAK GLASS used — generating without scientific validation. "
            "Output MUST be watermarked 'UNVALIDATED BY MARKETING SCIENCE'."
        )

    with COUNTERS._lock:
        COUNTERS.calls_made += 1
    return model_callable(*args, **kwargs)


async def invoke_model_async(
    phase1: Phase1Result,
    model_coroutine: Callable[..., Any],
    *args: Any,
    break_glass_key: Optional[str] = None,
    expected_break_glass_key: Optional[str] = None,
    **kwargs: Any,
) -> Any:
    """Async twin of invoke_model(). Same guarantee: the coroutine is never
    awaited — never even created — when Phase 1 failed."""
    with COUNTERS._lock:
        COUNTERS.attempts += 1

    if not phase1.passed:
        override = bool(
            break_glass_key
            and expected_break_glass_key
            and break_glass_key == expected_break_glass_key
        )
        if not override:
            with COUNTERS._lock:
                COUNTERS.blocked += 1
            logger.warning(
                "[SKB] async generation BLOCKED before model call — %s",
                phase1.blocking_reason,
            )
            raise UngovernedGenerationError(
                f"Phase 1 did not pass ({phase1.blocking_reason}). "
                "The model was not invoked. Route this request to the IKP."
            )
        with COUNTERS._lock:
            COUNTERS.break_glass += 1

    with COUNTERS._lock:
        COUNTERS.calls_made += 1
    return await model_coroutine(*args, **kwargs)


def ikp_from_phase1(phase1: Phase1Result) -> IKPEnvelope:
    """Build the Graceful Intercept envelope for a failed Phase 1."""
    reason = (
        IKPReason.INSUFFICIENT_SCIENTIFIC_COVERAGE
        if phase1.coverage.is_null_result
        else IKPReason.UNRESOLVED_AUTHORITY_CONFLICT
    )
    return IKPEnvelope(
        reason=reason,
        llm_invoked=False,
        kcs=phase1.coverage.score,
        missing_coverage=list(phase1.coverage.missing),
        failed_gates=[g.name for g in phase1.gates if not g.passed],
    )
