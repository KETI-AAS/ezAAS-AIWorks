# 목록 · 상세 읽기 길의 날 값(db_catalog) → 화면이 받는 모양. 순수 함수 — DB · 네트워크를 모른다.
# 표에 없는 칸은 None · 빈 목록으로 둔다(지어내지 않는다). △ = 표의 다른 칸에서 유추한 것.
import math
import re
from typing import Any

from .aas_values import contact_of, input_notes, rows_of, specific_type, text_of
from .base_model import _transfer_blocks, base_model_of, named, said_none
from .model_card import VISIBILITIES
from .register import environment_fields
from .training_dataset import target_of

_COUNT_METRICS = {"rows", "failures", "true_positives", "predicted_failures", "trainrows", "holdoutrows"}  # 줄 수 · 건수는 성능이 아니다


def _iso(value: Any) -> str | None:
    return value.isoformat() if value is not None else None


def _num(value: Any) -> float | None:
    """숫자 또는 숫자 글자만. 참거짓 · NaN · 무한은 버린다."""
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value) if math.isfinite(value) else None
    if isinstance(value, str):
        try:
            x = float(value.strip())
        except ValueError:
            return None
        return x if math.isfinite(x) else None
    return None


def _int(value: Any) -> int | None:
    x = _num(value)
    return int(x) if x is not None and x >= 0 else None


def _title(value: Any) -> str | None:
    """데이터셋 제목(0296): 글이고 trim 뒤 비지 않으면 trim 한 글, 아니면 None."""
    return (value.strip() or None) if isinstance(value, str) else None


def _dict(value: Any) -> dict:
    return value if isinstance(value, dict) else {}


def _texts(values: Any) -> list[str]:
    return [v for v in values if isinstance(v, str) and v] if isinstance(values, list) else []


_TEST_METRIC = re.compile(r"([A-Za-z_][\w]*)=(\S+?)(?:,|$)")


def _test_metrics_of(text: Any) -> dict[str, float]:
    """엔진이 학습 결과로 쓰는 한 줄 글 「test: accuracy=0.975, f1=0.9; valid: …; verdict: passed」 에서 test 쪽 값만."""
    if not isinstance(text, str):
        return {}
    out: dict[str, float] = {}
    for part in text.split(";"):
        head, _, body = part.strip().partition(":")
        if head.strip().lower() != "test":
            continue
        for key, raw in _TEST_METRIC.findall(body.strip()):
            x = _num(raw)
            if x is not None and key.lower() not in _COUNT_METRICS:
                out.setdefault(key, x)
    return out


# 명판 TrainingResults/RegressionMetrics 의 칸 이름(대소문자 · 기호 무시) → 응답 이름
_NAMEPLATE_REGRESSION = {"rmse": "rmse", "mae": "mae", "mape": "mape", "r2": "r2", "r2score": "r2", "rsquared": "r2"}


def _measured_metrics(training_results: Any) -> dict[str, float]:
    """숫자 칸(판 만들 때 학습이 쓴 것)과 HoldoutMetrics(글자 숫자)에서 건수를 뺀 것, 그리고 엔진의 TrainingResult 한 줄 글의 test 값."""
    tr = _dict(training_results)
    out: dict[str, float] = {}
    for src in (tr, _dict(tr.get("HoldoutMetrics")), _test_metrics_of(tr.get("TrainingResult"))):
        for key, raw in src.items():
            x = _num(raw)
            if x is not None and key.lower() not in _COUNT_METRICS:
                out.setdefault(key, x)
    return out


def _nameplate_metrics(training_results: Any) -> dict[str, float]:
    """명판이 적은 회귀 지표(우리가 잰 값이 아니다). 숫자 아닌 값은 버린다. mape 는 「1.25%」 처럼 % 로 적힌 것만 받는다(단위를 짐작하지 않는다 · 값은 % 단위)."""
    out: dict[str, float] = {}
    for key, raw in _dict(_dict(training_results).get("RegressionMetrics")).items():
        name = _NAMEPLATE_REGRESSION.get(re.sub(r"[^a-z0-9]", "", str(key).lower()))
        if name == "mape":
            text = raw.strip() if isinstance(raw, str) else ""
            x = _num(text[:-1]) if text.endswith("%") else None
        else:
            x = _num(raw) if name else None
        if x is not None:
            out.setdefault(name, x)
    return out


def metrics_of(training_results: Any) -> dict[str, float]:
    """판의 성능 값. 잰 값(학습이 남긴 것)이 있으면 그것만, 하나도 없으면 명판의 RegressionMetrics(둘을 섞지 않는다). 없으면 빈 칸."""
    return _measured_metrics(training_results) or _nameplate_metrics(training_results)


def metrics_source(training_results: Any) -> str | None:
    """metrics_of 의 값이 명판에서 온 것이면 "aas"(화면이 출처 줄을 붙인다). 아니면 None."""
    return "aas" if not _measured_metrics(training_results) and _nameplate_metrics(training_results) else None


