# 받는 파일 꼴 표와 첫 바이트 판별. 순수 함수만 둔다(새 의존 없음).
# 말해 주는 것은 「그 꼴로 시작한다」까지다. 안전하다는 보증이 아니다. 가려지지 않는 것은 README 「가려지지 않는 것」.
import codecs
from dataclasses import dataclass

HEAD_BYTES = 4096  # 판별에 쓰는 앞부분 길이

_BMP_DIB_SIZES = {12, 40, 52, 56, 64, 108, 124}
_OGG_CODECS = (b"\x01vorbis", b"OpusHead", b"\x7fFLAC", b"Speex   ")


@dataclass(frozen=True)
class Kind:
    name: str
    exts: frozenset[str]
    mime: str


PNG = Kind("png", frozenset({"png"}), "image/png")
JPEG = Kind("jpeg", frozenset({"jpg", "jpeg"}), "image/jpeg")
GIF = Kind("gif", frozenset({"gif"}), "image/gif")
BMP = Kind("bmp", frozenset({"bmp"}), "image/bmp")
WEBP = Kind("webp", frozenset({"webp"}), "image/webp")
WAV = Kind("wav", frozenset({"wav"}), "audio/wav")
MP3 = Kind("mp3", frozenset({"mp3"}), "audio/mpeg")
FLAC = Kind("flac", frozenset({"flac"}), "audio/flac")
OGG = Kind("ogg", frozenset({"ogg"}), "audio/ogg")
M4A = Kind("m4a", frozenset({"m4a"}), "audio/mp4")  # 상표 M4A 만. 화면 목록에 m4b 확장자가 없어 M4B 상표는 받지 않는다
CSV = Kind("csv", frozenset({"csv"}), "text/csv")

# 허용 목록은 이 상수 하나다.
KINDS: tuple[Kind, ...] = (PNG, JPEG, GIF, BMP, WEBP, WAV, MP3, FLAC, OGG, M4A, CSV)


def ext_of(name: str) -> str:
    """이름의 마지막 .확장자(소문자). 점이 없거나 점으로 끝나면 빈 글자."""
    i = name.rfind(".")
    return name[i + 1:].lower() if 0 <= i < len(name) - 1 else ""


def _is_mp3(h: bytes) -> bool:
    if h[:3] == b"ID3":
        return len(h) >= 5 and h[3] != 0xFF and h[4] != 0xFF
    if len(h) < 3 or h[0] != 0xFF or (h[1] & 0xE0) != 0xE0:
        return False
    version, layer = (h[1] >> 3) & 3, (h[1] >> 1) & 3
    bitrate, rate = h[2] >> 4, (h[2] >> 2) & 3
    return version != 1 and layer != 0 and bitrate != 0xF and rate != 3


def _is_ogg_audio(h: bytes) -> bool:
    if h[:4] != b"OggS" or len(h) < 27:
        return False
    start = 27 + h[26]  # 첫 쪽의 첫 꾸러미 시작
    return h[start:start + 8].startswith(_OGG_CODECS)


def _is_text(h: bytes, complete: bool) -> bool:
    """CSV 는 표시가 없다. NUL 이 없고 UTF-8(BOM 허용)로 풀리면 글자로 본다. 앞부분만 본 것이면 끝 글자 잘림은 허용."""
    if b"\x00" in h:
        return False
    try:
        codecs.getincrementaldecoder("utf-8-sig")().decode(h, final=complete)
    except UnicodeDecodeError:
        return False
    return True


def detect(head: bytes, ext: str, complete: bool) -> Kind | None:
    """앞부분 바이트로 꼴을 가른다. 목록 밖이면 None.

    ext 는 CSV 에만 쓴다(첫 바이트가 없어 이름이 유일한 증거). complete 는 head 가 파일 전부인지.
    """
    h = head[:HEAD_BYTES]
    if ext == "csv" and _is_text(h, complete):
        return CSV  # 이름이 .csv 이고 글자로 풀리면 먼저 CSV 로 본다(첫 칸이 ID3 · GIF89a 인 CSV 가 다른 꼴로 오판되지 않게)
    if h.startswith(b"\x89PNG\r\n\x1a\n"):
        return PNG
    if h[:3] == b"\xff\xd8\xff":
        return JPEG
    if h[:6] in (b"GIF87a", b"GIF89a"):
        return GIF
    if h[:2] == b"BM" and len(h) >= 18 and int.from_bytes(h[14:18], "little") in _BMP_DIB_SIZES:
        return BMP
    if h[:4] == b"RIFF" and len(h) >= 12:
        if h[8:12] == b"WEBP":
            return WEBP
        if h[8:12] == b"WAVE":
            return WAV
        return None
    if h[:4] == b"fLaC":
        return FLAC
    if _is_ogg_audio(h):
        return OGG
    if h[4:8] == b"ftyp" and h[8:12] == b"M4A ":
        return M4A
    if _is_mp3(h):
        return MP3
    return None


def name_matches(kind: Kind, ext: str) -> bool:
    """이름에 확장자가 없으면 통과. 있으면 그 꼴의 확장자여야 한다."""
    return ext == "" or ext in kind.exts
