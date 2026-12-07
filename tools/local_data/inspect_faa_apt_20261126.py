#!/usr/bin/env python3
"""One fixed-product, temporary, held FAA APT inspection. Standard library only.

No KFM runtime import, database, repository mutation, extraction, publication,
installation, or source admission. The receipt is an unsigned review aid, not
an official KFM ingestion/release receipt. Never run on a production host.
"""
import argparse
import csv
import datetime as dt
import errno
import hashlib
import io
import json
import math
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import signal
import stat
import tempfile
import time
import urllib.error
import urllib.request
import zipfile
import zlib

CYCLE = '2026-11-26'
ROW_DATE = '2026/11/26'
END = '2026-12-24'
INDEX = 'https://www.faa.gov/air_traffic/flight_info/aeronav/Aero_Data/NASR_Subscription/2026-11-26/'
URL = 'https://nfdc.faa.gov/webContent/28DaySub/extra/26_Nov_2026_APT_CSV.zip'
BASE = '2ed584ca4a1f5628ec36b2fb1be5fa9de923fbe9'
REPO = 'https://github.com/bartytime4life/Kansas-Frontier-Matrix'
BASELINES = {
    'fixtures/connectors/faa/apt-headers.json': 'ac6d4a726f3ee4c110e7ceb6f99d3f9c4ee78a73',
    'connectors/faa/capture.py': '4aa92b1f1ce01d5c5a9ab5d35ead94f2002bddad',
    'connectors/faa/edition.py': '9e2099f8099351c82e1a48b5edf80570d06e96ec',
    'pipelines/domains/roads-rail-trade/faa_airports.py': 'f7906fef2cbe462fa2a5d9c675a196f54e7b644b',
    'tools/local_data/sql_feed_structures.py': 'd0c4b490715aa88121c9d2f1a4b22057e10739cb',
}
MAX_COMPRESSED = 16 * 1024 * 1024
MAX_EXPANDED = 64 * 1024 * 1024
MAX_MEMBER = 16 * 1024 * 1024
MIN_FREE = 128 * 1024 * 1024
MAX_MEMBERS = 32
MAX_RATIO = 100
DEADLINE = 60
SOCKET_TIMEOUT = 20
BLOCK = 65536
MAX_HEADER = 32768
MAX_LINE = 262144
APT_BASE_DIGEST = '5a6f818d3a354dfb983a166b964bf2dc7dc4f42b5ac5395a3345c137e7f0c02f'
COMMON = 'eff_date site_no site_type_code state_code arpt_id city country_code'
REST = {
    'APT_BASE': '''region_code ado_code state_name county_name county_assoc_state arpt_name ownership_type_code facility_use_code
        lat_deg lat_min lat_sec lat_hemis lat_decimal long_deg long_min long_sec long_hemis long_decimal survey_method_code elev
        elev_method_code mag_varn mag_hemis mag_varn_year tpa chart_name dist_city_to_airport direction_code acreage resp_artcc_id
        computer_id artcc_name fss_on_arpt_flag fss_id fss_name phone_no toll_free_no alt_fss_id alt_fss_name alt_toll_free_no
        notam_id notam_flag activation_date arpt_status far_139_type_code far_139_carrier_ser_code arff_cert_type_date nasp_code
        asp_anlys_dtrm_code cust_flag lndg_rights_flag joint_use_flag mil_lndg_flag inspect_method_code inspector_code
        last_inspection last_info_response fuel_types airframe_repair_ser_code pwr_plant_repair_ser bottled_oxy_type bulk_oxy_type
        lgt_sked bcn_lgt_sked twr_type_code seg_circle_mkr_flag bcn_lens_color lndg_fee_flag medical_use_flag arpt_psn_source
        position_src_date arpt_elev_source elevation_src_date contr_fuel_avbl trns_strg_buoy_flag trns_strg_hgr_flag trns_strg_tie_flag
        other_services wind_indcr_flag icao_id min_op_network user_fee_flag cta''',
    'APT_RWY': '''rwy_id rwy_len rwy_width surface_type_code cond treatment_code pavement_classification pcn_pcr_number
        pavement_type_code subgrade_strength_code tire_pres_code dtrm_method_code rwy_lgt_code rwy_len_source length_source_date
        gross_wt_sw gross_wt_dw gross_wt_dtw gross_wt_ddtw''',
    'APT_RWY_END': '''rwy_id rwy_end_id true_alignment ils_type right_hand_traffic_pat_flag rwy_marking_type_code rwy_marking_cond
        rwy_end_lat_deg rwy_end_lat_min rwy_end_lat_sec rwy_end_lat_hemis lat_decimal rwy_end_long_deg rwy_end_long_min
        rwy_end_long_sec rwy_end_long_hemis long_decimal rwy_end_elev thr_crossing_hgt visual_glide_path_angle displaced_thr_lat_deg
        displaced_thr_lat_min displaced_thr_lat_sec displaced_thr_lat_hemis lat_displaced_thr_decimal displaced_thr_long_deg
        displaced_thr_long_min displaced_thr_long_sec displaced_thr_long_hemis long_displaced_thr_decimal displaced_thr_elev
        displaced_thr_len tdz_elev vgsi_code rwy_visual_range_equip_code rwy_vsby_value_equip_flag apch_lgt_system_code
        rwy_end_lgts_flag cntrln_lgts_avbl_flag tdz_lgt_avbl_flag obstn_type obstn_mrkd_code far_part_77_code obstn_clnc_slope
        obstn_hgt dist_from_thr cntrln_offset cntrln_dir_code rwy_grad rwy_grad_direction rwy_end_psn_source rwy_end_psn_date
        rwy_end_elev_source rwy_end_elev_date dspl_thr_psn_source rwy_end_dspl_thr_psn_date
        dspl_thr_elev_source rwy_end_dspl_thr_elev_date tdz_elev_source rwy_end_tdz_elev_date tkof_run_avbl tkof_dist_avbl aclt_stop_dist_avbl
        lndg_dist_avbl lahso_ald rwy_end_intersect_lahso lahso_desc lahso_lat lat_lahso_decimal lahso_long long_lahso_decimal
        lahso_psn_source rwy_end_lahso_psn_date''',
    'APT_ATT': 'sked_seq_no month day hour',
    'APT_RMK': 'legacy_element_number tab_name ref_col_name element ref_col_seq_no remark',
    'APT_CON': 'title name address1 address2 title_city state zip_code zip_plus_four phone_no',
    'APT_ARS': 'rwy_id rwy_end_id arrest_device_code',
}
HEADERS = {name: (COMMON + ' ' + rest).upper().split() for name, rest in REST.items()}
# The private APT_BASE fixture is independently bound by the repository digest.

