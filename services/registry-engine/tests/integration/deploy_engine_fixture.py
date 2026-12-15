"""de 시험이 쓰는 합성 AASX · 모델 묶음 만들기. 시험이 아니라 도구다(리포에는 코드만 둔다).

모델 묶음 만들기는 DeployEngine 쪽 PoC 예행 스크립트(poc_rehearsal.py: ENTRY · GEN_PY · bundle_zip · outputs_nameplate ·
upload 의 details)에서 옮겼다. 달라진 것: 답이 숫자 하나가 아니라 {"machine_failure": 0|1} 한 칸 사전이다 -
엔진 출력 맞대기(prep/output_match.py)가 데이터셋 타깃 이름을 답의 열쇠와 글자 그대로 맞대고
분류 답 값을 클래스 목록과 맞대므로, 명판 출력 이름 · 타깃 이름 · 답의 열쇠가 한 이름이어야 ready 가 된다.

실행:  uv run python -m tests.integration.deploy_engine_fixture --out <폴더> [--data <ai4i 폴더>]
쓰는 것: bundle.zip · facts.json · aas.aasx(새 판 하나). 학습은 엔진 이미지(WSL 안 docker) 안에서 한다.
"""
import argparse
import hashlib
import json
import platform
import subprocess
import sys
import time
import uuid
import zipfile
from pathlib import Path

import aas_core3.jsonization as jsz
import aas_core3.types as t

DISTRO = "Ubuntu-24.04"
IMAGE = "aas/bento-sklearn:py3.12"
DEFAULT_DATA = Path(r"D:\work-os\projects\aiworks\data\ai4i2020-train")  # UCI AI4I 2020 · CC BY 4.0
OUTPUT_NAME = "machine_failure"  # 명판 출력 이름 = 데이터셋 타깃 이름 = 모델 답의 열쇠
DATASET_URI = "urn:registry-test:dataset:ai4i2020"
BUNDLE_FILES = ("entry.py", "model/model.pkl", "reference/input.json", "reference/output.json")

# 명판 Details · Inputs 는 PoC 의 jsonb 와 같다
DETAILS = {"file_extension": ".pkl", "ai_framework": "scikit-learn", "program_language": "Python 3.12"}
INPUTS = {"kind_of_input": "tabular"}

ENTRY = '''
import os
import pickle

FEATURES = [
    "Air temperature [K]",
    "Process temperature [K]",
    "Rotational speed [rpm]",
    "Torque [Nm]",
    "Tool wear [min]",
]


class Model:
    def __init__(self, model):
        self.model = model

    def predict(self, rows):
        try:
            x = [[float(r[k]) for k in FEATURES] for r in rows]
        except (KeyError, TypeError, ValueError):
            raise ValueError("입력 줄에 숫자 다섯 칸이 있어야 한다") from None
        return [{"machine_failure": int(v)} for v in self.model.predict(x)]


def load(model_dir):
    with open(os.path.join(model_dir, "model", "model.pkl"), "rb") as handle:
        return Model(pickle.load(handle))
'''

GEN_PY = r'''
import csv
import importlib.metadata as md
import json
import os
import pickle
import platform
import sys

sys.dont_write_bytecode = True
FEATURES = [
    "Air temperature [K]",
    "Process temperature [K]",
    "Rotational speed [rpm]",
    "Torque [Nm]",
    "Tool wear [min]",
]
TARGET = "Machine failure"
out = "/out"
with open("/data/ai4i2020-train.csv", encoding="utf-8-sig", newline="") as h:
    rows = list(csv.DictReader(h))
train, hold = rows[:8000], rows[8000:]


def feat(r):
    return {k: float(r[k]) for k in FEATURES}


from sklearn.ensemble import RandomForestClassifier  # noqa: E402

model = RandomForestClassifier(n_estimators=30, max_depth=6, random_state=0, n_jobs=1)
model.fit([[float(r[k]) for k in FEATURES] for r in train], [int(r[TARGET]) for r in train])
os.makedirs(f"{out}/bundle/model", exist_ok=True)
os.makedirs(f"{out}/bundle/reference", exist_ok=True)
with open(f"{out}/bundle/model/model.pkl", "wb") as h:
    pickle.dump(model, h)

sys.path.insert(0, f"{out}/bundle")
import entry  # noqa: E402

loaded = entry.load(f"{out}/bundle")
ref = [feat(r) for r in train[:3] + [r for r in train if r[TARGET] == "1"][:2]]  # 정상 셋 + 고장 둘
with open(f"{out}/bundle/reference/input.json", "w", encoding="utf-8") as h:
    json.dump(ref, h, ensure_ascii=False)
with open(f"{out}/bundle/reference/output.json", "w", encoding="utf-8") as h:
    json.dump(loaded.predict(ref), h)

# 따로 물을 줄: 학습에 안 쓴 뒤 2000 줄에서 고장 12 줄 + 정상 12 줄(번갈아)
pos = [r for r in hold if r[TARGET] == "1"][:12]
neg = [r for r in hold if r[TARGET] == "0"][:12]
probe = [x for pair in zip(pos, neg) for x in pair]
hold_pred = [a["machine_failure"] for a in loaded.predict([feat(r) for r in hold])]
hold_true = [int(r[TARGET]) for r in hold]
facts = {
    "rows": [feat(r) for r in probe],
    "truth": [int(r[TARGET]) for r in probe],
    "predictions": loaded.predict([feat(r) for r in probe]),
    "reference_rows": len(ref),
    "package": "scikit-learn",
    "version": md.version("scikit-learn"),
    "python": platform.python_version(),
    "train_rows": len(train),
    "holdout": {
        "rows": len(hold),
        "accuracy": sum(1 for p, t in zip(hold_pred, hold_true) if p == t) / len(hold),
        "failures": sum(hold_true),
        "predicted_failures": sum(hold_pred),
        "true_positives": sum(1 for p, t in zip(hold_pred, hold_true) if p == 1 and t == 1),
    },
}
with open(f"{out}/facts.json", "w", encoding="utf-8") as h:
    json.dump(facts, h, ensure_ascii=False)
'''


