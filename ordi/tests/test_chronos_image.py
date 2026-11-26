"""The optional worker image with Chronos-2: what it must fetch, and what it must not do. No Docker is needed."""
import re

from ordi.capabilities.forecast import chronos
from ordi.tests.conftest import REPO

WORKER = REPO / "ordi" / "worker"


def dockerfile():
    return (WORKER / "Dockerfile.chronos").read_text(encoding="utf-8")


def test_the_image_fetches_the_model_revision_the_adapter_loads():
    text = dockerfile()
    assert re.search(rf"^ARG CHRONOS_MODEL={re.escape(chronos.DEFAULT_MODEL)}$", text, re.M)
    assert re.search(rf"^ARG CHRONOS_REVISION={chronos.DEFAULT_REVISION}$", text, re.M)


def test_the_running_worker_cannot_download_and_does_not_run_as_root():
    text = dockerfile()
    assert "ORDI_CHRONOS_ALLOW_DOWNLOAD" not in text
    after_download = text.split("snapshot_download", 1)[1]
    assert "HF_HUB_OFFLINE=1" in after_download
    assert re.search(r"^USER ordi$", after_download, re.M)
    assert "ORDI_ENABLED" not in text


def test_torch_comes_from_the_cpu_only_index():
    requirements = (WORKER / "requirements-chronos.txt").read_text(encoding="utf-8")
    assert "--extra-index-url https://download.pytorch.org/whl/cpu" in requirements
    assert "requirements-chronos.txt" in dockerfile()


def test_the_default_worker_image_is_unchanged_by_this():
    assert "chronos" not in (WORKER / "Dockerfile").read_text(encoding="utf-8").lower()


def test_the_image_gets_the_same_small_build_context():
    assert ((WORKER / "Dockerfile.chronos.dockerignore").read_text(encoding="utf-8")
            == (WORKER / "Dockerfile.dockerignore").read_text(encoding="utf-8"))