def canonical(value):
    # For ASCII header arrays, this encoding equals the RFC 8785 header encoding.
    # For receipt objects this is a local stable JSON encoding, not a KFM seal.
    return json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=False, allow_nan=False).encode('utf-8')


def sha(data):
    return hashlib.sha256(data).hexdigest()


def utcnow():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds').replace('+00:00', 'Z')


class HeldError(Exception):
    def __init__(self, code, detail=None):
        super().__init__(code)
        self.code = code
        self.detail = detail


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def baseline():
    if sha(canonical(HEADERS['APT_BASE'])) != APT_BASE_DIGEST:
        raise HeldError('BASELINE_DIGEST_MISMATCH')
    return {name: {'expected_header_columns': len(fields),
                   'expected_header_sha256': sha(canonical(fields)),
                   'expected_header': fields, 'observed_header_sha256': None,
                   'observed_header_columns': None, 'comparison': 'NOT_RUN'}
            for name, fields in HEADERS.items()}


def download(target, opener=None):
    """Single HTTPS GET. No redirects, retries, or alternate product URLs."""
    opener = opener or urllib.request.build_opener(NoRedirect())
    started = time.monotonic()
    # A hard wall deadline is enforced on POSIX (the intended isolated runner).
    if not hasattr(signal, 'setitimer'):
        raise HeldError('POSIX_HARD_DEADLINE_REQUIRED')
    def expire(*_):
        raise HeldError('CAPTURE_DEADLINE')
    old = signal.signal(signal.SIGALRM, expire)
    signal.setitimer(signal.ITIMER_REAL, DEADLINE)
    try:
        if shutil.disk_usage(target.parent).free < MIN_FREE + MAX_COMPRESSED:
            raise HeldError('DISK_RESERVE_REQUIRED')
        request = urllib.request.Request(URL, headers={'User-Agent':'KFM-Research-Capture/1','Accept-Encoding':'identity'})
        with opener.open(request, timeout=SOCKET_TIMEOUT) as response:
            if response.status != 200 or response.geturl() != URL:
                raise HeldError('UPSTREAM_NOT_ALLOWED')
            encoding = response.headers.get('Content-Encoding', 'identity').lower()
            if encoding != 'identity':
                raise HeldError('UNEXPECTED_CONTENT_ENCODING')
            raw_length = response.headers.get('Content-Length')
            if raw_length is not None and (not raw_length.isascii() or not raw_length.isdigit() or int(raw_length) > MAX_COMPRESSED):
                raise HeldError('RESPONSE_TOO_LARGE_OR_INVALID_LENGTH')
            declared = int(raw_length) if raw_length is not None else None
            if declared == 0:
                raise HeldError('EMPTY_RESPONSE')
            count, digest = 0, hashlib.sha256()
            with target.open('xb') as out:
                while True:
                    if time.monotonic() - started >= DEADLINE:
                        raise HeldError('CAPTURE_DEADLINE')
                    remaining = MAX_COMPRESSED - count
                    if remaining == 0:
                        # No sentinel byte beyond the authorized cap. If the
                        # response has no length, a full cap is inconclusive.
                        if declared != count:
                            raise HeldError('AT_CAP_WITHOUT_VERIFIABLE_LENGTH')
                        break
                    chunk = response.read(min(BLOCK, remaining))
                    if not chunk:
                        break
                    if len(chunk) > remaining:
                        raise HeldError('CAPTURE_BUDGET_EXCEEDED')
                    count += len(chunk)
                    if declared is not None and count > declared:
                        raise HeldError('CONTENT_LENGTH_MISMATCH')
                    if shutil.disk_usage(target.parent).free < MIN_FREE:
                        raise HeldError('DISK_RESERVE_REQUIRED')
                    digest.update(chunk)
                    out.write(chunk)
                if not count or (declared is not None and declared != count):
                    raise HeldError('INCOMPLETE_CAPTURE')
                out.flush()
                os.fsync(out.fileno())
            return {'url': URL, 'http_status': 200, 'retrieved_at': utcnow(),
                    'byte_length': count, 'sha256': digest.hexdigest(),
                    'content_length': declared, 'content_type': response.headers.get('Content-Type'),
                    'raw_retained': False, 'upstream_checksum_independently_verified': False}
    except urllib.error.HTTPError as exc:
        raise HeldError('UPSTREAM_HTTP_ERROR', {'http_status': exc.code}) from None
    except urllib.error.URLError as exc:
        reason = exc.reason
        # Do not serialize arbitrary provider responses, URLs or local paths.
        code = ('DNS_RESOLUTION_FAILED' if isinstance(reason, OSError) and reason.errno in (-2, -3, -5, 11001, 11002)
                else 'UPSTREAM_CONNECTION_FAILED')
        raise HeldError(code, {'errno': getattr(reason, 'errno', None)}) from None
    except TimeoutError:
        raise HeldError('CAPTURE_TIMEOUT') from None
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        signal.signal(signal.SIGALRM, old)


