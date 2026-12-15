"""Read-only descriptive profiler for tabular datasets.

Install: pip install pandas numpy openpyxl pyarrow
For CWRU MAT files: pip install scipy
Run: python common_data_profiler.py input.csv -o data_profile.json

CSV policy: empty fields are treated as null; literal 'NULL'/'N/A' remain strings.
CSV column types are inferred by pandas on load. No subsequent coercion is done.
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from pandas.api.types import is_numeric_dtype, is_datetime64_any_dtype, is_bool_dtype


def json_safe(value: Any) -> Any:
    if value is None or value is pd.NA or value is pd.NaT:
        return None
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating, float)):
        value = float(value)
        return value if math.isfinite(value) else None
    if isinstance(value, (np.bool_, bool)):
        return bool(value)
    if isinstance(value, (pd.Timestamp,)):
        return value.isoformat() if not pd.isna(value) else None
    if isinstance(value, (pd.Timedelta,)):
        return str(value)
    if isinstance(value, (np.ndarray, list, tuple)):
        return [json_safe(v) for v in value]
    if isinstance(value, dict):
        return {str(k): json_safe(v) for k, v in value.items()}
    if isinstance(value, (str, int)):
        return value
    try:
        if pd.isna(value):
            return None
    except (TypeError, ValueError):
        pass
    return str(value)


def read_data(path: Path, sheet_name: str | None = None) -> tuple[pd.DataFrame, dict]:
    suffix = path.suffix.lower()
    if suffix == '.csv':
        df = pd.read_csv(path, keep_default_na=False, na_values=[''], low_memory=False)
        policy = {'csv_empty_field_is_null': True, 'csv_other_missing_tokens': [], 'csv_dtype_inference': True}
    elif suffix in ('.xlsx', '.xlsm'):
        df = pd.read_excel(path, sheet_name=sheet_name if sheet_name is not None else 0,
                           keep_default_na=False, na_values=[''])
        policy = {'excel_empty_cell_is_null': True, 'excel_dtype_inference': True}
    elif suffix == '.parquet':
        df = pd.read_parquet(path)
        policy = {'uses_stored_schema': True}
    elif suffix == '.json':
        df = pd.read_json(path)
        policy = {'json_dataframe_inference': True}
    elif suffix == '.jsonl':
        df = pd.read_json(path, lines=True)
        policy = {'json_dataframe_inference': True}
    elif suffix == '.mat':
        from scipy.io import loadmat

        variables = loadmat(path)
        signal_keys = [key for key in variables
                       if key == 'DE_time' or key.endswith('_DE_time')]
        if len(signal_keys) != 1:
            raise ValueError(f'Expected exactly one CWRU DE_time signal in {path}; found {signal_keys}')
        signal_key = signal_keys[0]
        signal = variables[signal_key]
        if signal.ndim != 2 or 1 not in signal.shape:
            raise ValueError(f'Expected a row or column vector for {signal_key}; got {signal.shape}')
        df = pd.DataFrame({'DE_time': signal.reshape(-1)})
        policy = {'mat_signal_key': signal_key}
    else:
        raise ValueError(f'Unsupported format: {suffix} (supported: csv, xlsx, xlsm, parquet, json, jsonl, mat)')
    if not df.columns.is_unique:
        raise ValueError('Duplicate column names are not supported.')
    return df, policy


def numeric_stats(series: pd.Series) -> dict[str, Any] | None:
    if not is_numeric_dtype(series.dtype) or is_bool_dtype(series.dtype):
        return None
    valid = series.dropna()
    # Exclude nonfinite values only from finite-number statistics; preserve their counts separately.
    finite = valid[np.isfinite(valid.to_numpy(dtype=float, na_value=np.nan))]
    if finite.empty:
        return {'min': None, 'max': None, 'mean': None, 'median': None,
                'std': None, 'q25': None, 'q75': None, 'zero_count': 0,
                'positive_infinity_count': int(np.isposinf(valid.to_numpy(dtype=float)).sum()),
                'negative_infinity_count': int(np.isneginf(valid.to_numpy(dtype=float)).sum())}
    return {
        'min': json_safe(finite.min()),
        'max': json_safe(finite.max()),
        'mean': json_safe(finite.mean()),
        'median': json_safe(finite.median()),
        'std': json_safe(finite.std()),
        'q25': json_safe(finite.quantile(0.25)),
        'q75': json_safe(finite.quantile(0.75)),
        'zero_count': int((finite == 0).sum()),
        'positive_infinity_count': int(np.isposinf(valid.to_numpy(dtype=float)).sum()),
        'negative_infinity_count': int(np.isneginf(valid.to_numpy(dtype=float)).sum()),
    }


def column_profile(series: pd.Series, sample_size: int) -> dict[str, Any]:
    count = len(series)
    missing = int(series.isna().sum())
    # Dropna() avoids counting NaN as a unique value.
    try:
        unique = int(series.nunique(dropna=True))
    except TypeError:
        unique = None  # unhashable nested values
    return {
        'column_name': str(series.name),
        'physical_dtype': str(series.dtype),
        'row_count': count,
        'null_count': missing,
        'null_ratio': (missing / count) if count else None,
        'unique_count': unique,
        'statistics': numeric_stats(series),
        'sample_values': [json_safe(v) for v in series.head(sample_size).tolist()],
    }


def temporal_profile(df: pd.DataFrame, timestamp_column: str | None) -> dict | None:
    if not timestamp_column:
        return None
    if timestamp_column not in df.columns:
        raise ValueError(f'Timestamp column not found: {timestamp_column}')
    series = df[timestamp_column]
    if not is_datetime64_any_dtype(series.dtype):
        return {
            'timestamp_column': timestamp_column,
            'physical_dtype': str(series.dtype),
            'status': 'not_datetime_dtype',
            'note': 'No timestamp conversion or interval calculation was performed.'
        }
    valid = series.dropna()
    if valid.empty:
        return {'timestamp_column': timestamp_column, 'physical_dtype': str(series.dtype),
                'status': 'no_valid_timestamps'}
    # Interval is computed in original row order, not after sorting.
    diffs = valid.diff().dropna().dt.total_seconds() * 1000
    return {
        'timestamp_column': timestamp_column,
        'physical_dtype': str(series.dtype),
        'status': 'computed',
        'min_timestamp': json_safe(valid.min()),
        'max_timestamp': json_safe(valid.max()),
        'is_monotonic_increasing': bool(valid.is_monotonic_increasing),
        'duplicate_timestamp_count': int(valid.duplicated().sum()),
        'observed_interval_ms': {
            'min': json_safe(diffs.min()) if not diffs.empty else None,
            'max': json_safe(diffs.max()) if not diffs.empty else None,
            'median': json_safe(diffs.median()) if not diffs.empty else None,
        },
        'interval_definition': 'Consecutive non-null timestamps in original row order'
    }


def profile_dataframe(df: pd.DataFrame, source: str, load_policy: dict,
                      sample_size: int = 5, timestamp_column: str | None = None) -> dict:
    if sample_size < 0:
        raise ValueError('sample_size must be >= 0')
    try:
        duplicate_count = int(df.duplicated().sum())
    except TypeError:
        duplicate_count = None  # nested unhashable objects
    return {
        'schema_version': '1.0',
        'dataset_info': {
            'source_file': source,
            'row_count': len(df),
            'column_count': len(df.columns),
            'column_names': [str(c) for c in df.columns],
            'duplicate_row_count': duplicate_count,
        },
        'column_profiles': [column_profile(df[c], sample_size) for c in df.columns],
        'temporal_profile': temporal_profile(df, timestamp_column),
        'profiling_metadata': {
            'method': 'read_only_descriptive',
            'row_count_analyzed': len(df),
            'sample_strategy': 'first_n_rows_in_original_order',
            'sample_size': sample_size,
            'load_policy': load_policy,
            'note': 'No cleaning, imputation, scaling, resampling, or windowing was performed.'
        }
    }


def main() -> None:
    parser = argparse.ArgumentParser(description='Read-only common data profiler')
    parser.add_argument('input', type=Path, help='CSV, Excel, Parquet, JSON, JSONL or CWRU MAT file')
    parser.add_argument('-o', '--output', type=Path, default=Path('data_profile.json'))
    parser.add_argument('--timestamp-column', default=None,
                        help='Optional existing datetime-typed column; never parsed/coerced')
    parser.add_argument('--sample-size', type=int, default=5)
    parser.add_argument('--sheet-name', default=None, help='Excel sheet name')
    args = parser.parse_args()
    df, load_policy = read_data(args.input, args.sheet_name)
    result = profile_dataframe(df, str(args.input), load_policy, args.sample_size, args.timestamp_column)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False), encoding='utf-8')
    print(f'Saved: {args.output} | rows={len(df)}, columns={len(df.columns)}')


if __name__ == '__main__':
    main()
