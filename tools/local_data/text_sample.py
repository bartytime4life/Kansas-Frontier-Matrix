"""Bounded, in-memory samples of compressed UTF-8 text: a gzip's first member or a zip's text member."""
import codecs
import hashlib
import os
import struct
import zipfile
import zlib

from tools.local_data.file_io import open_regular

VERSION = "gzip-text-prefix-v1"
NASS_VERSION = "gzip-nass-tsv-prefix-v1"
ZIP_VERSION = "zip-text-member-prefix-v1"
COMPRESSED_LIMIT = 256 * 1024
EXPANDED_LIMIT = 48 * 1024
TEXT_LIMIT = 6000
CHUNK_BYTES = 16 * 1024
# A member name only selects the reader. It is never opened, joined to a path or extracted.
ZIP_TEXT_SUFFIXES = (".csv", ".txt", ".tsv", ".tab", ".dat", ".json", ".jsonl", ".ndjson", ".geojson")
ZIP_NAME_LIMIT = 120


def _plain_text(output, complete, info, prefix):
    """Decode a bounded prefix; binary or mostly undecodable bytes yield no text and an issue."""
    # An incremental decoder avoids treating a code point cut by our byte limit
    # as corrupt. Actual invalid UTF-8 and binary controls still cause a hold.
    text = codecs.getincrementaldecoder("utf-8")("replace").decode(bytes(output),final=complete)
    decoded_length = len(text)
    info["decode_replacements"] = text.count("\ufffd")
    controls = sum(ord(c)<32 and c not in "\t\n\r\f" for c in text)
    if "\0" in text or text.count("\ufffd") > max(1,len(text)//100) or controls > max(1,len(text)//100):
        info["issues"].append(prefix+"_TEXT_NOT_PLAINTEXT_UTF8")
        text = ""
    text = text[:TEXT_LIMIT]
    if not text.strip():
        info["issues"].append(prefix+"_TEXT_EMPTY")
    info["text_characters"] = len(text)
    return text, decoded_length


def _nass_sample(output, complete, info):
    """Match the native Quick Stats schema before interpreting its NULL fields."""
    from tools.local_data.sql_feed_nass import ALPHA, COLUMNS, FIPS

    data = bytes(output)
    if not complete:
        data = data.rpartition(b"\n")[0]
    lines = data.splitlines()
    if len(lines) < 2 or lines[0] != "\t".join(COLUMNS).encode("ascii"):
        return output
    rows = [line.split(b"\t") for line in lines[1:]]
    if any(len(row) != len(COLUMNS) or row[ALPHA] != b"KS" or row[FIPS] != b"20" for row in rows):
        return output
    normalized = [[b"" if cell == b"\0" else cell for cell in row] for row in rows]
    count = sum(row.count(b"\0") for row in rows)
    if not count or any(b"\0" in cell for row in normalized for cell in row):
        return output
    info["version"] = NASS_VERSION
    info["null_fields_normalized"] = count
    return b"\n".join([lines[0], *(b"\t".join(row) for row in normalized)]) + b"\n"


def gzip_text(path, *, nass_quick_stats=False):
    """Never unpack to disk, follow names, traverse members, or expand unboundedly."""
    info = {"version":VERSION,"method":"gzip UTF-8 first-member prefix",
        "compressed_byte_limit":COMPRESSED_LIMIT,"expanded_byte_limit":EXPANDED_LIMIT,
        "text_character_limit":TEXT_LIMIT,"compressed_bytes_read":0,"expanded_bytes":0,
        "text_characters":0,"first_member_complete":False,"whole_file_complete":False,
        "crc_validated":False,"stop_reason":"","issues":[]}
    output = bytearray()
    decoder = zlib.decompressobj(16 + zlib.MAX_WBITS)
    fd = open_regular(path)
    with os.fdopen(fd,"rb") as source:
        size = os.fstat(source.fileno()).st_size
        try:
            while len(output) < EXPANDED_LIMIT and info["compressed_bytes_read"] < COMPRESSED_LIMIT:
                chunk = source.read(min(CHUNK_BYTES,COMPRESSED_LIMIT-info["compressed_bytes_read"]))
                if not chunk:
                    info["stop_reason"] = "incomplete_stream"
                    info["issues"].append("GZIP_INVALID_OR_TRUNCATED")
                    break
                info["compressed_bytes_read"] += len(chunk)
                output.extend(decoder.decompress(chunk,EXPANDED_LIMIT-len(output)))
                if decoder.eof:
                    info["first_member_complete"] = info["crc_validated"] = True
                    info["whole_file_complete"] = not decoder.unused_data and info["compressed_bytes_read"] == size
                    info["stop_reason"] = "end_of_member"
                    if not info["whole_file_complete"]:
                        info["issues"].append("GZIP_TRAILING_MEMBERS_OR_DATA_NOT_INSPECTED")
                    break
            else:
                info["stop_reason"] = "expanded_limit" if len(output) >= EXPANDED_LIMIT else "compressed_limit"
        except zlib.error:
            info["stop_reason"] = "invalid_stream"
            info["issues"].append("GZIP_INVALID_OR_TRUNCATED")
    info["expanded_bytes"] = len(output)
    if nass_quick_stats and b"\0" in output:
        output = _nass_sample(output, info["first_member_complete"], info)
    text, decoded_length = _plain_text(output, info["first_member_complete"], info, "GZIP")
    info["text_truncated"] = not info["whole_file_complete"] or len(text) < decoded_length
    info["text_sha256"] = hashlib.sha256(text.encode()).hexdigest()
    return {"text":text,"inspection":info}


def zip_text(path):
    """Bounded prefix of one plain-text member of a zip, chosen by its name in the central directory.

    Only the central directory is read with zipfile, as the intake profiler already does. The member's
    bytes are then inflated here under the same limits as gzip_text, so neither a large member nor a
    stream that expands to nothing can make the read unbounded. Nothing is extracted to disk. An
    archive with more than one file keeps an issue: one member's prefix does not describe the others.
    """
    info = {"version":ZIP_VERSION,"format":"zip-text-member","method":"zip UTF-8 text-member prefix",
        "compressed_byte_limit":COMPRESSED_LIMIT,"expanded_byte_limit":EXPANDED_LIMIT,
        "text_character_limit":TEXT_LIMIT,"member_count":0,"text_member_count":0,"member_name":"",
        "member_bytes":0,"compressed_bytes_read":0,"expanded_bytes":0,"text_characters":0,
        "member_complete":False,"whole_archive_complete":False,"crc_validated":False,"stop_reason":"","issues":[]}
    output = bytearray()
    fd = open_regular(path)
    with os.fdopen(fd,"rb") as source:
        try:
            with zipfile.ZipFile(source) as archive:
                members = [m for m in archive.infolist() if not m.is_dir()]
        except (zipfile.BadZipFile, struct.error, ValueError, EOFError, OverflowError, NotImplementedError):
            info["stop_reason"] = "invalid_archive"
            info["issues"].append("ZIP_INVALID")
            members = None
        candidates = [m for m in members or [] if m.filename.lower().endswith(ZIP_TEXT_SUFFIXES)]
        info["member_count"], info["text_member_count"] = len(members or []), len(candidates)
        member = candidates[0] if candidates else None
        if members is not None and member is None:
            info["stop_reason"] = "no_plaintext_member"
            info["issues"].append("ZIP_NO_PLAINTEXT_MEMBER")
        if member is not None:
            name = "".join(c if c.isprintable() else "?" for c in member.filename)
            info["member_name"] = name if len(name) <= ZIP_NAME_LIMIT else "…"+name[-(ZIP_NAME_LIMIT-1):]
            info["member_bytes"] = member.file_size
            if len(members) > 1:
                info["issues"].append("ZIP_OTHER_MEMBERS_NOT_INSPECTED")
            source.seek(member.header_offset)
            header = source.read(30)
            # The directory name chose this member and feeds the name rules, so the local header
            # must name the same file. zipfile refuses such a member too.
            local_name = None
            if len(header) == 30 and header[:4] == b"PK\x03\x04":
                local_flags, = struct.unpack("<H",header[6:8])
                name_length, extra_length = struct.unpack("<HH",header[26:30])
                try:
                    local_name = source.read(name_length).decode("utf-8" if local_flags & 0x800 else "cp437")
                except UnicodeDecodeError:
                    pass
            if member.flag_bits & 0x1:
                info["stop_reason"] = "encrypted_member"
                info["issues"].append("ZIP_MEMBER_ENCRYPTED")
            elif member.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
                info["stop_reason"] = "unsupported_compression"
                info["issues"].append("ZIP_MEMBER_COMPRESSION_UNSUPPORTED")
            elif (local_name is None or local_name != member.orig_filename
                    or struct.unpack("<H",header[8:10])[0] != member.compress_type):
                info["stop_reason"] = "invalid_member"
                info["issues"].append("ZIP_MEMBER_INVALID_OR_TRUNCATED")
            else:
                source.seek(member.header_offset + 30 + name_length + extra_length)
                available = min(member.compress_size, COMPRESSED_LIMIT)
                stored = member.compress_type == zipfile.ZIP_STORED
                decoder = None if stored else zlib.decompressobj(-zlib.MAX_WBITS)
                try:
                    while len(output) < EXPANDED_LIMIT and info["compressed_bytes_read"] < available:
                        room = EXPANDED_LIMIT - len(output)
                        chunk = source.read(min(CHUNK_BYTES, available - info["compressed_bytes_read"], room if stored else CHUNK_BYTES))
                        if not chunk:
                            break
                        info["compressed_bytes_read"] += len(chunk)
                        output.extend(chunk if stored else decoder.decompress(chunk,room))
                        if decoder is not None and decoder.eof:
                            break
                    ended = (info["compressed_bytes_read"] == member.compress_size) if stored else decoder.eof
                    if ended:
                        info["member_complete"] = len(output) == member.file_size
                        info["crc_validated"] = info["member_complete"] and zlib.crc32(bytes(output)) == member.CRC
                        info["stop_reason"] = "end_of_member"
                        if not info["crc_validated"]:
                            info["issues"].append("ZIP_MEMBER_INVALID_OR_TRUNCATED")
                    elif len(output) >= EXPANDED_LIMIT:
                        info["stop_reason"] = "expanded_limit"
                    elif info["compressed_bytes_read"] >= COMPRESSED_LIMIT:
                        info["stop_reason"] = "compressed_limit"
                    else:
                        info["stop_reason"] = "incomplete_member"
                        info["issues"].append("ZIP_MEMBER_INVALID_OR_TRUNCATED")
                except zlib.error:
                    info["stop_reason"] = "invalid_member"
                    info["issues"].append("ZIP_MEMBER_INVALID_OR_TRUNCATED")
    info["whole_archive_complete"] = info["crc_validated"] and info["member_count"] == 1
    info["expanded_bytes"] = len(output)
    text, decoded_length = "", 0
    if info["expanded_bytes"] or info["stop_reason"] == "end_of_member":
        text, decoded_length = _plain_text(output, info["member_complete"], info, "ZIP")
    info["text_truncated"] = not info["member_complete"] or len(text) < decoded_length
    info["text_sha256"] = hashlib.sha256(text.encode()).hexdigest()
    return {"text":text,"inspection":info}
