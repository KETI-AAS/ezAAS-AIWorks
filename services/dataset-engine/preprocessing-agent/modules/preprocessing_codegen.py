import ast
import json
import re
import sys
import subprocess
from uuid import uuid4

import numpy as np

from modules.preprocessing_validator import validate

RUNNER = """
import json, sys

payload = json.load(sys.stdin)
namespace = {}
exec(compile(payload["code"], "<generated>", "exec"), namespace)
result = namespace["preprocess"](payload["rows"], payload["spec"], payload["policy"])
print(json.dumps(result, allow_nan=False))
"""


def run_container(image, payload):
    name = f"aiworks-codegen-{uuid4().hex}"
    command = [
        "docker", "run", "--rm", "--name", name, "--pull", "never", "-i",
        "--network", "none", "--read-only", "--cap-drop", "ALL", "--security-opt",
        "no-new-privileges", "--user", "65534:65534", "--memory", "256m", "--cpus",
        "1", "--pids-limit", "32", "--entrypoint", "python", image, "-I", "-c", RUNNER,
    ]
    try:
        result = subprocess.run(command, input=json.dumps(payload, allow_nan=False),
                                capture_output=True, encoding="utf-8", timeout=40)
    except subprocess.TimeoutExpired:
        subprocess.run(["docker", "rm", "-f", name], capture_output=True, timeout=10)
        raise ValueError("Generated code exceeded the execution time limit") from None
    if result.returncode:
        raise ValueError(result.stderr[-2000:] or "Generated code failed in Docker")
    return json.loads(result.stdout)


def check_output(output, spec, rows, missing_policy, sampling_rate):
    if not isinstance(output, dict) or output.get("columns") != spec["columns"]:
        return None, [{"error": "Return columns in the exact model specification order."}]
    columns = spec["columns"]
    mapping = output.get("source_columns")
    if (not isinstance(mapping, dict) or set(mapping) != set(columns)
            or any(not isinstance(source, str) or source not in rows[0] for source in mapping.values())
            or len(set(mapping.values())) != len(mapping)
            or any(target in rows[0] and mapping[target] != target for target in columns)):
        return None, [{"error": "Declare one existing source per target; retain exact-name matches."}]
    missing = [index for index, row in enumerate(rows)
               if any(row[source] is None for source in mapping.values())]
    missing_decision = None
    if missing and missing_policy == "decide":
        missing_decision = output.get("missing_decision")
        if (not isinstance(missing_decision, dict) or missing_decision.get("action") not in ("drop", "impute")
                or not isinstance(missing_decision.get("reason"), str) or not missing_decision["reason"].strip()):
            return None, [{"error": "Provide a justified missing_decision or explain why evidence is insufficient."}]
        missing_policy = missing_decision["action"]
    if missing and missing_policy == "error":
        return None, [{"error": "Missing values remain and no policy authorizes excluding or filling them.",
                       "source_row_positions": missing[:5]}]
    dropped = set(missing if missing_policy == "drop" else [])
    positions = [index for index in range(len(rows)) if index not in dropped]
    returned_positions = output.get("row_positions")
    if (not isinstance(returned_positions, list) or
            any(type(position) is not int for position in returned_positions) or
            returned_positions != positions):
        return None, [{
            "error": "Return row_positions as one flat list of retained original row indices before windowing. "
                     "Do not replace it with window positions or nested lists.",
            "expected_rows": len(positions),
            "actual_length": len(returned_positions) if isinstance(returned_positions, list) else None,
            "example_excluded_positions": sorted(dropped)[:5],
        }]
    values = np.asarray(output.get("values"))
    if values.dtype.kind not in "iuf" or not np.isfinite(values).all():
        return None, [{
            "error": "Return a rectangular array of finite numeric values.",
            "actual_dtype": str(values.dtype),
            "instruction": "Convert each nonmissing source string with its converter before appending it to values.",
        }]
    if "dtype" in spec:
        values = values.astype(spec["dtype"])
    report = validate(values, spec, len(positions), sampling_rate)
    if not report["passed"]:
        return None, [{"error": "Output failed the model specification.", "checks": report["checks"]}]
    if spec.get("preprocessing_requirements"):
        feedback, checked = [], []
        unverified = dict.fromkeys(columns, "Custom transformations have no independent value assertion")
    else:
        feedback, checked, unverified = check_values(values, spec, rows, positions, mapping)
    if feedback:
        return None, feedback
    report["value_checks"] = {"checked_columns": checked, "unverified_columns": unverified,
                              "coverage": "sampled windows" if "window_length" in spec else "all rows",
                              "alias_meanings_reviewed_by": "code-generation model"}
    report["row_positions"] = positions
    report["source_columns"] = mapping
    report["dropped_row_positions"] = sorted(dropped)
    report["missing_decision"] = missing_decision
    return values, report


