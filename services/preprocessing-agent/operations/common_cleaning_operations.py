"""공통 정제 함수: 원본 Series를 변경하지 않고 결과를 반환한다."""
import re
import math
from decimal import Decimal, InvalidOperation
import pandas as pd


def trim_whitespace(series):
    return series.map(lambda x: x.strip() if isinstance(x, str) else x)


def standardize_missing_values(series, tokens):
    if not isinstance(tokens, list) or not tokens or not all(isinstance(t, str) for t in tokens):
        raise ValueError('tokens must be a nonempty list of strings')
    return series.map(lambda x: pd.NA if isinstance(x, str) and x in tokens else x)


def standardize_numeric_format(series, thousands_separator=None, decimal_separator='.'):
    # 명시된 표기 규칙만 허용하며 잘못된 그룹 구분은 오류 처리한다.
    if thousands_separator not in (None, ',', '.', ' ') or decimal_separator not in ('.', ',') or thousands_separator == decimal_separator:
        raise ValueError('Invalid separator configuration')
    integer = r'[0-9]+'
    if thousands_separator is not None:
        sep = re.escape(thousands_separator)
        integer = rf'(?:[0-9]+|[0-9]{{1,3}}(?:{sep}[0-9]{{3}})+)'
    pattern = re.compile(rf'[+-]?{integer}(?:{re.escape(decimal_separator)}[0-9]+)?')
    def convert(x):
        if not isinstance(x, str):
            return x
        if not pattern.fullmatch(x):
            raise ValueError(f'Invalid numeric representation: {x!r}')
        if thousands_separator is not None:
            x = x.replace(thousands_separator, '')
        return x.replace(decimal_separator, '.')
    return series.map(convert)


def numeric_conversion(series, dtype, on_error='raise'):
    # 초기 PoC는 실패 시 중단만 지원한다. 임의 결측 처리 금지.
    if dtype not in ('Int64', 'Float64') or on_error != 'raise':
        raise ValueError('Unsupported dtype or error policy')
    result = []
    for x in series:
        if pd.isna(x):
            result.append(pd.NA)
            continue
        if isinstance(x, bool):
            raise ValueError('Boolean is not a numeric measurement')
        try:
            if isinstance(x, str) and not re.fullmatch(r'[+-]?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?', x):
                raise ValueError('Noncanonical numeric string')
            value = Decimal(str(x))
            if not value.is_finite():
                raise ValueError('Nonfinite value')
            if dtype == 'Int64':
                if value != value.to_integral_value() or not -(2**63) <= value < 2**63:
                    raise ValueError('Noninteger or out of Int64 range')
                result.append(int(value))
            else:
                f = float(value)
                if not math.isfinite(f) or (f == 0 and value != 0):
                    raise ValueError('Float overflow or underflow')
                result.append(f)
        except (InvalidOperation, OverflowError) as exc:
            raise ValueError(f'Invalid numeric value: {x!r}') from exc
    return pd.Series(result, index=series.index, name=series.name, dtype=dtype)


OPERATIONS = {f.__name__: f for f in (trim_whitespace, standardize_missing_values, standardize_numeric_format, numeric_conversion)}
