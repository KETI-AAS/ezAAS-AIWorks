"""「실행하면 멈춤」 묶음: 정상 묶음의 entry.py 맨 위에 예외 한 줄을 더한다. zip 시각을 고정해 해시가 되풀이된다."""
import pathlib
import zipfile

HERE = pathlib.Path(__file__).resolve().parent
BASE = HERE / "bundles" / "910012-bundle.zip"  # 910013 묶음의 정상판(실행 파일 빼고 같은 내용)
OUT = HERE / "bundles" / "910013-crash-bundle.zip"
CRASH = b'raise RuntimeError("e2e: this sample stops as soon as it is run")\n'

with zipfile.ZipFile(BASE) as src, zipfile.ZipFile(OUT, "w") as dst:
    for name in sorted(src.namelist()):
        data = src.read(name)
        if name == "entry.py":
            data = CRASH + data
        info = zipfile.ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = 0o644 << 16
        dst.writestr(info, data)
print(OUT.name)