def wsl_path(path: Path) -> str:
    """Windows 경로 → WSL 경로(D:\\a\\b → /mnt/d/a/b)."""
    s = str(path.resolve())
    return "/mnt/" + s[0].lower() + s[2:].replace("\\", "/")


def build_bundle(out: Path, data: Path = DEFAULT_DATA, timeout: float = 300) -> tuple[Path, Path]:
    """엔진 이미지 안에서 학습해 (bundle.zip, facts.json) 을 out 에 쓴다. 망 없음 · 일회용 컨테이너."""
    out.mkdir(parents=True, exist_ok=True)
    if not (data / "ai4i2020-train.csv").is_file():
        raise FileNotFoundError(f"데이터 파일이 없다: {data / 'ai4i2020-train.csv'}")
    (out / "bundle").mkdir(exist_ok=True)
    (out / "bundle" / "entry.py").write_text(ENTRY, encoding="utf-8")
    (out / "gen.py").write_text(GEN_PY, encoding="utf-8")
    done = subprocess.run(
        ["wsl.exe", "-d", DISTRO, "-e", "docker", "run", "--rm", "--network", "none", "--user", "1000:1000",
         "-e", "HOME=/tmp", "-e", "PYTHONDONTWRITEBYTECODE=1",
         "-v", f"{wsl_path(data)}:/data:ro", "-v", f"{wsl_path(out)}:/out",
         "--entrypoint", "python", IMAGE, "/out/gen.py"],
        capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout,
        stdin=subprocess.DEVNULL,
    )
    facts = out / "facts.json"
    if done.returncode != 0 or not facts.is_file():
        raise RuntimeError(f"{IMAGE} 안 학습이 실패했다(끝 코드 {done.returncode}): {(done.stdout + done.stderr)[-800:]}")
    archive = out / "bundle.zip"
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as zf:
        for rel in BUNDLE_FILES:
            zf.write(out / "bundle" / rel, rel)
    return archive, facts


# ── 합성 AASX ─────────────────────────────────────────────

_CT = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'
_REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships"
_PREFIX = "http://admin-shell.io/aasx/relationships/"


def _rels(rel_type: str, target: str) -> str:
    return f'<Relationships xmlns="{_REL_NS}"><Relationship Id="r1" Type="{rel_type}" Target="{target}"/></Relationships>'


def _prop(name: str, value: str) -> t.Property:
    return t.Property(id_short=name, value_type=t.DataTypeDefXSD.STRING, value=value)


def _coll(name: str, items: list) -> t.SubmodelElementCollection:
    return t.SubmodelElementCollection(id_short=name, value=items)


def _mlp(name: str, lang: str, text: str) -> t.MultiLanguageProperty:
    return t.MultiLanguageProperty(id_short=name, value=[t.LangStringTextType(language=lang, text=text)])


def fresh_identity() -> tuple[str, str]:
    """(셸 id, administration 판). 같은 셸 · 판은 409 라 시험이 돌 때마다 새 것을 쓴다."""
    return f"urn:registry-test:shell:{uuid.uuid4().hex}", str(int(time.time()))