def _library_name(kind_of_learning: dict) -> str | None:
    lib = kind_of_learning.get("Library")
    return re.split(r"\s+\d", lib, maxsplit=1)[0] if isinstance(lib, str) and lib else None  # 「catboost 1.2.10」→ catboost


def feature_names(inputs: Any) -> list[str]:
    """입력 열 이름. FeatureNames 「a; b」 글자 또는 columns 목록."""
    inp = _dict(inputs)
    names = inp.get("FeatureNames")
    if isinstance(names, str):
        return [n.strip() for n in names.split(";") if n.strip()]
    return _texts(inp.get("columns"))


def output_notes(outputs: Any) -> list[str]:
    """출력 설명 글(Dimension* 의 Result 한글 먼저 · 없으면 영어)."""
    out: list[str] = []
    for key, dim in sorted(_dict(outputs).items()):
        res = _dict(_dict(dim).get("Result"))
        text = res.get("ko") or res.get("en")
        if isinstance(text, str) and text:
            out.append(text)
    return out


# 등록은 명판 이름(AIFramework)으로 넣고 ERD 주석은 밑줄 이름(ai_framework)이다. 엔진 prep/nameplate.py 의 _norm_key 처럼 대소문자 · 밑줄을 지우고 맞댄다.
# 낱말도 엔진의 앞 순위 목록과 같다. 다른 점: 칸의 맨 위에서만, 빈 글이 아닌 글자 값만 본다(엔진은 안쪽과 언어 사전도 읽는다)
_DETAIL_KEYS = {
    "framework": {"aiframework"},
    "file_extension": {"fileextension", "modelfileextension"},
    "program_language": {"programlanguage", "programminglanguage"},
}


def _detail(details: dict, field: str) -> str | None:
    return _first_str(*(v for k, v in details.items() if re.sub(r"[^a-z0-9]", "", str(k).lower()) in _DETAIL_KEYS[field]))


def _file_brief(row: dict, prefix: str, *extra: str) -> dict[str, Any] | None:
    """판 줄의 <prefix>_file_* 칸 → {name, size_bytes, sha256(, format)}. 파일이 없으면(칸이 비면) None. format 은 object_type, 없으면 other."""
    name = row.get(f"{prefix}_file_name")
    if name is None:
        return None
    out: dict[str, Any] = {"name": name, "size_bytes": _int(row.get(f"{prefix}_file_size")), "sha256": row.get(f"{prefix}_file_sha256")}
    if "format" in extra:
        out["format"] = row.get(f"{prefix}_file_format") or "other"
    return out


def _version_brief(row: dict) -> dict[str, Any]:
    details = _dict(row.get("details"))
    kol = _dict(row.get("kind_of_learning"))
    return {
        "files": {"model": _file_brief(row, "model"), "dataset": _file_brief(row, "dataset", "format")},
        "ai_model_version_id": row["ai_model_version_id"], "version": row["version"], "created_at": _iso(row["created_at"]),
        "metrics": metrics_of(row.get("training_results")),
        "framework": _detail(details, "framework") or _library_name(kol),
        "algorithm": _first_str(kol.get("Algorithm"), specific_type(row.get("ai_type"))),
    }


def _first_str(*values: Any) -> str | None:
    return next((v for v in values if isinstance(v, str) and v), None)


def _norm(key: Any) -> str:
    return re.sub(r"[^a-z0-9]", "", str(key).lower())


def _find(raw: Any, names: set[str]) -> Any:
    """묶음 안 어느 깊이든 이름(대소문자 · 기호 무시)이 names 에 드는 첫 칸의 값. 없으면 None."""
    if not isinstance(raw, dict):
        return None
    for key, child in raw.items():
        if _norm(key) in names:
            return child
    for child in raw.values():
        found = _find(child, names)
        if found is not None:
            return found
    return None


def _framework_fields(r: dict, details: dict, kol: dict, first_details: dict, first_kol: dict) -> dict[str, Any]:
    """도구 칸 여섯(0284). 보이는 값(framework)과 그 출처(framework_source)는 파일 > 옛 고침 > 학습이 적은 값 > AAS 순이다.
    · 파일: 엔진이 마지막 판의 모델 파일에서 읽은 도구(model_file_spec.framework_detected · 엔진 낱말 · 엔진 prep/match.py 와 같은 앞세움).
      엔진은 확장자로만 알아 피클 등은 NULL 이고, 준비 전 · 실패 · 확인 필요면 줄이 없다(framework_file_checked False). 앞 판 값은 빌리지 않는다.
    · 옛 고침(0152 · overrides.ai_framework): 마지막 판의 도구가 비었거나 아직 그 AAS 값 그대로일 때만(0270).
    · 학습이 적은 값: 마지막 판이 학습으로 생긴 판(train_result)이면 그 판의 도구 칸 · KindOfLearning.Library.
    · AAS: 학습 판이면 처음 등록한 판의 명판 글, 아니면 마지막 판 · 첫 판 순.
    맞대는 값(framework_declared · _source)은 옛 고침이 있으면 그것, 아니면 AAS 글이다(학습이 적은 값과는 맞대지 않는다).
    같다 · 다르다는 화면이 명판 글을 한 이름으로 만든 뒤 맞댄다(lib/registry/framework-source.ts)."""
    trained = bool(r.get("latest_trained"))
    own = _first_str(_detail(details, "framework"), _library_name(kol))
    first_aas = _first_str(_detail(first_details, "framework"), _library_name(first_kol))
    train = own if trained else None
    aas = first_aas if trained else _first_str(own, first_aas)
    fix = _dict(registry_overrides(first_details).get("ai_framework"))
    value, aas_value = fix.get("value"), fix.get("aas_value")
    if isinstance(value, str) and value.strip() and (own is None or own == aas_value):
        declared, declared_source = value.strip(), "override"
        shown, shown_source = declared, "override"
    else:
        declared, declared_source = aas, ("aas" if aas is not None else None)
        shown, shown_source = (train, "train") if train is not None else (declared, declared_source)
    detected = r.get("file_framework")
    detected = detected if isinstance(detected, str) and detected else None
    if detected is not None:
        shown, shown_source = detected, "file"
    return {
        "framework": shown,
        "framework_source": shown_source,
        "framework_file": detected,
        "framework_file_checked": bool(r.get("file_checked")),
        "framework_declared": declared,
        "framework_declared_source": declared_source,
    }


