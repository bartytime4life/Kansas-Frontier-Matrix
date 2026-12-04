"""Resource limits, corrupt input and scope reporting for gzip and zip text samples."""
import gzip
import io
import struct
import zipfile
import tempfile
from pathlib import Path
import unittest
from unittest.mock import patch

from tools.local_data import text_sample as sample
from tools.local_data.sql_feed_nass import ALPHA, COLUMNS, FIPS


class TextSampleTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path=Path(self.temp.name)/'notes.txt.gz'

    def extract(self,content):
        self.path.write_bytes(content)
        return sample.gzip_text(self.path)

    def test_small_text_has_validated_first_member_and_exact_sample(self):
        text='Synthetic Kansas river notes.\nCafé, water, QA only.\n'
        value=self.extract(gzip.compress(text.encode()))
        self.assertEqual(value['text'],text)
        for key in ('first_member_complete','whole_file_complete','crc_validated'):
            self.assertTrue(value['inspection'][key])
        self.assertFalse(value['inspection']['text_truncated'])
        self.assertEqual(value['inspection']['issues'],[])

    def test_high_expansion_never_materializes_more_than_the_expanded_limit(self):
        value=self.extract(gzip.compress(b'water '*1_000_000))
        self.assertEqual(value['inspection']['expanded_bytes'],sample.EXPANDED_LIMIT)
        self.assertLessEqual(len(value['text']),sample.TEXT_LIMIT)
        self.assertEqual(value['inspection']['stop_reason'],'expanded_limit')
        self.assertFalse(value['inspection']['crc_validated'])
        self.assertTrue(value['inspection']['text_truncated'])

    def test_long_gzip_header_cannot_exceed_compressed_input_limit(self):
        # FNAME with no terminator in the allowed prefix produces no text.
        content=b'\x1f\x8b\x08\x08'+b'\0'*6+b'x'*(sample.COMPRESSED_LIMIT+100)
        value=self.extract(content)
        self.assertEqual(value['inspection']['compressed_bytes_read'],sample.COMPRESSED_LIMIT)
        self.assertEqual(value['inspection']['stop_reason'],'compressed_limit')
        self.assertEqual(value['text'],'')
        self.assertIn('GZIP_TEXT_EMPTY',value['inspection']['issues'])

    def test_invalid_header_truncation_and_bad_crc_are_reported(self):
        valid=gzip.compress(b'Synthetic water notes for local QA.')
        bad_crc=valid[:-8]+bytes([valid[-8]^255])+valid[-7:]
        for content in (b'not gzip',valid[:-5],bad_crc):
            with self.subTest(content=content[:10]):
                value=self.extract(content)
                self.assertIn('GZIP_INVALID_OR_TRUNCATED',value['inspection']['issues'])
                self.assertFalse(value['inspection']['crc_validated'])

    def test_concatenated_or_trailing_data_is_not_silently_treated_as_complete(self):
        first=gzip.compress(b'Visible QA water notes.')
        for tail in (gzip.compress(b'Hidden second member.'),b'trailing bytes'):
            value=self.extract(first+tail)
            self.assertEqual(value['text'],'Visible QA water notes.')
            self.assertTrue(value['inspection']['first_member_complete'])
            self.assertFalse(value['inspection']['whole_file_complete'])
            self.assertIn('GZIP_TRAILING_MEMBERS_OR_DATA_NOT_INSPECTED',value['inspection']['issues'])

    def test_binary_disguised_as_text_is_not_supplied_to_the_model(self):
        value=self.extract(gzip.compress(b'water\0\xff'*100))
        self.assertEqual(value['text'],'')
        self.assertIn('GZIP_TEXT_NOT_PLAINTEXT_UTF8',value['inspection']['issues'])

    def test_nass_tsv_normalizes_only_null_fields_and_drops_partial_row(self):
        header = "\t".join(COLUMNS).encode("ascii")
        row = [b""] * len(COLUMNS)
        row[ALPHA], row[FIPS], row[-1] = b"KS", b"20", b"\0"
        data = header + b"\n" + b"\t".join(row) + b"\n"
        self.path.write_bytes(gzip.compress(data + b"partial row beyond the prefix"))
        with patch.object(sample, "EXPANDED_LIMIT", len(data) + 11):
            value = sample.gzip_text(self.path, nass_quick_stats=True)
            generic = sample.gzip_text(self.path)
        self.assertEqual(value["text"], data.replace(b"\0", b"").decode("ascii"))
        self.assertEqual(value["inspection"]["null_fields_normalized"], 1)
        self.assertEqual(value["inspection"]["issues"], [])
        self.assertTrue(value["inspection"]["text_truncated"])
        self.assertFalse(value["inspection"]["crc_validated"])
        self.assertIn("GZIP_TEXT_NOT_PLAINTEXT_UTF8", generic["inspection"]["issues"])

    def test_nass_flag_cannot_hide_embedded_null_or_unexpected_header(self):
        header = "\t".join(COLUMNS).encode("ascii")
        row = [b""] * len(COLUMNS)
        row[ALPHA], row[FIPS], row[-1] = b"KS", b"20", b"embedded\0null"
        malformed = header + b"\n" + b"\t".join(row) + b"\n"
        for data in (malformed, b"INVALID\tHEADER\nKS\t\0\n"):
            with self.subTest(data=data[:12]):
                self.path.write_bytes(gzip.compress(data))
                value = sample.gzip_text(self.path, nass_quick_stats=True)
                self.assertEqual(value["text"], "")
                self.assertIn("GZIP_TEXT_NOT_PLAINTEXT_UTF8", value["inspection"]["issues"])

    def test_utf8_code_point_cut_at_the_output_bound_is_not_a_decode_error(self):
        with patch.object(sample,'EXPANDED_LIMIT',11):
            value=self.extract(gzip.compress(('水'*50).encode()))
        self.assertEqual(value['text'],'水'*3)
        self.assertEqual(value['inspection']['decode_replacements'],0)

    def test_symlink_is_refused(self):
        real=Path(self.temp.name)/'real.gz'
        real.write_bytes(gzip.compress(b'water notes'))
        self.path.symlink_to(real)
        with self.assertRaisesRegex(ValueError,'SYMLINK_OR_SPECIAL'):
            sample.gzip_text(self.path)


