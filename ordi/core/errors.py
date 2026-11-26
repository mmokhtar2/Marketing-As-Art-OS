"""Errors that fail a job. Neither is retried: running the same input again gives the same answer."""


class InputError(ValueError):
    """The job's input cannot be modelled."""


class SolutionRejected(RuntimeError):
    """A solver returned something the independent constraint checker does not accept."""
