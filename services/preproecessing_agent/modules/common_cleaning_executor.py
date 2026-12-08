from inspect import signature

from operations.common_cleaning_operations import OPERATIONS
from modules.data_profiler_core import json_safe
from operations.common_cleaning_operations import (
    numeric_conversion, standardize_missing_values, standardize_numeric_format, trim_whitespace,
)

CATALOG = {
    "trim_whitespace": {
        "parameters": {"columns": "nonempty list of existing string column names"},
        "effect": "Trim surrounding whitespace on strings. Preserve row count and order.",
    },
    "standardize_missing_values": {
        "parameters": {"columns": "existing columns", "tokens": "nonempty list of exact documented string tokens"},
        "effect": "Mark the specified tokens as missing without imputation.",
    },
    "standardize_numeric_format": {
        "parameters": {"columns": "existing measurement columns", "thousands_separator": "optional: null, comma, dot or space", "decimal_separator": "optional: dot or comma"},
        "effect": "Normalize documented numeric string formatting; reject malformed values. Never use on identifiers.",
    },
    "numeric_conversion": {
        "parameters": {"columns": "existing measurement columns", "dtype": "Int64 or Float64", "on_error": "optional: raise"},
        "effect": "Parse canonical numeric strings; preserve nulls and reject invalid/nonfinite values. Never use on identifiers.",
    },
}


def normalize_representation(data):
    """Normalize presentation while preserving row order and missing cells."""
    result = data.copy()
    log = []
    for name in data.columns:
        original = data[name]
        if not any(isinstance(value, str) for value in original):
            continue
        trimmed = trim_whitespace(original)
        normalized = standardize_missing_values(trimmed, ["", "NULL", "null", "NA", "N/A"])
        values = normalized
        action = "trim_and_normalize_missing"
        # Only attempt numeric inference for a consistently numeric-looking column.
        # Preserve identifiers with leading zeros and strings with uncertain locale.
        samples = values.dropna()
        if not samples.empty and all(
            isinstance(value, str) and (
                not value.lstrip("+-").startswith("0")
                or value.lstrip("+-").startswith(("0.", "0,"))
                or value.lstrip("+-") == "0"
            )
            for value in samples
        ):
            try:
                if any("," in value for value in samples):
                    interpretations = []
                    for grouping, decimal in ((None, ","), (" ", ","), (".", ","), (",", ".")):
                        try:
                            candidate = standardize_numeric_format(values, grouping, decimal)
                        except ValueError:
                            continue
                        if not any(candidate.equals(previous) for previous in interpretations):
                            interpretations.append(candidate)
                    if len(interpretations) != 1:
                        raise ValueError("Ambiguous numeric notation")
                    values = numeric_conversion(interpretations[0], "Float64")
                else:
                    values = numeric_conversion(values, "Float64")
                action = "normalize_numeric_representation"
            except ValueError:
                action = "trim_and_normalize_missing"
        operations = {
            "trim_whitespace": sum(isinstance(before, str) and before != before.strip() for before in original),
            "standardize_missing_values": int((trimmed.notna() & normalized.isna()).sum()),
            "normalize_numeric_representation": int(normalized.notna().sum()) if values is not normalized else 0,
        }
        examples = []
        for row, (before, after) in enumerate(zip(original, values), 1):
            if isinstance(before, str) and (not isinstance(after, str) or before != after):
                examples.append({"row": row, "before": before, "after": json_safe(after)})
                if len(examples) == 5:
                    break
        result[name] = values
        log.append({"column": name, "operation": action, "dtype_before": str(original.dtype),
                    "operations": {key: count for key, count in operations.items() if count},
                    "examples": examples,
                    "dtype_after": str(values.dtype), "null_count_after": int(values.isna().sum()),
                    "changed_values": sum(
                        isinstance(before, str) and (not isinstance(after, str) or before != after)
                        for before, after in zip(original, values)
                    )})
    return result, log


def execute(data, steps):
    result = data.copy(deep=True)
    log = []
    for step in steps:
        name, args = step["operation"], step["parameters"]
        if name not in OPERATIONS or "columns" not in args or "series" in args:
            raise ValueError("Unsupported cleaning operation or arguments")
        columns = args["columns"]
        if (not isinstance(columns, list) or not columns
                or any(not isinstance(c, str) or c not in result.columns for c in columns)
                or len(set(columns)) != len(columns)):
            raise ValueError("Cleaning columns must be distinct existing column names")
        options = {key: value for key, value in args.items() if key != "columns"}
        operation = OPERATIONS[name]
        whitespace_changes = 0
        details = []
        for column in columns:
            before = result[column]
            signature(operation).bind(before, **options)
            after = operation(before, **options)
            if not after.index.equals(before.index):
                raise ValueError("Cleaning operation changed row structure")
            if name == "trim_whitespace":
                whitespace_changes += sum(isinstance(value, str) and value != value.strip() for value in before)
            result[column] = after
            details.append({
                "column": column, "dtype_before": str(before.dtype), "dtype_after": str(after.dtype),
                "null_count_before": int(before.isna().sum()), "null_count_after": int(after.isna().sum()),
            })
        entry = {"operation": name, "parameters": args, "columns": details}
        if name == "trim_whitespace":
            entry["changed_values"] = whitespace_changes
        log.append(entry)
    return result, log