def learning_kind_of(kol: Any) -> str | None:
    """명판 KindOfLearning — 여러 말 값이면 그 글, 묶음이면 그 안의 Type 글. 빈 값은 None."""
    return text_of(kol) or text_of(_dict(kol).get("Type"))


def io_fields(raw: Any, text_key: str) -> list[dict[str, Any]]:
    """Inputs · Outputs 의 Dimension<번호> → [{name, description, size}] 번호 순. 글이 「이름: 설명」 꼴이면 갈라 쓰고, 아니면 글 전체가 이름.
    글이 없는 Dimension 은 뺀다(이름 없는 줄을 만들지 않는다)."""
    found: list[tuple[int, dict[str, Any]]] = []
    for key, dim in raw.items() if isinstance(raw, dict) else ():
        number = re.fullmatch(r"Dimension(\d+)", str(key))
        text = text_of(_dict(dim).get(text_key)) if number else None
        if not text:
            continue
        name, sep, rest = text.partition(":")
        name, desc = (name.strip(), rest.strip() or None) if sep and name.strip() else (text.strip(), None)
        found.append((int(number[1]), {"name": name, "description": desc, "size": text_of(_dict(dim).get("Size"))}))
    return [f for _, f in sorted(found, key=lambda x: x[0])]


def _pairs_text(text: str) -> list[tuple[str, str]]:
    """「a=1, b=2」 글 → [(a, 1), (b, 2)]. = 가 없는 조각은 버린다."""
    out = []
    for part in re.split(r"[,;]", text):
        name, sep, value = part.partition("=")
        if sep and name.strip() and value.strip():
            out.append((name.strip(), value.strip()))
    return out


def hyperparameters_of(ai_type: Any) -> list[dict[str, str]]:
    """AITypeSpecificInformation 의 Hyperparameter 묶음 → [{name, value}]. 도구별 묶음(…SpecificInformation 안)의 칸을 먼저 쓰고,
    그것이 없을 때만 맨 위 Hyperparameter 의 「a=1, b=2」 글을 가른다(같은 값을 두 이름으로 두 번 싣지 않게). 빈 값은 뺀다."""
    specific: list[tuple[str, str]] = []
    general: list[tuple[str, str]] = []

    def leaves(block: dict, into: list) -> None:
        for key, value in block.items():
            text = text_of(value)
            if text is None:
                continue
            into.extend(_pairs_text(text) if _norm(key) == "hyperparameter" else [(str(key), text.strip())])

    def walk(value: Any, inside_specific: bool) -> None:
        for key, child in value.items() if isinstance(value, dict) else ():
            if not isinstance(child, dict):
                continue
            if _norm(key) == "hyperparameter":
                leaves(child, specific if inside_specific else general)
            else:
                walk(child, inside_specific or str(key).endswith("SpecificInformation"))

    walk(ai_type, False)
    seen: set[str] = set()
    out = []
    for name, value in specific or general:
        if name not in seen:
            seen.add(name)
            out.append({"name": name, "value": value})
    return out


def model_file_of(r: dict) -> dict[str, Any] | None:
    """마지막 판의 모델 묶음 객체 자리(버킷 · 열쇠 · 이름 · 크기). 객체가 없거나 비워졌으면 None."""
    bucket, key = r.get("model_bucket"), r.get("model_key")
    if not isinstance(bucket, str) or not isinstance(key, str):
        return None
    return {"bucket": bucket, "key": key, "file_name": r.get("model_file_name"), "size_bytes": _int(r.get("model_file_size"))}