def inspect_csv(name, raw, expected):
    result = dict(expected)
    handle = io.BytesIO(raw)
    line = handle.readline(MAX_HEADER + 1)
    if not line or len(line) > MAX_HEADER:
        result['comparison'] = 'HEADER_INVALID'
        return result
    try:
        header = next(csv.reader([line.decode('utf-8-sig').rstrip('\r\n')], strict=True))
    except (UnicodeError, csv.Error, StopIteration):
        result['comparison'] = 'HEADER_INVALID'
        return result
    if not header or len(header) > 512 or any(not re.fullmatch(r'[A-Z][A-Z0-9_]{0,127}', x) for x in header):
        result['comparison'] = 'HEADER_INVALID'
        return result
    result['observed_header_columns'] = len(header)
    result['observed_header_sha256'] = sha(canonical(header))
    result['bom_present'] = line.startswith(b'\xef\xbb\xbf')
    # The SQL reader does not strip a BOM; the APT_BASE parser does.
    result['comparison'] = ('MATCH' if header == expected['expected_header'] and not result['bom_present']
                            else 'DRIFT')
    result['missing_expected_columns'] = [x for x in expected['expected_header'] if x not in header]
    result['additional_columns'] = [x for x in header if x not in expected['expected_header']]
    result['same_names_different_order'] = (header != expected['expected_header'] and sorted(header) == sorted(expected['expected_header']))
    if name == 'APT_BASE':
        result['private_parser_header_match'] = result['observed_header_sha256'] == APT_BASE_DIGEST
    if name == 'APT_CON':
        result['row_checks'] = 'NOT_RUN_CONTACT_ROWS_NOT_PARSED'
        return result
    if result['comparison'] != 'MATCH':
        result['row_checks'] = 'NOT_RUN_HEADER_DRIFT'
        return result
    counts = {'physical_data_lines': 0, 'well_formed': 0, 'kansas_well_formed': 0,
              'malformed_kansas': 0, 'malformed_or_unknown_state': 0,
              'well_formed_edition_mismatch': 0, 'kansas_edition_mismatch': 0,
              'overlong_lines': 0}
    # Strict physical-line structural check: KFM's SQL reader works on lines,
    # not multiline CSV records. No row values or record identifiers emitted.
    while True:
        line = handle.readline(MAX_LINE + 1)
        if not line:
            break
        counts['physical_data_lines'] += 1
        if len(line) > MAX_LINE:
            counts['overlong_lines'] += 1
            result['row_checks'] = 'INCOMPLETE_LINE_LIMIT'
            break
        try:
            fields = next(csv.reader([line.decode('utf-8').rstrip('\r\n')], strict=True))
        except (UnicodeError, csv.Error, StopIteration):
            counts['malformed_or_unknown_state'] += 1
            continue
        ks = len(fields) > 3 and fields[3] == 'KS'
        if len(fields) != len(header):
            counts['malformed_kansas' if ks else 'malformed_or_unknown_state'] += 1
            if ks and (not fields or fields[0] != ROW_DATE):
                counts['kansas_edition_mismatch'] += 1
            continue
        counts['well_formed'] += 1
        counts['kansas_well_formed'] += int(ks)
        if fields[0] != ROW_DATE:
            counts['well_formed_edition_mismatch'] += 1
            counts['kansas_edition_mismatch'] += int(ks)
    result.update(counts)
    result.setdefault('row_checks', 'AGGREGATE_INSPECTION_ONLY')
    return result


