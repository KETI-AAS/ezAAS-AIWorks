"""Add representation observations to the packaged data profiler."""
import re
from collections import Counter

from modules import data_profiler_core as _profiler

read_data = _profiler.read_data

_TOKEN_CANDIDATES = ("", "NA", "N/A", "NULL", "NaN", "None", "?")
_NUMERIC_PATTERNS = {
    "integer": r"[+-]?[0-9]+",
    "dot_decimal": r"[+-]?[0-9]+\.[0-9]+",
    "comma_decimal": r"[+-]?[0-9]+,[0-9]+",
    "comma_grouped": r"[+-]?[0-9]{1,3}(?:,[0-9]{3})+(?:\.[0-9]+)?",
    "dot_grouped": r"[+-]?[0-9]{1,3}(?:\.[0-9]{3})+(?:,[0-9]+)?",
    "space_grouped": r"[+-]?[0-9]{1,3}(?: [0-9]{3})+(?:[.,][0-9]+)?",
    "scientific": r"[+-]?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)[eE][+-]?[0-9]+",
}


def profile_dataframe(data, source, policy, sample_size=5):
    profile = _profiler.profile_dataframe(data, source, policy, sample_size=sample_size)
    observations = {}
    for column in data.columns:
        counts = Counter(value for value in data[column] if isinstance(value, str))
        patterns = dict.fromkeys(_NUMERIC_PATTERNS, 0)
        for value, count in counts.items():
            for name, pattern in _NUMERIC_PATTERNS.items():
                if re.fullmatch(pattern, value):
                    patterns[name] += count
        observations[str(column)] = {
            "string_count": sum(counts.values()),
            "surrounding_whitespace_count": sum(n for text, n in counts.items() if text != text.strip()),
            "candidate_missing_token_counts": {token: counts[token] for token in _TOKEN_CANDIDATES if counts[token]},
            "numeric_string_pattern_counts": patterns,
        }
    profile["observed_representation"] = observations
    return profile
