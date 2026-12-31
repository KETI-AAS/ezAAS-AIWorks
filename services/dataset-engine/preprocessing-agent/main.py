import argparse
import json
import os
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import numpy as np

from modules import aas_input_spec, common_cleaning_executor, common_data_profiler
from modules import preprocessing_codegen, preprocessing_validator


ROOT = Path(__file__).resolve().parent
CRITERIA = {"accuracy", "relevance", "completeness", "conciseness"}
QUALITY_SCHEMA = {
    "type": "object",
    "properties": {
        "flag": {"type": "boolean"},
        "criteria": {
            "type": "object",
            "properties": {criterion: {"type": "boolean"} for criterion in sorted(CRITERIA)},
            "required": sorted(CRITERIA),
            "additionalProperties": False,
        },
        "findings": {"type": "array", "items": {
            "type": "object",
            "properties": {
                "criterion": {"enum": sorted(CRITERIA)},
                "kind": {"enum": ["issue", "evidence_gap"]},
                "columns": {"type": "array", "items": {"type": "string"}},
                "evidence": {"type": "string"},
            },
            "required": ["criterion", "kind", "columns", "evidence"],
            "additionalProperties": False,
        }},
    },
    "required": ["flag", "criteria", "findings"],
    "additionalProperties": False,
}
CODE_SCHEMA = {
    "type": "object",
    "properties": {"code": {"type": "string"}, "plan": {
        "type": "array", "items": {"type": "string"}, "minItems": 1, "maxItems": 6,
    }},
    "required": ["code", "plan"], "additionalProperties": False,
}


