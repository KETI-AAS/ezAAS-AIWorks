import math

import numpy as np


def check_spec(spec):
    if not isinstance(spec, dict) or "columns" not in spec:
        raise ValueError("Model input specification requires columns")
    columns = spec["columns"]
    if (not isinstance(columns, list) or not columns
            or any(not isinstance(c, str) or not c for c in columns)
            or len(set(columns)) != len(columns)):
        raise ValueError("columns must contain distinct nonempty source column names")
    window_fields = {"window_length", "stride"}
    if window_fields & spec.keys() and any(
        type(spec.get(key)) is not int or spec[key] <= 0 for key in window_fields
    ):
        raise ValueError("Windowing requires positive integer window_length and stride")
    if "layout" in spec:
        layouts = ("NT", "NTC") if window_fields <= spec.keys() else ("NF",)
        if spec["layout"] not in layouts or (spec["layout"] == "NT" and len(columns) != 1):
            raise ValueError("layout must be NF without windows, or NT (single channel) or NTC with windows")
    if "dtype" in spec and spec["dtype"] not in ("float32", "float64"):
        raise ValueError("Unsupported dtype")
    if "standardize_recording" in spec and type(spec["standardize_recording"]) is not bool:
        raise ValueError("standardize_recording must be a boolean")
    if set(spec) - window_fields - {
        "columns", "layout", "dtype", "standardize_recording", "sampling_rate_hz",
        "data_type", "dimensions", "preprocessing_requirements",
    }:
        raise ValueError("Model specification contains unsupported requirements")
    requirements = spec.get("preprocessing_requirements", [])
    if not isinstance(requirements, list) or any(
        not isinstance(item, str) or not item.strip() for item in requirements
    ):
        raise ValueError("preprocessing_requirements must be a list of nonempty instructions")
    hz = spec.get("sampling_rate_hz")
    if hz is not None and (type(hz) not in (int, float) or not math.isfinite(hz) or hz <= 0):
        raise ValueError("sampling_rate_hz must be a finite positive number")


def validate(array, spec, source_rows, sampling_rate_hz):
    features = len(spec["columns"])
    shape = [source_rows, features]
    if "window_length" in spec:
        length, stride = spec["window_length"], spec["stride"]
        windows = max(0, (source_rows - length) // stride + 1)
        shape = [windows, length]
        if spec.get("layout") != "NT":
            shape.append(features)
    numeric = array.dtype.kind in "iuf"
    dtype = spec.get("dtype")
    checks = {
        "shape": {"expected": shape, "actual": list(array.shape), "passed": list(array.shape) == shape},
        "dtype": {"expected": dtype or "numeric", "actual": str(array.dtype),
                  "passed": numeric and (dtype is None or str(array.dtype) == dtype)},
        "nonempty": {"passed": bool(array.size)},
        "finite": {"passed": numeric and bool(np.isfinite(array).all())},
    }
    expected_rate = spec.get("sampling_rate_hz")
    if expected_rate is not None:
        checks["sampling_rate_hz"] = {
            "expected": expected_rate, "actual": sampling_rate_hz,
            "passed": sampling_rate_hz == expected_rate,
            "evidence": "recording metadata supplied by caller",
        }
    return {"passed": all(check["passed"] for check in checks.values()), "checks": checks}