def model_item(r: dict) -> dict[str, Any]:
    # 명판 칸은 마지막 판에 있으면 그것, 없으면 처음 등록한 판의 것(학습으로 늘어난 판에는 명판 칸이 없다)
    details, kol = _dict(r["details"]), _dict(r["kind_of_learning"])
    first_details, first_kol = _dict(r.get("first_details")), _dict(r.get("first_kol"))
    latest = None
    if r["latest_version_id"] is not None:
        latest = {"ai_model_version_id": r["latest_version_id"], "version": r["version"], "created_at": _iso(r["version_created_at"])}
    return {
        "ai_model_id": r["ai_model_id"], "first_version_id": r["first_version_id"], "name": r["name"], "task_type": r["task_type"],
        "license": r["license"], "description": r["description"], "tags": list(r["tags"] or []), "created_at": _iso(r["created_at"]),
        "version_count": r["version_count"], "latest_version": latest,
        **_framework_fields(r, details, kol, first_details, first_kol),
        # 명판 KindOfLearning 에 없으면 도구별 정보 묶음의 Type(0251)
        "algorithm": _first_str(kol.get("Algorithm"), first_kol.get("Algorithm"), specific_type(r.get("ai_type")), specific_type(r.get("first_ai_type"))),
        "file_extension": _first_str(_detail(details, "file_extension"), _detail(first_details, "file_extension")),
        "program_language": _first_str(_detail(details, "program_language"), _detail(first_details, "program_language")),
        "metrics": metrics_of(r["training_results"]), "metrics_source": metrics_source(r["training_results"]), "input_features": feature_names(r["inputs"]),
        "output_notes": output_notes(r["outputs"]) or output_notes(r.get("first_outputs")),
        "input_notes": input_notes(r["inputs"]) or input_notes(r.get("first_inputs")),
        # v1 상세가 읽는 명판 칸(0270) — 마지막 판에 없으면 첫 판의 것. AAS 에 없으면 None · 빈 목록(지어내지 않는다)
        "learning_kind": learning_kind_of(kol) or learning_kind_of(first_kol),
        "input_kind": text_of(_dict(r["inputs"]).get("KindOfInput")) or text_of(_dict(r.get("first_inputs")).get("KindOfInput")),
        "input_fields": io_fields(r["inputs"], "Information") or io_fields(r.get("first_inputs"), "Information"),
        "output_fields": io_fields(r["outputs"], "Result") or io_fields(r.get("first_outputs"), "Result"),
        "hyperparameters": hyperparameters_of(r.get("ai_type")) or hyperparameters_of(r.get("first_ai_type")),
        "model_file": model_file_of(r),
        # 사람이 고친 칸(0152) — 목록 카드도 상세와 같은 값을 보여야 해서 목록 줄에 싣는다(0233)
        "overrides": registry_overrides(r.get("first_details")),
        # 공개 범위(0302 · 0304) — 받기가 막는 값과 같은 규칙. 목록 · 필터 · 짝 카드가 상세와 같은 값을 쓴다. 기록이 없으면 None
        "visibility": effective_visibility(r.get("first_details"), dataset=False),
        # 판마다 바탕 모델 계보(0259) — 목록 카드 · 상세 · 학습 화면이 같은 줄을 쓴다
        "ancestry": [ancestry_item(a) for a in r.get("ancestry") or []],
        # title(0296): 등록 2단계 제목(없으면 None) — name(저장된 이름 · urn 일 수 있음)은 그대로, 화면이 제목을 앞세우고 이름을 작게 곁에 둔다
        "dataset": {"ai_dataset_id": r["ai_dataset_id"], "name": r["dataset_name"], "title": _title(r.get("dataset_title"))}
        if r["ai_dataset_id"] is not None else None,
        "pair": ({"aas_composition_id": r["aas_composition_id"], "aas_identifier": r["aas_identifier"],
                  "aas_version_label": r["aas_version_label"]} if r["aas_composition_id"] is not None else None),
        "serving": ({"readiness_state": r["readiness_state"], "modality": r["modality"], "problem_type": r["problem_type"],
                     # 기준 답 없이 올려 답은 맞대지 않은 판만 싣는다(화면은 「확인됨」 이라 말하지 않는다 · 0237)
                     **({"answer_check": r["answer_check"]} if r.get("answer_check") else {})}
                    if r["readiness_state"] is not None else None),
    }


def pair_item(p: dict) -> dict[str, Any]:
    return {
        "aas_composition_id": p["aas_composition_id"], "ai_model_id": p["ai_model_id"], "model_name": p["model_name"],
        "ai_dataset_id": p["ai_dataset_id"], "dataset_name": p["dataset_name"], "dataset_title": _title(p.get("dataset_title")), "aas_identifier": p["aas_identifier"],
        "aas_version_label": p["aas_version_label"], "created_at": _iso(p["created_at"]),
        # 모델의 마지막 남은 버전 — 관리 화면의 삭제가 이 번호를 부른다(0254)
        "ai_model_version_id": p.get("ai_model_version_id"),
    }


def aas_fields(aas_json: Any, limit: int) -> dict[str, Any]:
    """저장된 AAS json 을 environment 로. 꼴이 객체가 아니면 없음. 크기가 limit 을 넘으면 싣지 않고 까닭을 준다."""
    if not isinstance(aas_json, dict):
        return {"environment": None, "environment_omitted": "missing" if aas_json is None else "bad_shape"}
    env = {k: aas_json.get(k) if isinstance(aas_json.get(k), list) else []
           for k in ("assetAdministrationShells", "submodels", "conceptDescriptions")}
    return environment_fields(env, limit)