def unit_conversion(source, target_unit):
    suffix = re.search(r"\[([^\[\]]+)\]\s*$", source)
    if not target_unit or not suffix:
        return None
    aliases = {"\u2103": "c", "\u00b0c": "c", "\u2109": "f", "\u00b0f": "f"}
    original = suffix[1].strip().casefold()
    target = target_unit.strip().casefold()
    original, target = aliases.get(original, original), aliases.get(target, target)
    if original == target:
        return None
    return {("f", "c"): "fahrenheit_to_celsius", ("c", "f"): "celsius_to_fahrenheit"}.get(
        (original, target), "unverified"
    )


def check_values(values, spec, rows, positions, mapping):
    """Check declared invariants without running a reference preprocessing pipeline."""
    units = {item["column"]: item.get("unit") for item in spec.get("dimensions", [])}
    feedback = []
    checked, unverified = [], {}
    window_length = spec.get("window_length")
    for column_index, column in enumerate(spec["columns"]):
        source = mapping[column]
        conversion = unit_conversion(source, units.get(column))
        if conversion == "unverified":
            unverified[column] = "No independent conversion formula for the declared units"
            continue
        try:
            source_values = np.array([
                float(rows[index][source]) if rows[index][source] is not None else np.nan
                for index in positions
            ])
        except (ValueError, TypeError):
            unverified[column] = "Source notation has no independently verified numeric interpretation"
            continue
        expected = source_values
        if np.isnan(source_values).any():
            unverified[column] = "Imputed values have no independent expected value"
            if spec.get("standardize_recording"):
                continue
        if conversion == "fahrenheit_to_celsius":
            expected = (expected - 32) * (5 / 9)
        elif conversion == "celsius_to_fahrenheit":
            expected = expected * (9 / 5) + 32
        if spec.get("standardize_recording"):
            spread = expected.std()
            if spread == 0:
                feedback.append({"error": "Cannot verify standardization of a constant signal", "column": column})
                continue
            expected = (expected - expected.mean()) / spread
        if window_length:
            windows = np.unique(np.linspace(0, values.shape[0] - 1, 5, dtype=int))
            offsets = np.unique(np.linspace(0, window_length - 1, 5, dtype=int))
            first, second = np.meshgrid(windows, offsets, indexing="ij")
            source_offsets = (first * spec["stride"] + second).ravel()
            actual = values[first, second] if values.ndim == 2 else values[first, second, column_index]
            actual = actual.ravel()
        else:
            source_offsets = np.arange(len(positions))
            actual = values[:, column_index]
        expected_sample = expected[source_offsets]
        tolerance = 1e-6 if values.dtype == np.float32 else 1e-12
        known = np.isfinite(expected_sample)
        mismatch = np.flatnonzero(known & ~np.isclose(actual, expected_sample, rtol=tolerance, atol=tolerance))
        if known.any():
            checked.append(column)
        if mismatch.size:
            index = mismatch[0]
            position = positions[source_offsets[index]]
            expected_value, actual_value = float(expected_sample[index]), float(actual[index])
            feedback.append({
                "error": "Value does not match the model input at the specified column position.",
                "instruction": (f"Source {source!r} at row {position} produced {actual_value}, "
                                f"but expected {expected_value}. Apply {conversion or 'the declared value rules'} "
                                "and keep values in model column order."),
                "column": column, "column_position": column_index, "source_column": source,
                "required_conversion": conversion, "target_unit": units.get(column),
                "source_row_position": position, "input_value": rows[position][source],
                "expected_value": expected_value, "actual_value": actual_value,
            })
    return feedback, checked, unverified