def inspect_zip(path, comparisons):
    """Check ZIP envelope and CRC of all members; never extract paths."""
    size = path.stat().st_size
    if not 0 < size <= MAX_COMPRESSED:
        raise HeldError('ARCHIVE_COMPRESSED_BUDGET')
    inventory = []
    expanded = 0
    try:
        with zipfile.ZipFile(path) as z:
            members = z.infolist()
            if not members or len(members) > MAX_MEMBERS or len({m.filename.casefold() for m in members}) != len(members):
                raise HeldError('ARCHIVE_LAYOUT_INVALID')
            for m in members:
                p = PurePosixPath(m.filename)
                mode = stat.S_IFMT(m.external_attr >> 16)
                if (p.is_absolute() or '..' in p.parts or '\\' in m.filename or ':' in m.filename
                    or not re.fullmatch(r'[A-Za-z0-9_. /-]{1,180}', m.filename)
                    or mode not in (0, stat.S_IFREG, stat.S_IFDIR) or m.flag_bits & 1
                    or m.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED)
                    or m.file_size > MAX_MEMBER or m.file_size > MAX_RATIO * max(m.compress_size, 1)):
                    raise HeldError('ARCHIVE_MEMBER_UNSAFE_OR_BUDGET')
                expanded += m.file_size
                if expanded > MAX_EXPANDED:
                    raise HeldError('ARCHIVE_EXPANDED_BUDGET')
            seen = {}
            for m in members:
                if m.is_dir():
                    continue
                for name in HEADERS:
                    if m.filename.upper().endswith(name + '.CSV'):
                        if name in seen:
                            raise HeldError('AMBIGUOUS_REQUIRED_MEMBER')
                        seen[name] = m.filename
            actual_total = 0
            for m in members:
                if m.is_dir():
                    continue
                name = next((n for n, filename in seen.items() if filename == m.filename), None)
                # Only retain bytes for schema inspection; contact rows are
                # streamed through SHA/CRC and never parsed below their header.
                collect = bytearray() if name is not None else None
                digest = hashlib.sha256()
                count = 0
                with z.open(m) as member:
                    while True:
                        chunk = member.read(BLOCK)
                        if not chunk:
                            break
                        count += len(chunk)
                        actual_total += len(chunk)
                        if count > MAX_MEMBER or count > m.file_size or actual_total > MAX_EXPANDED:
                            raise HeldError('ARCHIVE_ACTUAL_EXPANSION_BUDGET')
                        digest.update(chunk)
                        if collect is not None:
                            if name == 'APT_CON':
                                # Keep only bounded first physical line.
                                if b'\n' not in collect and len(collect) <= MAX_HEADER:
                                    need = MAX_HEADER + 1 - len(collect)
                                    collect.extend(chunk[:need].split(b'\n', 1)[0])
                                    if b'\n' in chunk[:need] and len(collect) <= MAX_HEADER:
                                        collect.extend(b'\n')
                            else:
                                collect.extend(chunk)
                if count != m.file_size:
                    raise HeldError('ARCHIVE_MEMBER_LENGTH_MISMATCH')
                inventory.append({'name': m.filename, 'compressed_bytes': m.compress_size,
                                  'expanded_bytes': count, 'sha256': digest.hexdigest(),
                                  'crc32': f'{m.CRC:08x}', 'crc_verified_by_full_read': True})
                if name is not None:
                    comparisons[name] = inspect_csv(name, bytes(collect), comparisons[name])
            for name in HEADERS:
                if name not in seen:
                    comparisons[name]['comparison'] = 'MISSING_MEMBER'
            # The held APT normalizer requires exactly this root entry; the
            # SQL loader accepts unique suffix matches. Keep the distinction.
            return {'member_count_including_directories': len(members), 'expanded_bytes_declared': expanded,
                    'expanded_bytes_verified': actual_total, 'inventory': inventory,
                    'private_normalizer_exact_apt_base_path': seen.get('APT_BASE') == 'APT_BASE.csv'}
    except (zipfile.BadZipFile, RuntimeError, NotImplementedError, EOFError, OSError, ValueError, zlib.error):
        raise HeldError('ARCHIVE_UNREADABLE_OR_CRC_FAILED') from None