def registry_overrides(details: Any) -> dict[str, dict]:
    """처음 등록한 판의 details._registry.overrides(사람이 고친 칸 · 0152). 사전의 사전만 — 다른 꼴은 없는 것으로 본다."""
    found = _dict(_dict(details).get("_registry")).get("overrides")
    return {k: v for k, v in found.items() if isinstance(v, dict)} if isinstance(found, dict) else {}


def registry_visibility(details: Any) -> str | None:
    """모델 첫 판의 details._registry.visibility.value(등록 때 사람이 고른 공개 범위). public · private 밖의 꼴은 없음.
    값은 등록(register.with_visibility)만 적고 등록은 늘 새 모델을 만든다 — 첫 판이 값을 가진 유일한 판이다(학습으로 생긴 뒤 판에는 없다)."""
    found = _dict(_dict(_dict(details).get("_registry")).get("visibility")).get("value")
    return found if found in VISIBILITIES else None


def effective_visibility(first_details: Any, *, dataset: bool) -> str | None:
    """받기가 따르는 공개 범위 — 규칙은 이 함수 한 곳(download.check_visibility 와 목록 · 상세 표시가 함께 쓴다).
    모델 파일은 그 모델 첫 판의 값, 데이터셋 · 주석 파일은 첫 판의 dataset_card 값이고 없으면 모델 값. 둘 다 없으면 None(기록 없음)."""
    value = registry_visibility(first_details)
    if dataset:
        value = dataset_card_visibility(_dict(_dict(first_details).get("_registry")).get("dataset_card")) or value
    return value


def registry_training_dataset(details: Any) -> dict[str, str] | None:
    """처음 등록한 판의 학습 데이터셋이 이어지지 않은 까닭(0247) — 상태 낱말(not_linked 는 까닭 낱말까지)만. 열 이름 · 번호는 싣지 않는다.
    이어졌거나(linked) 기록이 없거나 모르는 꼴이면 None."""
    entry = _dict(_dict(_dict(details).get("_registry")).get("training_dataset"))
    state = entry.get("state")
    if state in ("link_failed", "column_mismatch"):
        return {"state": state}
    if state == "not_linked" and isinstance(entry.get("reason"), str):
        return {"state": state, "reason": entry["reason"]}
    return None


def dataset_card_visibility(card: Any) -> str | None:
    """등록 하나의 dataset_card 공개 범위(등록 때 사람이 고른 값). public · private 밖의 꼴은 없음."""
    found = _dict(card).get("visibility")
    return found if found in VISIBILITIES else None


def lineage_item(r: dict) -> dict[str, Any]:
    """학습이 만든 판 하나의 계보. 원래 모델이 없는 학습이면 base 가 None."""
    base = r["base_ai_model_version_id"]
    return {
        "ai_model_version_id": r["ai_model_version_id"], "train_run_id": r["train_run_id"],
        "base": None if base is None else {"ai_model_version_id": base, "model_name": r["base_model_name"]},
        "ai_ready_dataset_id": r["ai_ready_dataset_id"], "dataset_name": r["dataset_name"],
        "trained_by": r["trained_by"],  # 학습 기록 화면은 넣은 사람만 연다(AI 엔진 규칙) — 화면이 링크를 낼지 가른다
    }


# 학습이 만든 판의 명판은 TransferLearning 에 바로 위 판을 이 머리의 URN 글로 적는다(엔진 training/artifact/nameplate.py)
_TRAINED_URN = "urn:aiworks:model-version:"


def _claims_parent(ai_type: Any) -> bool:
    """명판이 바로 위 판 URN 을 적었는가 — 학습 결과로 만든 판이라는 표시."""
    return any(isinstance(v, str) and v.startswith(_TRAINED_URN) for b in _transfer_blocks(ai_type) for v in b.values())