def completed_operations(spec, report):
    operations = []
    units = {item["column"]: item.get("unit") for item in spec.get("dimensions", [])}
    for column in report["value_checks"]["checked_columns"]:
        source = report["source_columns"][column]
        if unit_conversion(source, units.get(column)):
            operations.append(f"{source} 값을 {units[column]} 단위로 변환했어요.")
    dropped = len(report["dropped_row_positions"])
    if dropped:
        operations.append(f"필수 입력값이 비어 있는 {dropped}개 행을 제외했어요.")
    if spec.get("window_length"):
        operations.append(f"{spec['window_length']}개 값 단위로 입력 구간을 구성했어요.")
    operations.append("모델이 요구하는 순서와 형태로 숫자 배열을 구성했어요.")
    return operations


def generate_and_execute(data, spec, missing_policy, profile, inputs, image, ask, output, save):
    if data.empty:
        raise ValueError("No input rows to preprocess")
    cells = data.astype("string").astype(object)
    rows = cells.where(data.notna(), None).to_dict(orient="records")
    summaries = {
        item["column_name"]: {"examples": item.get("sample_values", []),
                              "dtype": item.get("physical_dtype"),
                              "null_count": item.get("null_count"),
                              "statistics": item.get("statistics")}
        for item in profile.get("column_profiles", [])
    }
    context = {**inputs, "source_column_names": list(data.columns), "profile": summaries,
               "preprocessing_policy": {"missing_policy": missing_policy}}
    attempts = []
    previous_code = None
    feedback = []
    for attempt in range(1, 4):
        try:
            response = ask({**context, "previous_code": previous_code, "validation_feedback": feedback})
            code = response["code"]
            plan = response["plan"]
            if (not isinstance(plan, list) or not 1 <= len(plan) <= 6
                    or any(not isinstance(line, str) or not line.strip() or len(line) > 300 for line in plan)):
                raise ValueError("Model response must contain a concise preprocessing plan")
            if not isinstance(code, str) or not code.strip():
                raise ValueError("Model response must contain Python source")
            save("ai_preprocessing_plan", {"status": "proposed", "summary": plan})
            previous_code = code
            (output / f"generated_preprocessing_{attempt}.py").write_text(code, encoding="utf-8")
            syntax = ast.parse(code, filename="<generated>")
            imports = [
                alias.name.split(".")[0] for node in ast.walk(syntax) if isinstance(node, ast.Import)
                for alias in node.names
            ]
            imports.extend(node.module.split(".")[0] for node in ast.walk(syntax)
                           if isinstance(node, ast.ImportFrom) and node.module)
            unavailable = set(imports) - sys.stdlib_module_names
            if unavailable:
                raise ValueError(f"Remove third-party imports {sorted(unavailable)}. Use Python lists and math.")
            result = run_container(image, {"code": code, "rows": rows, "spec": spec,
                                           "policy": context["preprocessing_policy"]})
            array, result_detail = check_output(
                result, spec, rows, missing_policy, inputs["dataset_metadata"].get("sampling_rate_hz")
            )
            feedback = result_detail if array is None else []
        except (ValueError, KeyError, SyntaxError, TypeError, OSError) as error:
            array, feedback = None, [{"error": str(error)[:2000]}]
        attempts.append({"attempt": attempt, "passed": array is not None, "feedback": feedback})
        save("codegen_attempts", attempts)
        if array is not None:
            save("ai_preprocessing_plan", {
                "status": "planned", "issues": [],
                "summary": plan,
                "steps": [{"operation": "generated_preprocessing", "parameters": {
                    "source_columns": result_detail["source_columns"],
                    "code_file": f"generated_preprocessing_{attempt}.py",
                }, "reason": "Generated from the model input specification and preprocessing policy."}],
            })
            save("model_input_preparation", {
                "input_rows": len(rows), "output_shape": list(array.shape), "missing_policy": missing_policy,
                "source_columns": result_detail["source_columns"], "value_checks": result_detail["value_checks"],
                "dropped_row_positions": result_detail["dropped_row_positions"],
                "missing_decision": result_detail["missing_decision"],
                "completed_operations": completed_operations(spec, result_detail),
            })
            return array, result_detail
    raise ValueError("Generated preprocessing did not pass value verification after three attempts")