def zipped(members,compression=zipfile.ZIP_DEFLATED):
    out=io.BytesIO()
    with zipfile.ZipFile(out,'w',compression) as bundle:
        for name,body in members.items():
            bundle.writestr(name,body)
    return out.getvalue()


class ZipTextSampleTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path=Path(self.temp.name)/'wells.zip'

    def extract(self,content):
        self.path.write_bytes(content)
        return sample.zip_text(self.path)

    def test_single_text_member_is_read_whole_with_a_validated_crc(self):
        text='"KID","LEASE","FIELD"\r\n"1001","Synthetic","QA only"\r\n'
        for compression in (zipfile.ZIP_DEFLATED,zipfile.ZIP_STORED):
            with self.subTest(compression=compression):
                value=self.extract(zipped({'ks_wells.txt':text},compression))
                self.assertEqual(value['text'],text)
                inspection=value['inspection']
                self.assertEqual((inspection['member_name'],inspection['member_count'],inspection['member_bytes']),
                    ('ks_wells.txt',1,len(text)))
                for key in ('member_complete','whole_archive_complete','crc_validated'):
                    self.assertTrue(inspection[key])
                self.assertFalse(inspection['text_truncated'])
                self.assertEqual(inspection['issues'],[])

    def test_high_expansion_never_materializes_more_than_the_expanded_limit(self):
        for compression in (zipfile.ZIP_DEFLATED,zipfile.ZIP_STORED):
            with self.subTest(compression=compression):
                inspection=self.extract(zipped({'big.csv':b'water,'*1_000_000},compression))['inspection']
                self.assertEqual(inspection['expanded_bytes'],sample.EXPANDED_LIMIT)
                self.assertEqual(inspection['stop_reason'],'expanded_limit')
                self.assertLessEqual(inspection['compressed_bytes_read'],sample.COMPRESSED_LIMIT)
                self.assertFalse(inspection['crc_validated'])
                self.assertTrue(inspection['text_truncated'])
                self.assertEqual(inspection['issues'],[])

    def test_compressed_input_limit_bounds_a_stream_that_expands_to_nothing(self):
        # Empty stored deflate blocks consume input without producing output.
        stream=b'\x00\x00\x00\xff\xff'*((sample.COMPRESSED_LIMIT//5)+2000)
        local=struct.pack('<4s5H3L2H',b'PK\x03\x04',20,0,8,0,0,0,len(stream),0,9,0)+b'empty.csv'+stream
        central=struct.pack('<4s6H3L5H2L',b'PK\x01\x02',20,20,0,8,0,0,0,len(stream),0,9,0,0,0,0,0,0)+b'empty.csv'
        end=struct.pack('<4s4H2LH',b'PK\x05\x06',0,0,1,1,len(central),len(local),0)
        inspection=self.extract(local+central+end)['inspection']
        self.assertEqual(inspection['compressed_bytes_read'],sample.COMPRESSED_LIMIT)
        self.assertEqual(inspection['stop_reason'],'compressed_limit')
        self.assertEqual(inspection['expanded_bytes'],0)

    def test_other_members_are_counted_and_never_treated_as_inspected(self):
        value=self.extract(zipped({'README.md':'not a table','a.csv':'station,value\nQA,1\n','b.csv':'hidden,second\n'}))
        inspection=value['inspection']
        self.assertEqual(value['text'],'station,value\nQA,1\n')
        self.assertEqual((inspection['member_name'],inspection['member_count'],inspection['text_member_count']),('a.csv',3,2))
        self.assertTrue(inspection['crc_validated'])
        self.assertFalse(inspection['whole_archive_complete'])
        self.assertIn('ZIP_OTHER_MEMBERS_NOT_INSPECTED',inspection['issues'])

    def test_archive_without_a_plain_text_member_supplies_nothing(self):
        for members in ({'[Content_Types].xml':'<Types/>','xl/workbook.xml':'<workbook/>'},{'grid.bin':b'\0\1'},{}):
            with self.subTest(members=sorted(members)):
                value=self.extract(zipped(members))
                self.assertEqual((value['text'],value['inspection']['member_name']),('',''))
                self.assertEqual(value['inspection']['issues'],['ZIP_NO_PLAINTEXT_MEMBER'])

    def test_invalid_archive_truncated_member_and_bad_crc_are_reported(self):
        valid=zipped({'notes.txt':'Synthetic water notes for local QA. '*40})
        data_start=30+len('notes.txt')
        flipped=valid[:data_start+5]+bytes([valid[data_start+5]^255])+valid[data_start+6:]
        wrong_crc=bytearray(valid)
        at=valid.rindex(b'PK\x01\x02')+16
        wrong_crc[at]^=255
        self.assertEqual(self.extract(b'PK\x03\x04 not a zip')['inspection']['issues'],['ZIP_INVALID'])
        for content in (flipped,bytes(wrong_crc)):
            with self.subTest(content=len(content)):
                inspection=self.extract(content)['inspection']
                self.assertIn('ZIP_MEMBER_INVALID_OR_TRUNCATED',inspection['issues'])
                self.assertFalse(inspection['crc_validated'])
                self.assertFalse(inspection['whole_archive_complete'])

    def test_encrypted_and_unsupported_members_are_not_read(self):
        valid=zipped({'notes.txt':'Synthetic water notes for local QA.'})
        at=valid.rindex(b'PK\x01\x02')
        encrypted=bytearray(valid);encrypted[at+8]|=1
        self.assertEqual(self.extract(bytes(encrypted))['inspection']['issues'],['ZIP_MEMBER_ENCRYPTED'])
        value=self.extract(zipped({'notes.txt':'Synthetic water notes for local QA.'},zipfile.ZIP_BZIP2))
        self.assertEqual((value['text'],value['inspection']['issues']),('',['ZIP_MEMBER_COMPRESSION_UNSUPPORTED']))

    def test_local_header_that_disagrees_with_the_directory_is_refused(self):
        valid=bytearray(zipped({'notes.txt':'Synthetic water notes for local QA.'}))
        valid[8]=0  # local header says stored; the directory says deflated
        inspection=self.extract(bytes(valid))['inspection']
        self.assertEqual(inspection['issues'],['ZIP_MEMBER_INVALID_OR_TRUNCATED'])
        self.assertEqual(inspection['expanded_bytes'],0)

    def test_local_header_naming_another_file_is_refused_like_the_standard_reader(self):
        valid=zipped({'notes.txt':'owner,address\nSynthetic,QA only\n'})
        self.assertEqual(valid[30:39],b'notes.txt')
        utf8_name=bytes([valid[7]|0x08])  # general-purpose bit 11: the local name is UTF-8
        cases={
            'another name':valid[:30]+b'owner.txt'+valid[39:],
            'undecodable name':valid[:7]+utf8_name+valid[8:30]+b'\xff\xfeotes.tx'+valid[39:],
        }
        for label,content in cases.items():
            with self.subTest(label):
                value=self.extract(content)
                with self.assertRaises((zipfile.BadZipFile,UnicodeDecodeError)):
                    zipfile.ZipFile(self.path).read('notes.txt')
                self.assertEqual(value['text'],'')
                inspection=value['inspection']
                # The directory name is still reported; it is never trusted on its own.
                self.assertEqual(inspection['member_name'],'notes.txt')
                self.assertEqual(inspection['issues'],['ZIP_MEMBER_INVALID_OR_TRUNCATED'])
                self.assertEqual(inspection['stop_reason'],'invalid_member')
                self.assertEqual(inspection['expanded_bytes'],0)
                self.assertFalse(inspection['crc_validated'] or inspection['whole_archive_complete'])

    def test_binary_disguised_as_text_is_not_supplied_to_the_model(self):
        value=self.extract(zipped({'table.csv':b'water\0\xff'*100}))
        self.assertEqual(value['text'],'')
        self.assertIn('ZIP_TEXT_NOT_PLAINTEXT_UTF8',value['inspection']['issues'])

    def test_member_name_is_reported_as_bounded_printable_data_and_never_opened(self):
        outside=Path(self.temp.name)/'outside.csv'
        value=self.extract(zipped({'../outside.csv':'station,value\n','x'*400+'\n.txt':'a,b\n'}))
        self.assertFalse(outside.exists())
        self.assertEqual(value['inspection']['member_name'],'../outside.csv')
        value=self.extract(zipped({'x'*400+'\n\x07.txt':'a,b\n'}))
        name=value['inspection']['member_name']
        self.assertLessEqual(len(name),sample.ZIP_NAME_LIMIT)
        self.assertTrue(name.isprintable())
        self.assertEqual(value['text'],'a,b\n')

    def test_symlink_is_refused(self):
        real=Path(self.temp.name)/'real.zip'
        real.write_bytes(zipped({'notes.txt':'water notes'}))
        self.path.symlink_to(real)
        with self.assertRaisesRegex(ValueError,'SYMLINK_OR_SPECIAL'):
            sample.zip_text(self.path)


if __name__=='__main__':
    unittest.main()
