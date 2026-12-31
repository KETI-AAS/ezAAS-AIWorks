"""기대 파일: 확률 모델 묶음을 직접 돌려 in-ref · in-changed · 1만 줄의 판정과 확률을 만든다.

먼저 in-ref 결과가 묶음의 reference/output.json 과 같은지 보고, 다르면 아무것도 쓰지 않고 멈춘다.
catboost 가 있는 파이썬에서 돌린다. 없으면 --docker 로 이미지 안에서 한 번 돌린다(망 없음).
"""
import argparse
import csv
import importlib.util
import json
import pathlib
import subprocess
import sys
import tempfile
import zipfile

HERE = pathlib.Path(__file__).resolve().parent
BUNDLE = HERE / "bundles" / "910009-bundle.zip"
INPUTS = ("in-ref", "in-changed", "in-big10000")
IMAGE = "aas/bento-catboost:py3.12"


def load_model(folder):
    with zipfile.ZipFile(BUNDLE) as z:
        z.extractall(folder)
    spec = importlib.util.spec_from_file_location("bundle_entry", pathlib.Path(folder) / "entry.py")
    entry = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(entry)
    return entry.load(folder)


def rows_of(name):
    with open(HERE / "tables" / f"{name}.csv", encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def make():
    with tempfile.TemporaryDirectory() as tmp:
        model = load_model(tmp)
        reference = pathlib.Path(tmp) / "reference"
        want = json.loads((reference / "output.json").read_text(encoding="utf-8"))
        got = model.predict(json.loads((reference / "input.json").read_text(encoding="utf-8")))
        if got != want or model.predict(rows_of("in-ref")) != want:
            sys.exit(f"in-ref 결과가 묶음의 기대 답과 다르다. 멈춘다.\n기대 {want}\n실제 {got}")
        (HERE / "expected").mkdir(exist_ok=True)
        for name in INPUTS:
            out = model.predict(rows_of(name))
            with open(HERE / "expected" / f"{name}.csv", "w", encoding="utf-8", newline="") as f:
                writer = csv.writer(f, lineterminator="\n")
                writer.writerow(["probability", "machine_failure"])
                writer.writerows([repr(r["probability"]), r["machine_failure"]] for r in out)
            print(f"{name}: {len(out)}줄")
        print("in-ref 확인: 묶음의 reference/output.json 과 같다")


def in_docker(command, mount):
    run = [*command.split(), "run", "--rm", "--network", "none", "-v", f"{mount}:/w",
           "--entrypoint", "python", IMAGE, "-B", "/w/make_expected.py"]
    sys.exit(subprocess.call(run))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--docker", help='예: "wsl -d Ubuntu-24.04 -e docker"')
    ap.add_argument("--mount", help="docker 가 보는 이 폴더의 경로(WSL 이면 /mnt/d/...)")
    args = ap.parse_args()
    if args.docker:
        in_docker(args.docker, args.mount or str(HERE))
    make()