def ancestry_item(r: dict) -> dict[str, Any]:
    """판 하나의 계보 한 줄(0259): 세대 · 바로 위 · 맨 처음 · 바탕 모델 · 처음부터 학습 · 끊김.
    바탕 모델 이름은 사람이 답한 것 먼저, 없으면 AAS 명판 — 판 자신 다음 맨 처음 판.
    root_from_scratch(있을 때만): 맨 처음 판이 「없음」 이라 답했거나 위 판 없이 학습한 판이고 이름이 없으면, 자손의 바탕은 그 뿌리 모델이다.
    끊김: 맨 위 판이 학습 결과인데 위로 못 갔다(고리 · 50 단) · 맨 위 판 행이 없다 · 학습 기록이 없는데 명판은 바로 위 판을 적었다(학습 표가 지워짐)."""
    generation = r["generation"]
    cut = bool(r["root_trained"]) and r["root_base_id"] is not None
    unlinked = not r["root_trained"] and _claims_parent(r["root_ai_type"])
    root_name_given = named(r.get("root_answer"), r["root_ai_type"])
    scratch_run = bool(r["root_trained"]) and r["root_base_id"] is None
    root_scratch = scratch_run or (said_none(r.get("root_answer")) and root_name_given is None)
    from_scratch = generation == 1 and root_scratch
    root_is_base = generation > 1 and root_scratch and root_name_given is None and bool(r["root_found"])
    return {
        "ai_model_version_id": r["ai_model_version_id"], "generation": generation,
        "parent": {"ai_model_version_id": r["parent_id"], "model_name": r["parent_name"]} if generation > 1 else None,
        "root": {"ai_model_version_id": r["root_id"], "model_name": r["root_name"]},
        # 뿌리가 바탕이면 이름 칸은 비운다(자손 명판에 적힌 뿌리 이름 대신 뿌리 모델을 보인다)
        "base_model": None if root_is_base else named(r.get("own_answer"), r["own_ai_type"]) or (root_name_given if generation > 1 else None),
        "from_scratch": from_scratch,
        "broken": cut or not r["root_found"] or unlinked,
        **({"root_from_scratch": True} if root_is_base else {}),
    }


def _file_ranges(details: Any) -> dict[str, Any]:
    """등록 때 올린 데이터셋 파일의 열별 [최소, 최대]. 있을 때만 칸을 만든다(0251)."""
    ranges = _dict(_dict(_dict(_dict(details).get("_registry")).get("dataset_file")).get("column_ranges"))
    return {"input_ranges": ranges} if ranges else {}


def model_body(raw: dict, limit: int) -> dict[str, Any]:
    return {**_file_ranges(raw["model"].get("first_details")), **model_item(raw["model"]),
            "training_dataset": registry_training_dataset(raw["model"].get("first_details")),
            "versions": [_version_brief(v) for v in raw["versions"]],
            "pairs": [pair_item(p) for p in raw["pairs"]], "lineage": [lineage_item(r) for r in raw.get("lineage") or []],
            **aas_fields(raw["aas_json"], limit)}


def models_body(rows: list[dict]) -> dict[str, Any]:
    return {"items": [model_item(r) for r in rows]}


def _label_classes(labeled: Any) -> list[str]:
    labels = _dict(_dict(_dict(labeled).get("Classification")).get("Labels"))
    return [n for n in (_dict(v).get("ClassName") for _, v in sorted(labels.items())) if isinstance(n, str)]


def dataset_origin(r: dict) -> dict[str, Any]:
    """데이터셋 줄의 출처(0297): 학습 결과 판에 묶인 판이 하나라도 있으면 trained(학습 번호 오름차순 · 원본 데이터셋), 아니면 uploaded.
    지운 모델의 학습은 남기고 이름만 None. 원본이 자기 자신이거나 못 찾으면 source_dataset_id None. kind 낱말은 화면이 낱말 표로 바꾼다."""
    runs = [x for x in (r.get("origin_runs") or []) if isinstance(x, dict) and _int(x.get("train_run_id")) is not None]
    if not runs:
        return {"kind": "uploaded"}
    items = [{"train_run_id": _int(x.get("train_run_id")), "ai_model_id": _int(x.get("ai_model_id")),
              "model_name": x["model_name"] if isinstance(x.get("model_name"), str) and x["model_name"].strip() else None,
              "ai_model_version_id": _int(x.get("ai_model_version_id"))} for x in runs]
    items.sort(key=lambda x: (x["train_run_id"], x["ai_model_version_id"] or 0))
    source = _int(r.get("origin_source_id"))
    return {"kind": "trained", "runs": items,
            "source_dataset_id": source if source is not None and source != r.get("ai_dataset_id") else None}


def dataset_item(r: dict) -> dict[str, Any]:
    size, meta, labeled = _dict(r["size_information"]), _dict(r["metadata"]), _dict(r["labeled"])
    storage = _dict(_dict(meta.get("_registry")).get("aas_storage"))
    return {
        "ai_dataset_id": r["ai_dataset_id"], "name": r["name"], "title": _title(r.get("title")), "task_type": r["task_type"], "license": r["license"],
        "description": r["description"], "tags": list(r["tags"] or []), "created_at": _iso(r["created_at"]),
        "product_aas_identifier": r["product_aas_identifier"], "version_count": r["version_count"], "pair_count": r["pair_count"],
        "version": ({"aid_version_id": r["aid_version_id"], "version": r["version"], "created_at": _iso(r["version_created_at"])}
                    if r["aid_version_id"] is not None else None),
        "records": _records(size), "columns": _int(size.get("NumberOfColumns")),
        "file_size_bytes": _int(size.get("FileSizeBytes")), "file_format": storage.get("Format") if isinstance(storage.get("Format"), str) else None,
        "labeled": bool(labeled) if r["labeled"] is not None else None, "label_classes": _label_classes(r["labeled"]),
        "split_ratio": text_of(size.get("SplitRatio")),  # AAS 글 그대로(「70:20:10」)
        "target": target_of(r["labeled"], meta),  # 학습이 쓰는 정답 열과 같은 찾기(화면 · 첨부가 정한 열 → MetaData 안 어느 깊이든 TargetVariable)
        "source": meta.get("Source") if isinstance(meta.get("Source"), str) else None,
        "source_license": meta.get("License") if isinstance(meta.get("License"), str) else None,
        "source_version": meta.get("Version") if isinstance(meta.get("Version"), str) else None,
        "attribution": meta.get("Attribution") if isinstance(meta.get("Attribution"), str) else None,
        "contact": contact_of(r["contact_information"]),
        **_file_counts(r.get("file_summary")),
        **dataset_aas_fields(r),
        # 줄의 출처(0297) — 같은 이름의 올린 데이터 · 학습 데이터를 화면이 가른다. name · title 은 그대로
        "origin": dataset_origin(r),
        # 공개 범위(0304): 데이터셋 상세의 받기 등록(db_catalog _BOUND_VERSION 과 같은 고르기 — 대표 판에 묶인, 지우지 않은 모델의
        # 가장 이른 등록)이 막는 값. 화면 값 = 받기가 막는 값. 묶인 등록이 없거나 기록이 없으면 None
        "visibility": effective_visibility(r.get("bound_first_details"), dataset=True),
    }


