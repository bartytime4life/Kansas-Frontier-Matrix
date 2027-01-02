"""The post-offices feed while Harvard Dataverse refuses requests."""
import csv
from datetime import datetime, timezone
import io
import json

from tests.local_data.test_sql_feeds import FeedCase
from tools.local_data import sql_feed_places as places
from tools.local_data import sql_feeds as core

AUTHORS_HEADER = ["GNIS.MatchScore" if h == "GNIS.Dist" else h for h in places.POST_OFFICES_HEADER]


def office(number: int, state="KS", **changes) -> dict:
    return {**dict.fromkeys(places.POST_OFFICES_HEADER, ""), "Name": f"TOWN {number}", "State": state, "County1": "RENO", "Established": "1871",
            "ID": str(number), "Duration": "12.5", "GNIS.Dist": "0", "Latitude": "39", "Longitude": "-98.25", **changes}


def table(header, rows) -> bytes:
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(header)
    for row in rows:
        writer.writerow([row.get(h, "0.9") for h in header])
    return out.getvalue().encode()


class PostOfficesRefusedTests(FeedCase):
    def setUp(self):
        super().setUp()
        self.rows = [office(1), office(2), office(3, state="NE")]
        answer = {"data": {"latestVersion": {"versionNumber": 1, "versionMinorNumber": 0, "publicationDate": "2021-03-31",
                                             "license": {"name": "CC0 1.0"},
                                             "files": [{"dataFile": {"id": 7, "filename": places.POST_OFFICES_FILE, "checksum": {"type": "SHA-1", "value": "abc"}}}]}}}
        self.good = {places.DATAVERSE + "datasets": json.dumps(answer).encode(), places.DATAVERSE + "access": table(places.POST_OFFICES_HEADER, self.rows)}
        self.load(self.good)
        self.assertEqual(self.q("SELECT count(*) FROM kfm_blevins_post_offices"), [(2,)])

    def load(self, routes, day=None):
        def download(ctx, url, dest, **kw):
            fetched = self.web(url, limit=kw.get("limit"))
            dest.write_bytes(fetched.body)
            return fetched
        self.web.routes, self.web.calls = routes, []
        if day:
            self.ctx.now = lambda: datetime(2026, 12, day, 15, 0, tzinfo=timezone.utc)
        original, core.download = core.download, download
        try:
            return places.post_offices(self.ctx)
        finally:
            core.download = original

    def refused(self, authors=None, code=429):
        def refuse(url):
            raise core.FeedError(f"HTTP_{code} {url}")
        return {places.DATAVERSE: refuse, **({places.POST_OFFICES_AUTHORS: authors} if authors else {})}

    def state(self):
        return json.loads(self.q("SELECT state_json FROM kfm_feed_state WHERE feed='post-offices'")[0][0])

    def test_the_authors_copy_confirms_the_loaded_rows_and_dataverse_is_asked_weekly(self):
        same = table(AUTHORS_HEADER, self.rows[::-1])
        for code, day in ((429, 2), (403, 9)):
            result = self.load(self.refused(same, code), day)
            self.assertEqual((result["state"], result["confirmed_by"]), ("unchanged", places.POST_OFFICES_AUTHORS))
            self.assertEqual(self.load(self.refused(same), day + 6)["state"], "not_due")
            self.assertEqual(self.web.calls, [])
        self.assertEqual(self.load(self.good, 16)["state"], "unchanged")
        self.assertNotIn("refused", self.state())
        self.assertEqual(self.load(self.good, 30)["state"], "not_due")

    def test_a_copy_that_differs_or_cannot_be_read_fails_and_then_waits_a_week(self):
        changed = table(AUTHORS_HEADER, [office(1), office(2, Name="OTHER")])
        for first, authors in ((2, changed), (9, None), (16, table(["Name", "State"], self.rows))):
            with self.assertRaisesRegex(core.FeedError, "POST_OFFICES_RATE_LIMITED https"):
                self.load(self.refused(authors), first)
            with self.assertRaisesRegex(core.FeedError, "POST_OFFICES_RATE_LIMITED refused on"):
                self.load(self.refused(authors), first + 1)
            self.assertEqual(self.web.calls, [])   # no request at all in between
        self.assertEqual(self.state()["checked"], "2026-11-04")
        self.assertEqual(self.q("SELECT count(*) FROM kfm_blevins_post_offices"), [(2,)])

    def test_another_fault_is_not_taken_for_a_refusal(self):
        with self.assertRaisesRegex(core.FeedError, "HTTP_500"):
            self.load(self.refused(code=500), 2)
        self.assertNotIn("refused", self.state())
