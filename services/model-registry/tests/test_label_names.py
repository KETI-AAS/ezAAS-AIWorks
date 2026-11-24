"""라벨 이름 출처(카드 0135 사람 결정 2026-11-24 — 지어내지 않음): 첨부 annotation.csv → AAS Labels 의 「숫자:이름」 → 없음.
순수 함수만 본다. 등록 길에서 _registry 에 실리는지는 test_register_mirror 가, 실제 Hub 자료의 꼴별 수는 212 미리 셈(docs 0135-증거)이 본다."""
from app.annotation import class_label_names, with_label_names


def _labeled(*class_names):
    return {"Classification": {"Labels": {f"L{i}": {"ClassName": n, "NumberOfSamples": "3"} for i, n in enumerate(class_names)}}}


def test_모든_항목이_숫자_콜론_이름_꼴이면_그_숫자에_이름을_잇고_출처는_aas_labels():
    note, source = with_label_names(None, _labeled("0: 정상", "1 : 고장"))
    assert source == "aas_labels"
    assert note == {"target": {"category_names": {"0": {"und": "정상"}, "1": {"und": "고장"}}}}


def test_이름만_있는_항목은_값에_잇지_않는다():
    assert class_label_names(_labeled("Normal", "Abnormal")) is None
    assert with_label_names(None, _labeled("Normal", "Abnormal")) == (None, "none")


def test_빈_템플릿_항목은_건너뛰고_남은_것이_없으면_이름_없음():
    assert with_label_names(None, _labeled("", "  ")) == (None, "none")
    assert class_label_names(_labeled("", "0:정상")) == {"0": {"und": "정상"}}


def test_꼴이_섞이거나_숫자가_겹치거나_거꾸로면_통째로_이름_없음():
    assert class_label_names(_labeled("0: 정상", "Abnormal")) is None
    assert class_label_names(_labeled("0: 정상", "0: 고장")) is None
    assert class_label_names(_labeled("정상: 0", "고장: 1")) is None
    assert class_label_names(_labeled("0 - 정상", "1 - 고장")) is None
    assert class_label_names({"Classification": {"Labels": {"L0": {"ClassName": [{"language": "ko", "text": "0: 정상"}]}}}}) is None


def test_Labels_자리가_없으면_이름_없음():
    assert class_label_names(None) is None
    assert class_label_names({"Regression": {}}) is None
    assert class_label_names({"classification": {"labels": [{"classname": "0: 정상"}]}}) == {"0": {"und": "정상"}}  # 대소문자 · 목록 꼴


def test_첨부를_읽었으면_AAS_짝이_있어도_첨부가_이긴다():
    csv_note = {"file": "a.csv", "target": {"column_name": "y", "category_names": {"0": {"ko": "정상"}}}}
    assert with_label_names(csv_note, _labeled("0: 다른이름")) == (csv_note, "annotation_csv")
    csv_no_names = {"file": "a.csv", "target": {"column_name": "y", "category_names": None}}
    assert with_label_names(csv_no_names, _labeled("0: 정상")) == (csv_no_names, "none")


def test_첨부가_패키지에_없으면_까닭은_두고_AAS_짝을_잇는다():
    missing = {"file": "files/annotation.csv", "issue": "annotation_file_missing"}
    note, source = with_label_names(missing, _labeled("0: 정상", "1: 고장"))
    assert source == "aas_labels"
    assert note == {**missing, "target": {"category_names": {"0": {"und": "정상"}, "1": {"und": "고장"}}}}
    assert missing == {"file": "files/annotation.csv", "issue": "annotation_file_missing"}  # 넘긴 칸은 고치지 않는다