def _records(size: dict) -> int | None:
    """건수: NumberOfRecords(옛 rows), 없으면 SizeInformation/CompleteSize(0270)."""
    for key in ("NumberOfRecords", "rows", "CompleteSize"):
        if key in size:
            return _int(size.get(key))
    return None


def split_of(size: Any) -> dict[str, Any] | None:
    """SizeInformation 의 SplitRatio 「70:20:10」 와 TrainSize · ValSize · TestSize → {ratio, train, val, test}. 하나도 없으면 None.
    비율은 숫자 셋일 때만(아니면 None) — 적힌 수를 그대로 둔다(합을 100 으로 고치지 않는다)."""
    size = _dict(size)
    nums = [_num(x) for x in re.split(r"[:/]", text_of(size.get("SplitRatio")) or "")]
    ratio = nums if len(nums) == 3 and all(x is not None for x in nums) else None
    counts = {k: _int(size.get(f)) for k, f in (("train", "TrainSize"), ("val", "ValSize"), ("test", "TestSize"))}
    if ratio is None and all(v is None for v in counts.values()):
        return None
    return {"ratio": ratio, **counts}


def _flat_texts(raw: Any) -> dict[str, str]:
    """묶음 바로 아래 글 칸만 {이름: 글}. 묶음 · 빈 값은 뺀다."""
    return {str(k): t for k, v in _dict(raw).items() if (t := text_of(v))}


def _collector(boundary: Any) -> dict[str, str]:
    """BoundaryConditions/DataCollectors 안 첫 수집기 묶음의 글 칸. DataCollectors 바로 아래가 글이면 그것."""
    collectors = _dict(_find(boundary, {"datacollectors"}))
    if (direct := _flat_texts(collectors)):
        return direct
    return next((t for v in collectors.values() if (t := _flat_texts(v))), {})


def dataset_aas_fields(r: dict) -> dict[str, Any]:
    """v1 데이터셋 상세가 읽는 AAS 칸(0270). AAS 에 없으면 None · 빈 사전 · 빈 목록 — 까닭 글을 값 칸에 넣지 않는다.
    입력 열은 AAS MetaData 의 InputFeatures 글(파일 머리가 아니다 — 파일 머리는 input_ranges · 계약 길이 보인다)."""
    size, meta, boundary = _dict(r["size_information"]), _dict(r["metadata"]), _dict(r.get("boundary_conditions"))
    storage = _dict(meta.get("_registry")).get("aas_storage")
    features = text_of(_find(meta, {"inputfeatures"}))
    return {
        "split": split_of(size),
        "feature_columns": [f.strip() for f in re.split(r"[,;]", features) if f.strip()] if features else [],
        "collection_period": text_of(_find(meta, {"collectionperiod"})),
        "storage_path": storage.strip() or None if isinstance(storage, str) else None,
        "collector": _collector(boundary),
        # AAS 낱말이 「EnviromentConditions」 로 틀리게 적힌 것도 받는다
        "environment_conditions": _flat_texts(_find(boundary, {"environmentconditions", "enviromentconditions"})),
        "synthetic": text_of(_find(boundary, {"syntheticdata"})) or text_of(_find(meta, {"syntheticdata"})),
        "label_description": text_of(_find(r.get("labeled"), {"labeledescription", "labeldescription"})),
    }


def _file_counts(summary: Any) -> dict[str, Any]:
    """올린 파일에서 읽은 건수 · 열 수 · 형식(0234). 목록도 보이게 줄에 싣는다 — 값이 있는 것만, AAS 값(records · columns)과 따로."""
    read = _dict(summary)
    fmt = read.get("format")
    found = {"file_rows": _int(read.get("rows")), "file_columns": _int(read.get("columns")),
             "file_type": fmt if isinstance(fmt, str) and fmt != "other" else None}
    return {k: v for k, v in found.items() if v is not None}


