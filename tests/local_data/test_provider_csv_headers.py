"""Regressions for the USGS historical map and PBDB provider CSV headers."""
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