def receipt(mode):
    return {'receipt_profile': 'kfm.faa-apt-inspection-attempt/draft-v1', 'attempted_at': utcnow(),
            'source_id': 'faa-nasr-apt', 'edition': CYCLE, 'valid_to_exclusive': END,
            'edition_index': INDEX, 'requested_url': URL, 'mode': mode,
            'source_publication_time': None, 'source_capture': None, 'archive_inspection': None,
            'schema_baseline': {'repository': REPO, 'commit': BASE, 'git_blob_sha1': BASELINES,
                                'apt_base_private_header_sha256': APT_BASE_DIGEST},
            'limits': {'compressed_bytes': MAX_COMPRESSED, 'expanded_bytes': MAX_EXPANDED,
                       'member_bytes': MAX_MEMBER, 'member_count': MAX_MEMBERS,
                       'member_expansion_ratio': MAX_RATIO, 'minimum_free_bytes': MIN_FREE,
                       'wall_deadline_seconds': DEADLINE, 'socket_timeout_seconds': SOCKET_TIMEOUT},
            'schema_comparison': baseline(), 'source_admission_authorized': False,
            'release_state': 'HELD', 'publication_authorized': False,
            'rights_state': 'REVIEW_REQUIRED', 'sql_ingestion': 'NOT_RUN',
            'repository_modified': False, 'pin_replaced': False,
            'signature': None, 'raw_archive_retained': False,
            'contact_values_exported': False, 'limitations': [
                'Unsigned inspection record, not KFM capture adapter output or a release receipt.',
                'No source authenticity beyond exact HTTPS origin/transport if capture succeeds; no FAA-signed digest established.',
                'APT_CON header/CRC only; its row dates and widths are not checked.',
                'Aggregate row checks are conservative physical-line checks, not actual KFM SQL or normalizer execution.',
                'No geometry, runway topology, database, source admission or publication validation.',
            ]}


