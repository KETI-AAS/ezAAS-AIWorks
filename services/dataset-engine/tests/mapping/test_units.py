import pytest

from app.mapping.core.units import check_unit_compatibility, extract_unit_from_text, normalize_unit, strip_unit_from_name
from app.mapping.schemas.candidate import UnitCompatibility


def test_scale_conversion_m_s_to_mm_s():
    st, conv, _ = check_unit_compatibility("m/s", "mm/s")
    assert st == UnitCompatibility.CONVERTIBLE
    assert conv.scale == pytest.approx(1000.0) and conv.offset == 0
    assert conv.expression == "y = x * 1000"


def test_offset_conversion_fahrenheit_to_celsius():
    st, conv, _ = check_unit_compatibility("°F", "°C")
    assert st == UnitCompatibility.CONVERTIBLE
    assert 212 * conv.scale + conv.offset == pytest.approx(100.0)
    assert 32 * conv.scale + conv.offset == pytest.approx(0.0, abs=1e-9)


def test_unit_states():
    assert check_unit_compatibility("mm/s", "mm/s")[0] == UnitCompatibility.MATCH
    assert check_unit_compatibility("m/s²", "mm/s")[0] == UnitCompatibility.INCOMPATIBLE
    assert check_unit_compatibility(None, "mm/s")[0] == UnitCompatibility.UNKNOWN
    assert check_unit_compatibility("furlong/fortnight", "mm/s")[0] == UnitCompatibility.UNKNOWN


@pytest.mark.parametrize("raw,norm", [("mm/sec", "mm/s"), ("m/s^2", "m/s²"), ("℃", "°C"), ("degF", "°F"), ("RPM", "rpm"), ("kpa", "kPa")])
def test_aliases(raw, norm):
    assert normalize_unit(raw) == norm


def test_extract_unit_from_name():
    assert extract_unit_from_text("Speed [rpm]")[0] == "rpm"
    assert extract_unit_from_text("Vib_mm_s")[0] == "mm/s"
    assert extract_unit_from_text("Temp_degC")[0] == "°C"
    assert extract_unit_from_text("Vib_DE_RMS") is None


def test_semiconductor_units():
    st, conv, _ = check_unit_compatibility("nm/min", "µm/min")
    assert st == UnitCompatibility.CONVERTIBLE and conv.scale == pytest.approx(1e-3)
    assert normalize_unit("torr") == "Torr" and normalize_unit("sccm") == "sccm"
    # 소문자 nm 은 nanometre, Nm 은 토크
    assert normalize_unit("nm") == "nm" and normalize_unit("Nm") == "N·m"


def test_extract_unit_suffix_tokens():
    assert extract_unit_from_text("etch_rate_nm_min")[0] == "nm/min"
    assert extract_unit_from_text("pressure_torr")[0] == "Torr"
    # 한 글자 단위는 앞 토큰의 물리량과 맞을 때만
    assert extract_unit_from_text("temperature_c")[0] == "°C"
    assert extract_unit_from_text("voltage_v")[0] == "V"
    assert extract_unit_from_text("grade_c") is None


def test_strip_unit_from_name():
    assert strip_unit_from_name("etch_rate_nm_min") == "etch rate"
    assert strip_unit_from_name("Temp [°C]") == "Temp"
    assert strip_unit_from_name("CU") == "CU"