def build_aasx(path: Path, *, shell_id: str, version: str, revision: str = "0") -> Path:
    """명판(AINAMEPLATE) + 데이터셋(AIDataset) 이 든 AASX 한 개. 판 이름은 `<version>.<revision>`.

    명판 일곱 칸은 PoC 의 jsonb 와 같은 dict 로 옮겨진다: Details = DETAILS · Inputs = INPUTS ·
    Outputs = {Dimension1: {Size: "1", Result: {en: "machine_failure: ..."}}}. 나머지 넷은 빈 컬렉션이다.
    """
    nameplate = t.Submodel(
        id=f"{shell_id}:nameplate", id_short="AINAMEPLATE",
        submodel_elements=[
            _prop("URIOfTheProduct", f"urn:registry-test:product:{uuid.uuid4().hex}"),
            _coll("ContactInformation", []),
            _coll("KindOfLearning", []),
            _coll("Inputs", [_prop(k, v) for k, v in INPUTS.items()]),
            _coll("Outputs", [_coll("Dimension1", [
                _prop("Size", "1"), _mlp("Result", "en", f"{OUTPUT_NAME}: Machine failure 예측(0/1)")])]),
            _coll("TrainingResults", []),
            _coll("Details", [_prop(k, v) for k, v in DETAILS.items()]),
            _coll("AITypeSpecificInformation", []),
        ],
    )
    dataset = t.Submodel(
        id=f"{shell_id}:dataset", id_short="AIDataset",
        submodel_elements=[
            _prop("URIOfTheProduct", DATASET_URI),
            _coll("Labeled", [_coll("Classification", [_coll("Labels", [
                _coll("Label0", [_prop("ClassName", "0")]), _coll("Label1", [_prop("ClassName", "1")])])])]),
            _coll("MetaData", [_prop("Name", "AI4I 2020"), _prop("TargetVariable", OUTPUT_NAME)]),
        ],
    )
    shell = t.AssetAdministrationShell(
        id=shell_id,
        asset_information=t.AssetInformation(asset_kind=t.AssetKind.INSTANCE),
        administration=t.AdministrativeInformation(version=version, revision=revision),
    )
    env = t.Environment(asset_administration_shells=[shell], submodels=[nameplate, dataset])
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("[Content_Types].xml", _CT)
        z.writestr("_rels/.rels", _rels(_PREFIX + "aasx-origin", "/aasx/aasx-origin"))
        z.writestr("aasx/aasx-origin", "")
        z.writestr("aasx/_rels/aasx-origin.rels", _rels(_PREFIX + "aas-spec", "/aasx/data.json"))
        z.writestr("aasx/data.json", json.dumps(jsz.to_jsonable(env)))
    return path


def reshell_aasx(template: Path, path: Path, *, shell_id: str) -> Path:
    """남이 만든 AASX(엔진 poc_seed.py build_aasx 꼴 등)를 셸 id · 명판 제품 URI 만 새로 바꿔 path 에 쓴다.

    같은 셸 · 판은 409 라 돌 때마다 새 셸이 필요하다. 셸 id 는 셸 · 명판 서브모델 id · 셸의 서브모델 참조에
    글자 그대로 들어 있으므로 data.json 안에서 통째로 바꾸고, 나머지 zip 항목은 바이트 그대로 옮긴다.
    """
    with zipfile.ZipFile(template) as src:
        raw = src.read("aasx/data.json").decode("utf-8")
        env = json.loads(raw)
        old = env["assetAdministrationShells"][0]["id"]
        products = {e["value"] for sm in env["submodels"] if sm.get("idShort") == "AINAMEPLATE"
                    for e in sm["submodelElements"] if e.get("idShort") == "URIOfTheProduct"}
        text = raw.replace(old, shell_id)
        for product in products:
            text = text.replace(product, f"urn:registry-test:product:{uuid.uuid4().hex}")
        with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as dst:
            for item in src.infolist():
                dst.writestr(item, text.encode("utf-8") if item.filename == "aasx/data.json" else src.read(item))
    return path


def sha256_of(path: Path) -> str:
    """파일의 SHA-256 hex."""
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> int:
    """CLI: 묶음 · facts · aas.aasx 를 --out 에 쓰고 크기 · sha256 · 판을 찍는다."""
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", required=True, type=Path)
    ap.add_argument("--data", type=Path, default=DEFAULT_DATA)
    args = ap.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    began = time.monotonic()
    archive, facts_path = build_bundle(args.out, args.data)
    took = round(time.monotonic() - began, 1)
    shell_id, version = fresh_identity()
    aasx = build_aasx(args.out / "aas.aasx", shell_id=shell_id, version=version)
    facts = json.loads(facts_path.read_text(encoding="utf-8"))
    sys.stdout.write(f"학습 {took}초 · python(호스트) {platform.python_version()}\n")
    for p in (archive, facts_path, aasx):
        sys.stdout.write(f"{p.name}\t{p.stat().st_size} 바이트\tsha256 {sha256_of(p)}\n")
    sys.stdout.write(f"scikit-learn {facts['version']} · 컨테이너 python {facts['python']} · "
                     f"홀드아웃 정확도 {facts['holdout']['accuracy']:.4f}({facts['holdout']['rows']}줄)\n")
    sys.stdout.write(f"AASX 판 {version}.0 · 셸 {shell_id}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