def ask(stage, context, model):
    prompt = (ROOT / "prompts" / f"{stage}.txt").read_text(encoding="utf-8")
    request = Request(
        "http://localhost:11434/api/chat",
        data=json.dumps({
            "model": model, "stream": False,
            "format": QUALITY_SCHEMA if stage == "inspect_data_quality" else CODE_SCHEMA,
            "options": {"temperature": 0.1,
                        "num_predict": 1500 if stage == "ai_preprocessing_codegen" else 900},
            "messages": [
                {"role": "system", "content": prompt},
                {"role": "user", "content": json.dumps(context, ensure_ascii=False, allow_nan=False)},
            ],
        }).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    for attempt in range(2):
        try:
            with urlopen(request, timeout=180) as response:
                result = json.loads(json.load(response)["message"]["content"])
            if stage == "inspect_data_quality":
                check_assessment(result)
            return result
        except HTTPError as error:
            detail = error.read(2048).decode("utf-8", errors="replace")
            if error.code not in (500, 502, 503, 504) or attempt == 1:
                raise RuntimeError(f"Ollama HTTP {error.code}: {detail}") from error
        except ValueError:
            if attempt == 1 or stage != "inspect_data_quality":
                raise


def check_assessment(result):
    if not isinstance(result, dict):
        raise ValueError("Quality assessment must be an object")
    criteria, findings = result.get("criteria"), result.get("findings")
    if (not isinstance(criteria, dict) or set(criteria) != CRITERIA
            or any(type(value) is not bool for value in criteria.values())
            or result.get("flag") is not all(criteria.values())
            or not isinstance(findings, list)):
        raise ValueError("Invalid quality assessment")
    for item in findings:
        if (not isinstance(item, dict) or item.get("criterion") not in CRITERIA
                or item.get("kind") not in ("issue", "evidence_gap")
                or not isinstance(item.get("evidence"), str)
                or not item["evidence"].strip() or not isinstance(item.get("columns"), list)
                or any(not isinstance(col, str) for col in item["columns"])):
            raise ValueError("Invalid quality finding")
    if {item["criterion"] for item in findings} != {key for key, passed in criteria.items() if not passed}:
        raise ValueError("Each failed quality criterion requires a finding")


def run(args):
    aas = getattr(args, "aas", None)
    missing_policy = getattr(args, "missing_policy", None)
    if aas:
        spec, reference = aas_input_spec.extract_inputs(aas)
        if missing_policy is None:  # 지정이 없을 때만 AAS 옆 정책 파일을 읽는다 (CLI 실행)
            missing_policy = aas_input_spec.load_policy(aas, reference).get("missing_policy")
    else:
        spec = json.loads(args.spec.read_text(encoding="utf-8-sig"))
    missing_policy = missing_policy or "decide"
    preprocessing_validator.check_spec(spec)
    codegen_image = getattr(args, "codegen_image", None) or os.environ.get("AIWORKS_CODEGEN_IMAGE")
    if not codegen_image:
        raise ValueError("Set --codegen-image or AIWORKS_CODEGEN_IMAGE to a local Python Docker image")
    metadata = json.loads(args.metadata.read_text(encoding="utf-8-sig")) if args.metadata else {}
    if not isinstance(metadata, dict):
        raise ValueError("Recording metadata must be an object")
    args.output.mkdir(parents=True, exist_ok=False)

    def save(name, result):
        (args.output / f"{name}.json").write_text(
            json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8"
        )

    def profile(data):
        return common_data_profiler.profile_dataframe(data, str(args.input), policy, sample_size=5)

    save("model_input_spec", spec)
    context = {
        "data_type": args.data_type or spec.get("data_type"), "ai_task": args.task,
        "dataset_metadata": metadata, "model_input_spec": spec,
    }
    stage = "initial_profile"
    try:
        data, policy = common_data_profiler.read_data(args.input)
        initial = profile(data)
        save(stage, initial)
        stage = "quality_assessment"
        assessment = ask("inspect_data_quality", {**context, "profile": initial}, args.model)
        save(stage, assessment)
        stage = "common_cleaning_plan"
        save(stage, {"status": "planned", "issues": [], "steps": [{
            "operation": "normalize_representation",
            "parameters": {},
            "reason": "Normalize source notation while preserving rows and missing values.",
        }]})
        stage = "cleaning_log"
        cleaned, log = common_cleaning_executor.normalize_representation(data)
        save(stage, log)
        stage = "updated_profile"
        updated = profile(cleaned)
        save(stage, updated)
        stage = "execute_generated_preprocessing"
        array, report = preprocessing_codegen.generate_and_execute(
            cleaned, spec, missing_policy, updated, {**context, "quality_assessment": assessment},
            codegen_image, lambda payload: ask("ai_preprocessing_codegen", payload, args.model),
            args.output, save,
        )
        stage = "validation_report"
        np.save(args.output / "model_input.npy", array, allow_pickle=False)
        save(stage, report)
        return 0 if report["passed"] else 1
    except Exception as error:
        save("validation_report", {"passed": False, "stage": stage, "error": str(error)})
        raise


def main():
    parser = argparse.ArgumentParser(description="Profile, clean, prepare and validate one dataset")
    parser.add_argument("input", type=Path)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--spec", type=Path, help="Structured model input specification JSON")
    source.add_argument("--aas", type=Path, help="AAS JSON containing the model input specification")
    parser.add_argument("--metadata", type=Path, help="Recording-specific dataset metadata JSON")
    parser.add_argument("--task", required=True)
    parser.add_argument("--data-type", help="Input data type (defaults to the model specification)")
    parser.add_argument("--model", default="gemma3:12b", help="Local Ollama model")
    parser.add_argument("--missing-policy", choices=("decide", "error", "drop"),
                        help="Override the configured handling of missing numeric inputs")
    parser.add_argument("--codegen-image",
                        help="Local Python Docker image (or set AIWORKS_CODEGEN_IMAGE)")
    parser.add_argument("--output", required=True, type=Path, help="New directory for this run")
    args = parser.parse_args()
    try:
        raise SystemExit(run(args))
    except Exception as error:
        parser.exit(1, f"Pipeline failed: {error}\n")


if __name__ == "__main__":
    main()