def datasets_body(rows: list[dict]) -> dict[str, Any]:
    return {"items": [dataset_item(r) for r in rows]}


def _dataset_version_brief(v: dict) -> dict[str, Any]:
    size = _dict(v["size_information"])
    # 판 메타에 파일 요약이 없으면 그 판에 묶인 모델 판의 것(db_catalog 의 file_summary)
    read = _dict(_dict(_dict(v.get("metadata")).get("_registry")).get("dataset_file")) or _dict(v.get("file_summary"))
    return {"aid_version_id": v["aid_version_id"], "version": v["version"], "created_at": _iso(v["created_at"]),
            "records": _int(size.get("NumberOfRecords", size.get("rows"))), "columns": _int(size.get("NumberOfColumns")),
            "file_name": v.get("file_name"), "file_size_bytes": _int(v.get("file_size_bytes")), "file_rows": _int(read.get("rows"))}


def _stored_file(row: dict | None) -> dict[str, Any] | None:
    if not row:
        return None
    return {"name": row["file_name"], "size_bytes": _int(row["size_bytes"]), "format": row["object_type"] or "other",
            "uri": row["uri"] or None, "uploaded_at": _iso(row["created_at"])}


_SHA256 = re.compile(r"[0-9a-f]{64}")


def annotation_file(labeled: Any, bound_version_id: Any) -> dict[str, Any] | None:
    """주석 파일 줄(0258): labeled._registry.annotation → {name, format, size_bytes, issue, download_version_id}. AAS 에 주석 파일 자리가
    없으면 None. 등록이 파일을 담았으면(sha256) name · 크기가 있고, 받기는 download_version_id 판의 files/annotation 으로 한다(담기지 않았으면 None).
    경로 글(file)과 타깃 · 입력 행은 싣지 않는다 — 입력 칸 단위 · 뜻은 엔진 계약 길로 간다."""
    note = _dict(_dict(_dict(labeled).get("_registry")).get("annotation"))
    if not note:
        return None
    stored = isinstance(note.get("sha256"), str) and bool(_SHA256.fullmatch(note["sha256"])) and isinstance(note.get("name"), str)
    issue = note.get("issue")
    fmt = note.get("format")
    return {"name": note["name"] if stored else None, "format": fmt if fmt in ("xlsx", "csv") else None,
            "size_bytes": _int(note.get("size_bytes")) if stored else None,
            "issue": issue if isinstance(issue, str) else None,
            "download_version_id": bound_version_id if stored and isinstance(bound_version_id, int) else None}


def visibility_differs(registrations: Any) -> bool:
    """이 데이터셋에 묶인 등록들(지우지 않은 모델의 첫 판 details)의 받기 값이 둘 이상인가(0304). 기록 없음(None)도 한 값으로 센다 —
    누가 받을 수 있는지가 등록마다 다르면 참. 화면은 「등록마다 공개 범위가 다릅니다」 한 줄을 보인다(어느 값이 맞는지는 정하지 않는다)."""
    return len({effective_visibility(d, dataset=True) for d in registrations or []}) > 1


def dataset_body(raw: dict, limit: int) -> dict[str, Any]:
    summary = raw.get("dataset_file")  # 올린 파일에서 읽은 값(0234). 없으면 칸 자체를 싣지 않는다. AAS 값(records · columns)은 그대로다
    meta = _dict(raw["dataset"].get("metadata"))
    aas_storage = _dict(meta.get("_registry")).get("aas_storage")
    return {**dataset_item(raw["dataset"]), "visibility_differs": visibility_differs(raw.get("registration_details")),
            "stored_file": _stored_file(raw.get("stored_file")),  # 우리 저장소에 올라온 파일(0234)
            "annotation_file": annotation_file(raw["dataset"].get("labeled"), raw.get("bound_version_id")),
            "boundary": rows_of(raw["dataset"].get("boundary_conditions")),
            "aas_storage": aas_storage.strip() or None if isinstance(aas_storage, str) else None,
            **({"dataset_file": summary} if isinstance(summary, dict) else {}),
            "versions": [_dataset_version_brief(v) for v in raw["versions"]],
            "pairs": [pair_item(p) for p in raw["pairs"]], **aas_fields(raw["aas_json"], limit)}


def pairs_body(rows: list[dict]) -> dict[str, Any]:
    return {"items": [pair_item(p) for p in rows]}


def pair_body(raw: dict, limit: int) -> dict[str, Any]:
    """짝 상세 = 짝 줄 + AAS + 짝의 모델 · 데이터셋 상세(없으면 None)."""
    nested = {k: _without_aas(build(raw[k], limit)) if raw[k] else None
              for k, build in (("model", model_body), ("dataset", dataset_body))}
    return {**pair_item(raw["pair"]), **aas_fields(raw["aas_json"], limit), **nested}


def _without_aas(body: dict) -> dict:
    """짝 상세의 AAS 는 맨 위에 한 번만 싣는다."""
    return {k: v for k, v in body.items() if k not in ("environment", "environment_omitted")}
