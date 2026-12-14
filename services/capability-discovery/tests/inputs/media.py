# 시험용 진짜 꼴의 작은 바이트. 실제 데이터 파일을 리포에 넣지 않고 시험 안에서 만든다.
import struct
import zlib


def _chunk(tag: bytes, data: bytes) -> bytes:
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))


def png() -> bytes:  # 1x1 RGB, 67 바이트
    ihdr = struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0)
    idat = zlib.compress(b"\x00\xff\x00\x00")
    return b"\x89PNG\r\n\x1a\n" + _chunk(b"IHDR", ihdr) + _chunk(b"IDAT", idat) + _chunk(b"IEND", b"")


def jpeg() -> bytes:
    return b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xd9"


def gif() -> bytes:
    return b"GIF89a\x01\x00\x01\x00\x80\x00\x00\x00\x00\x00\xff\xff\xff,\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02D\x01\x00;"


def bmp() -> bytes:  # 1x1 24 비트, 58 바이트
    pixel = b"\x00\x00\xff\x00"
    dib = struct.pack("<IiiHHIIiiII", 40, 1, 1, 1, 24, 0, len(pixel), 2835, 2835, 0, 0)
    return b"BM" + struct.pack("<IHHI", 14 + 40 + len(pixel), 0, 0, 54) + dib + pixel


def riff(form: bytes, body: bytes) -> bytes:
    return b"RIFF" + struct.pack("<I", 4 + len(body)) + form + body


def wav() -> bytes:  # 16 비트 PCM 모노 8 kHz, 4 표본
    fmt = struct.pack("<HHIIHH", 1, 1, 8000, 16000, 2, 16)
    pcm = struct.pack("<4h", 0, 1000, -1000, 0)
    return riff(b"WAVE", b"fmt " + struct.pack("<I", len(fmt)) + fmt + b"data" + struct.pack("<I", len(pcm)) + pcm)


def webp() -> bytes:
    return riff(b"WEBP", b"VP8L" + struct.pack("<I", 5) + b"\x2f\x00\x00\x00\x00" + b"\x00")


def avi() -> bytes:  # WAV 가 아닌 RIFF
    return riff(b"AVI ", b"LIST" + struct.pack("<I", 4) + b"hdrl")


def mp3_id3() -> bytes:
    return b"ID3\x04\x00\x00\x00\x00\x00\x00" + mp3_frame()


def mp3_frame() -> bytes:  # MPEG-1 층 3 128 kbps 44.1 kHz 머리 + 모자란 본문
    return b"\xff\xfb\x90\x00" + b"\x00" * 60


def flac() -> bytes:
    return b"fLaC\x80\x00\x00\x22" + b"\x00" * 34


def ogg() -> bytes:  # 첫 쪽에 vorbis 식별 꾸러미
    packet = b"\x01vorbis" + b"\x00" * 23
    return b"OggS\x00\x02" + b"\x00" * 8 + b"\x01\x00\x00\x00" + b"\x00\x00\x00\x00" + b"\x00\x00\x00\x00" + b"\x01" + bytes([len(packet)]) + packet


def m4a() -> bytes:
    return struct.pack(">I", 24) + b"ftypM4A \x00\x00\x00\x00M4A mp42isom"


def csv_ko() -> bytes:
    return "이름,값\n가,1\n나,2\n".encode("utf-8")
