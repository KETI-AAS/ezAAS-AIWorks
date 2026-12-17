"""Generate and store missing descriptions after a registration is committed."""

import logging

import psycopg

from . import catalog_view, db_catalog
from .asset_description import AssetDescriptionError, generate_model_description, generate_pair_description
from .errors import RegistrationError


log = logging.getLogger(__name__)

_PAIR_COLUMNS = {"application_environment", "usage_purpose"}
_MODEL_COLUMNS = {"application", "main_function", "expected_effect"}


def _storage_available(db_url: str) -> bool:
    with psycopg.connect(db_url, connect_timeout=5) as conn:
        rows = conn.execute(
            """SELECT table_name, column_name
               FROM information_schema.columns
               WHERE table_schema = 'aiworks' AND table_name IN ('aas_composition', 'model_version')"""
        ).fetchall()
    columns = set(rows)
    return all(("aas_composition", column) in columns for column in _PAIR_COLUMNS) and all(
        ("model_version", column) in columns for column in _MODEL_COLUMNS
    )


def _save_model(db_url: str, version_id: int, model: dict) -> None:
    description = generate_model_description(model)
    with psycopg.connect(db_url, connect_timeout=5) as conn:
        conn.execute(
            """UPDATE aiworks.model_version
               SET application = COALESCE(application, %s),
                   main_function = COALESCE(main_function, %s),
                   expected_effect = COALESCE(expected_effect, %s),
                   details = CASE WHEN details ->> 'llm_summary' IS NULL
                                  THEN jsonb_set(details, '{llm_summary}', to_jsonb(%s::text))
                                  ELSE details END
               WHERE ai_model_version_id = %s""",
            (description["application"], description["main_function"], description["expected_effect"],
             description["summary"], version_id),
        )


def _save_pair(db_url: str, pair_id: int, model: dict, dataset: dict) -> None:
    description = generate_pair_description(model, dataset)
    with psycopg.connect(db_url, connect_timeout=5) as conn:
        conn.execute(
            """UPDATE aiworks.aas_composition
               SET application_environment = COALESCE(application_environment, %s),
                   usage_purpose = COALESCE(usage_purpose, %s)
               WHERE aas_composition_id = %s""",
            (description["environment"], description["purpose"], pair_id),
        )


def generate_missing_descriptions(db_url: str, pair_id: int | None, version_id: int, aasx_max_bytes: int) -> None:
    """등록 후 호출한다. DB 마이그레이션 전에는 건너뛰고 저장된 설명은 보존한다."""
    try:
        if not _storage_available(db_url):
            log.info("asset_description_schema_pending")
            return
        raw_model = db_catalog.get_model(db_url, version_id)
        if raw_model is None:
            return
        model = catalog_view.model_body(raw_model, aasx_max_bytes)
        if any(model[key] is None for key in (*_MODEL_COLUMNS, "generated_summary")):
            try:
                _save_model(db_url, version_id, model)
            except (AssetDescriptionError, psycopg.Error) as exc:
                log.warning("asset_model_description_failed version_id=%s error=%s", version_id, type(exc).__name__)

        if pair_id is None:
            return
        raw_pair = db_catalog.get_pair(db_url, pair_id)
        if not raw_pair or raw_pair["pair"]["ai_model_id"] != model["ai_model_id"] or not raw_pair["dataset"]:
            return
        saved = raw_pair.get("generated_description") or {}
        if any(saved.get(key) is None for key in _PAIR_COLUMNS):
            dataset = catalog_view.dataset_body(raw_pair["dataset"], aasx_max_bytes)
            _save_pair(db_url, pair_id, model, dataset)
    except (AssetDescriptionError, RegistrationError, psycopg.Error) as exc:
        log.warning("asset_description_failed pair_id=%s version_id=%s error=%s", pair_id, version_id, type(exc).__name__)
