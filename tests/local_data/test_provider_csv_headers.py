"""Regressions for the USGS historical map, GNIS and PBDB provider CSV headers."""
import io
import unittest
import zipfile

from tests.local_data.test_sql_feeds import FeedCase
from tools.local_data import sql_feed_deeptime as pbdb
from tools.local_data import sql_feed_institutions as htmc
from tools.local_data.sql_feeds import FeedError


class TopoInventoryTests(FeedCase):
    def test_current_provider_labels_load_into_existing_columns(self):
        header = htmc.HTMC_HEADER.copy()
        header[22:24] = ["datum", "projection"]
        sample = {"scan_id": 12, "westbc": -98, "eastbc": -97, "northbc": 39,
                  "southbc": 38, "datum": "NAD27", "projection": "Polyconic"}
        archive = io.BytesIO()
        with zipfile.ZipFile(archive, "w") as output:
            output.writestr("historicaltopo.csv", htmc.csv_bytes([header, [sample.get(c, "") for c in header]]))
        self.web.routes = {
            htmc.HTMC_URL: archive.getvalue(),
            htmc.TNM_BUCKET: (
                f'<Contents><Key>{htmc.HTMC_KEY}</Key><LastModified>2026-12-03</LastModified>'
                '<ETag>new</ETag><Size>1024</Size></Contents>'
            ).encode(),
        }
        self.assertEqual(htmc.historical_topo_maps(self.ctx)["kansas"], 1)
        self.assertEqual(
            self.q("SELECT scan_id, hdatum_printed, projection_printed FROM kfm_usgs_htmc_maps"),
            [(12, "NAD27", "Polyconic")],
        )


class FossilHeaderTests(unittest.TestCase):
    def test_reordered_collections_use_existing_column_names(self):
        columns = [name for name, _ in pbdb.PBDB_COLUMNS["collections"]]
        header = columns.copy()
        header.insert(header.index("geological_group"), header.pop(header.index("formation")))
        positions = pbdb.pbdb_positions(header, "collections")
        self.assertEqual([header[i] for i in positions], columns)

    def test_occurrence_subspecies_fields_leave_existing_sql_columns_in_order(self):
        columns = [name for name, _ in pbdb.PBDB_COLUMNS["occurrences"]]
        header = columns.copy()
        at = header.index("occurrence_comments")
        header[at:at] = ["subspecies_name", "subspecies_reso"]
        positions = pbdb.pbdb_positions(header, "occurrences")
        self.assertEqual([header[i] for i in positions], columns)
        for invalid in (header[:-1], [*header, "unknown_column"]):
            with self.subTest(invalid=invalid[-1]), self.assertRaisesRegex(FeedError, "PBDB_COLUMNS_CHANGED"):
                pbdb.pbdb_positions(invalid, "occurrences")

    def test_taxa_kingdom_pair_preserves_projection(self):
        names = [name for name, _ in pbdb.PBDB_COLUMNS["taxa"]]
        current = names[:2] + ["kingdom", "kingdom_no"] + names[2:]
        for header in (names, current):
            self.assertEqual([header[i] for i in pbdb.pbdb_positions(header, "taxa")], names)
        for bad in (current[:-1], names + [names[0]], current + ["kingdom"], names + ["kingdom"], current + ["other"]):
            with self.assertRaisesRegex(FeedError, "PBDB_COLUMNS_CHANGED"):
                pbdb.pbdb_positions(bad, "taxa")


class NamesHeaderTests(unittest.TestCase):
    def test_both_all_names_editions_preserve_bytes_and_sql_width(self):
        import gzip
        import tempfile
        from pathlib import Path
        from tools.local_data import sql_feed_places as places

        names = places.GNIS_ALL_NAMES_HEADER
        for extra in ([], ["citationsourceid"]):
            header = names + extra
            row = ["123"] + ["name"] * (len(names) - 1) + extra
            body = ("|".join(header) + "\r\n" + "|".join(row) + "\r\n").encode()
            self.assertEqual(places._gnis_cut(io.BytesIO(body), names, True, lambda f: f[0] == "123"), (body, 1))
            with tempfile.TemporaryDirectory() as folder:
                path = Path(folder) / "names.gz"
                path.write_bytes(gzip.compress(body))
                self.assertEqual(list(places._gnis_rows(path, names, True)), [(123, *row[1:len(names)])])
                path.write_bytes(gzip.compress(body + b"1|short\n"))
                with self.assertRaisesRegex(FeedError, "GNIS_ROW_SHAPE"):
                    list(places._gnis_rows(path, names, True))

    def test_unknown_or_displaced_fields_are_held(self):
        from tools.local_data import sql_feed_places as places
        names = places.GNIS_ALL_NAMES_HEADER
        for bad in (names[:-1], ["citationsourceid", *names], names + ["other"], names + ["citationsourceid"] * 2):
            with self.assertRaisesRegex(FeedError, "GNIS_COLUMNS_CHANGED"):
                places._gnis_cut(io.BytesIO("|".join(bad).encode()), names, True, bool)