def run_capture():
    result = receipt('EXACT_FAA_GET')
    try:
        with tempfile.TemporaryDirectory(prefix='kfm-faa-apt-held-') as root:
            path = Path(root) / 'apt.zip'
            result['source_capture'] = download(path)
            result['archive_inspection'] = inspect_zip(path, result['schema_comparison'])
        result['attempt_status'] = 'INSPECTED_HELD'
    except HeldError as exc:
        result['attempt_status'] = 'BLOCKED'
        result['reason_code'] = exc.code
        if exc.detail is not None:
            result['error_detail'] = exc.detail
    result['completed_at'] = utcnow()
    result['inspection_receipt_sha256'] = sha(canonical(result))
    return result


def self_test():
    import unittest
    from unittest.mock import patch
    class Tests(unittest.TestCase):
        def build(self, path, change=None, extra=None):
            with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as z:
                for name, header in HEADERS.items():
                    row = [''] * len(header)
                    row[0], row[3] = ROW_DATE, 'KS'
                    if name == 'APT_CON':
                        row[-1] = 'SYNTHETIC_CONTACT_DO_NOT_EXPORT'
                    h = list(header)
                    if change:
                        h, row = change(name, h, row)
                    out = io.StringIO(newline='')
                    csv.writer(out).writerows([h, row])
                    z.writestr(name+'.csv', out.getvalue())
                if extra:
                    z.writestr(*extra)
        def test_baseline(self):
            self.assertEqual(len(HEADERS['APT_BASE']), 90)
            self.assertEqual(sha(canonical(HEADERS['APT_BASE'])), APT_BASE_DIGEST)
        def test_all_headers_crc_and_contact_boundary(self):
            with tempfile.TemporaryDirectory() as d:
                p=Path(d)/'fixture.zip'; self.build(p); c=baseline(); a=inspect_zip(p,c)
                self.assertEqual(len(a['inventory']),7)
                self.assertTrue(all(x['crc_verified_by_full_read'] for x in a['inventory']))
                self.assertTrue(all(x['comparison']=='MATCH' for x in c.values()))
                self.assertEqual(c['APT_BASE']['kansas_well_formed'],1)
                self.assertEqual(c['APT_CON']['row_checks'],'NOT_RUN_CONTACT_ROWS_NOT_PARSED')
                self.assertNotIn('SYNTHETIC_CONTACT_DO_NOT_EXPORT',json.dumps(c))
        def test_decoder_failure_emits_blocked_receipt(self):
            def synthetic_download(path):
                self.build(path)
                return {'sha256': sha(path.read_bytes()), 'raw_retained': False}
            with patch(__name__+'.download', side_effect=synthetic_download), \
                 patch.object(zipfile.ZipExtFile, 'read', side_effect=zlib.error('SYNTHETIC_PRIVATE_DETAIL')):
                result = run_capture()
                output = io.StringIO()
                with patch('sys.argv', ['inspect', '--capture']), patch('sys.stdout', output):
                    self.assertEqual(main(), 1)
            for blocked in (result, json.loads(output.getvalue())):
                self.assertEqual(blocked['attempt_status'], 'BLOCKED')
                self.assertEqual(blocked['reason_code'], 'ARCHIVE_UNREADABLE_OR_CRC_FAILED')
                self.assertIsNotNone(blocked['source_capture'])
                self.assertIsNone(blocked['archive_inspection'])
                self.assertEqual(blocked['release_state'], 'HELD')
                self.assertFalse(blocked['source_admission_authorized'])
                self.assertFalse(blocked['publication_authorized'])
                self.assertNotIn('SYNTHETIC_PRIVATE_DETAIL', json.dumps(blocked))
                digest = blocked.pop('inspection_receipt_sha256')
                self.assertEqual(digest, sha(canonical(blocked)))
        def test_reordered_header(self):
            with tempfile.TemporaryDirectory() as d:
                p=Path(d)/'fixture.zip'; self.build(p,lambda n,h,r:(list(reversed(h)),r) if n=='APT_BASE' else (h,r)); c=baseline();inspect_zip(p,c)
                self.assertEqual(c['APT_BASE']['comparison'],'DRIFT');self.assertTrue(c['APT_BASE']['same_names_different_order'])
        def test_wrong_row_date(self):
            with tempfile.TemporaryDirectory() as d:
                p=Path(d)/'fixture.zip';self.build(p,lambda n,h,r:(h,['2026/10/29']+r[1:]) if n=='APT_RWY' else (h,r));c=baseline();inspect_zip(p,c)
                self.assertEqual(c['APT_RWY']['kansas_edition_mismatch'],1)
        def test_unsafe_member(self):
            with tempfile.TemporaryDirectory() as d:
                p=Path(d)/'fixture.zip';self.build(p,extra=('../outside','x'))
                with self.assertRaisesRegex(HeldError,'ARCHIVE_MEMBER_UNSAFE'):inspect_zip(p,baseline())
                self.assertFalse((Path(d).parent/'outside').exists())
        def test_compressed_budget(self):
            with tempfile.TemporaryDirectory() as d:
                p=Path(d)/'fixture.zip';self.build(p)
                with patch(__name__+'.MAX_COMPRESSED',32):
                    with self.assertRaisesRegex(HeldError,'ARCHIVE_COMPRESSED_BUDGET'):inspect_zip(p,baseline())
        def test_expanded_budget(self):
            with tempfile.TemporaryDirectory() as d:
                p=Path(d)/'fixture.zip';self.build(p)
                with patch(__name__+'.MAX_EXPANDED',100):
                    with self.assertRaisesRegex(HeldError,'ARCHIVE_EXPANDED_BUDGET'):inspect_zip(p,baseline())
        def test_ambiguous_member(self):
            with tempfile.TemporaryDirectory() as d:
                p=Path(d)/'fixture.zip';self.build(p,extra=('nested/APT_BASE.csv','x'))
                with self.assertRaisesRegex(HeldError,'AMBIGUOUS_REQUIRED_MEMBER'):inspect_zip(p,baseline())
        def test_missing_member(self):
            with tempfile.TemporaryDirectory() as d:
                p=Path(d)/'fixture.zip'
                with zipfile.ZipFile(p,'w') as z:z.writestr('note.txt','synthetic')
                c=baseline();inspect_zip(p,c);self.assertEqual(c['APT_BASE']['comparison'],'MISSING_MEMBER')
        def test_predeclared_oversize_denied_before_write(self):
            class Response(io.BytesIO):
                status=200;headers={'Content-Length':str(MAX_COMPRESSED+1)}
                def geturl(self):return URL
                def read(self,*a):raise AssertionError('payload read not allowed')
            class Opener:
                def open(self,*a,**kw):return Response()
            with tempfile.TemporaryDirectory() as d:
                p=Path(d)/'fixture.zip'
                with self.assertRaisesRegex(HeldError,'RESPONSE_TOO_LARGE'):download(p,Opener())
                self.assertFalse(p.exists())
    result=unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(Tests))
    return 0 if result.wasSuccessful() else 1


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    g=parser.add_mutually_exclusive_group(required=True)
    g.add_argument('--capture',action='store_true',help='One exact FAA HTTPS GET, then offline inspection in a private temporary directory')
    g.add_argument('--self-test',action='store_true',help='Synthetic in-process tests; no network')
    g.add_argument('--baseline',action='store_true',help='Print the seven expected header comparisons; no network')
    args=parser.parse_args()
    if args.self_test:return self_test()
    if args.baseline:
        print(json.dumps(baseline(),indent=2,sort_keys=True));return 0
    result=run_capture()
    print(json.dumps(result,indent=2,sort_keys=True))
    return 0 if result['attempt_status']=='INSPECTED_HELD' else 1

if __name__=='__main__':
    os.umask(0o077)
    raise SystemExit(main())
