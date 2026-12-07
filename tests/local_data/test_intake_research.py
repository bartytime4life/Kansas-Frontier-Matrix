"""Check the county comparison's date support, joins and access boundary."""
from calendar import monthrange
from datetime import date, timedelta
from pathlib import Path
import sqlite3
from statistics import NormalDist
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch
from urllib.parse import urlsplit

from tools.local_data.intake_studio import research
from tools.local_data.intake_studio.workspace import page


class ResearchTests(unittest.TestCase):
    def test_surface_samples_preserve_qualified_rows_and_only_pair_exact_dates(self):
        columns = """file_id row_number activity_start_date activity_start_time activity_start_time_zone
                    activity_activity_identifier result_measure_identifier usgs_pcode result_characteristic
                    result_measure_unit result_method_speciation result_sample_fraction result_analytical_method_identifier_context
                    result_analytical_method_identifier result_measure result_measure_status_identifier
                    result_measure_qualifier_code result_result_detection_condition detection_limit_type_a
                    detection_limit_measure_a detection_limit_measure_unit_a detection_limit_type_b
                    detection_limit_measure_b detection_limit_measure_unit_b result_measure_type location_identifier
                    activity_media activity_media_subdivision activity_type_code""".split()
        with sqlite3.connect(":memory:") as db:
            db.executescript("""
                CREATE TABLE kfm_sql_sources(file_id,source_id,state);
                INSERT INTO kfm_sql_sources VALUES(1,'usgs-samples-results','complete'),
                    (2,'usgs-samples-results','superseded'),(3,'wqp-results','complete');
            """)
            db.execute("CREATE TABLE kfm_usgs_samples_results (" + ",".join(columns) + ")")
            def sample(row_number, **changes):
                data = dict(file_id=1,row_number=row_number,activity_start_date="2026-01-02",
                            activity_start_time="11:15",activity_start_time_zone="CST",
                            activity_activity_identifier=f"activity-{row_number}",result_measure_identifier=f"result-{row_number}",
                            usgs_pcode="00618",result_characteristic="Nitrate",result_measure_unit="mg/L",
                            result_method_speciation="as N",result_sample_fraction="Filtered field and/or lab",
                            result_analytical_method_identifier_context="USDOI/USGS",result_analytical_method_identifier="METHOD",
                            result_measure="1.2",result_measure_status_identifier="Accepted",result_measure_type="Actual",
                            location_identifier="USGS-01234567",activity_media="Water",activity_media_subdivision="Surface water",
                            activity_type_code="Sample-Routine")
                data.update(changes)
                return [data.get(name) for name in columns]
            db.executemany("INSERT INTO kfm_usgs_samples_results VALUES(" + ",".join("?" for _ in columns) + ")", [
                sample(1),
                sample(2,result_measure=None,result_measure_unit=None,result_result_detection_condition="Not Detected",
                       detection_limit_type_a="Reporting limit",detection_limit_measure_a="0.02",detection_limit_measure_unit_a="mg/L"),
                sample(3,activity_start_date="2026-01-03"),
                sample(4,result_sample_fraction="Unfiltered",result_measure_qualifier_code="Estimated"),
                sample(5,location_identifier="USGS-01234568"),
                sample(6,activity_media_subdivision="Groundwater"),
                sample(7,activity_type_code="Quality Control Sample-Concurrent Replicate"),
                sample(8,file_id=2), sample(9,file_id=3),
            ])
            reported_flow = {"date":"2026-01-02","valueCfs":40,"approval":"Approved","fileId":200}
            groups, sample_files, flow_files = research.surface_samples(db, {"site":"01234567"}, 2026,
                                                                       {"2026-01-02":reported_flow})
        self.assertEqual((sample_files, flow_files), ({1}, {200}))
        self.assertEqual(len(groups), 2)
        standard = groups[0]["rows"]
        self.assertEqual([row["rowNumber"] for row in standard], [1, 2, 3])
        self.assertEqual((standard[0]["value"], standard[0]["flow"]), (1.2, reported_flow))
        self.assertEqual((standard[1]["value"], standard[1]["detection"]), (None, "Not Detected"))
        self.assertEqual(standard[1]["detectionLimits"][0]["value"], "0.02")
        self.assertIsNone(standard[2]["flow"])
        self.assertIsNone(groups[1]["rows"][0]["value"])

    def test_gauge_months_compare_complete_calendar_months_and_keep_coverage(self):
        current = {(2026, 1): {i: {"valueCfs": float(i), "approval": "Approved" if i < 30 else "Provisional",
                                "qualifier": "ESTIMATED" if i == 2 else None} for i in range(1, 32)},
                   (2026, 2): {1: {"valueCfs": 10, "approval": "Provisional", "qualifier": None}}}
        reference = {(1991, 1): {i: {"valueCfs": 2} for i in range(1, 32)},
                     (1992, 1): {i: {"valueCfs": 6} for i in range(1, 32)},
                     (1993, 1): {i: {"valueCfs": 1000} for i in range(1, 31)}}
        months = research.gauge_months(current, reference, 2026)
        january, february = months[:2]
        self.assertEqual((january["medianCfs"], january["highestDailyMeanCfs"], january["provisionalDays"], january["qualifiedDays"]),
                         (16, 31, 2, 1))
        self.assertEqual(january["referenceCfs"], 4)
        self.assertEqual([row["year"] for row in january["referenceYears"]], [1991, 1992])
        self.assertIsNone(february["medianCfs"])
        self.assertIsNone(february["highestDailyMeanCfs"])
        self.assertEqual((february["days"], february["calendarDays"], february["provisionalDays"]), (1, 28, 1))

    def test_flow_conditions_rank_complete_months_among_enough_reference_years(self):
        reference = list(range(1, 21))
        cases = {0.5: (0.0, "Much below normal"), 2: (7.5, "Much below normal"), 2.5: (10.0, "Below normal"),
                 5: (22.5, "Below normal"), 5.5: (25.0, "Normal"), 15.5: (75.0, "Normal"), 16: (77.5, "Above normal"),
                 18.5: (90.0, "Above normal"), 19: (92.5, "Much above normal"), 30: (100.0, "Much above normal")}
        for value, expected in cases.items():
            self.assertEqual(research.flow_standing(value, reference), expected, value)
        # Whole-number bands: 24.5 rounds into Normal, 75.5 into Above normal.
        self.assertEqual(research.flow_standing(49.5, list(range(1, 101)) * 2)[1], "Normal")
        self.assertEqual(research.flow_standing(151.5, list(range(1, 201)))[1], "Above normal")
        self.assertEqual(research.flow_standing(5, reference[:9]), (None, None))
        self.assertEqual(research.flow_standing(None, reference), (None, None))
        current = {(2026, 1): {day: {"valueCfs": 50.0, "approval": "Approved", "qualifier": None} for day in range(1, 32)},
                   (2026, 2): {day: {"valueCfs": 50.0, "approval": "Approved", "qualifier": None} for day in range(1, 28)}}
        history = {(year, month): {day: {"valueCfs": float(year - 1990)} for day in range(1, monthrange(year, month)[1] + 1)}
                   for year in range(1991, 2021) for month in (1, 2)}
        january, february, march = research.gauge_months(current, history, 2026)[:3]
        self.assertEqual((january["percentile"], january["flowClass"]), (100.0, "Much above normal"))
        self.assertEqual((february["medianCfs"], february["percentile"], february["flowClass"]), (None, None, None))
        self.assertEqual((march["percentile"], march["flowClass"]), (None, None))

    def test_flow_across_years_uses_complete_calendar_years_and_approved_reference_means(self):
        def year_of(year, value, approval="Approved", skip=None):
            return {(year, month): {day: {"valueCfs": value, "approval": approval, "qualifier": None}
                                    for day in range(1, monthrange(year, month)[1] + 1) if (month, day) != skip}
                    for month in range(1, 13)}
        history = {}
        for year in range(1991, 2021):
            history.update(year_of(year, float(year - 1990), skip=(2, 29) if year == 2020 else None))
        observed = {**year_of(2023, 15.0), **year_of(2024, 100.0, "Provisional"), **year_of(2025, 2.0, skip=(7, 4))}
        observed[2025, 1][1]["approval"] = "Provisional"
        years, reference = research.gauge_years(observed, history, 2023, 2026)
        # 2020 misses Feb 29, so 29 complete reference years remain; their median annual mean is 15.
        self.assertEqual(reference, {"medianAnnualMeanCfs": 15.0, "medianLowFlowCfs": 15.0, "zeroFlowYears": 0, "years": 29})
        by_year = {entry["year"]: entry for entry in years}
        self.assertEqual((by_year[2023]["meanCfs"], by_year[2023]["percentOfReference"], by_year[2023]["flowClass"]),
                         (15.0, 100.0, "Normal"))
        self.assertEqual((by_year[2024]["calendarDays"], by_year[2024]["provisionalDays"], by_year[2024]["flowClass"]),
                         (366, 366, "Much above normal"))
        self.assertEqual((by_year[2025]["days"], by_year[2025]["meanCfs"], by_year[2025]["percentile"], by_year[2025]["flowClass"]),
                         (364, None, None, None))
        self.assertEqual((by_year[2026]["days"], by_year[2026]["meanCfs"]), (0, None))
        sparse = {key: value for key, value in history.items() if key[0] < 2000}
        years, reference = research.gauge_years(observed, sparse, 2023, 2023)
        self.assertEqual((reference["years"], years[0]["percentOfReference"], years[0]["flowClass"]), (9, 300.0, None))
        _, empty = research.gauge_years(observed, {}, 2023, 2023)
        self.assertEqual(empty, {"medianAnnualMeanCfs": None, "medianLowFlowCfs": None, "zeroFlowYears": 0, "years": 0})
        request = SimpleNamespace(guard=Mock(return_value=True), respond=Mock())
        store = SimpleNamespace(kfm_root=Path("/missing"), check_volume=Mock())
        series = "a" * 32
        with patch.object(research, "snapshot", return_value=()), \
                patch.object(research, "river_history", return_value={"schema": "kfm.river-history/v1"}) as history_route:
            research.clear_cache()
            self.addCleanup(research.clear_cache)
            for query in (f"fips=20045&year=2025&series={series}", "fips=20045&year=2025&series=nothex",
                          f"fips=20045&year=2025"):
                research.dispatch(request, "GET", store, urlsplit("/api/workspace/research/river-history?" + query))
        history_route.assert_called_once_with(Path("/missing"), "20045", 2025, series)
        self.assertEqual([call.args[0] for call in request.respond.call_args_list], [200, 404, 404])

    def test_low_flow_is_the_lowest_7_day_mean_inside_a_complete_year(self):
        def year_of(year, flow):
            return {(year, month): {day: {"valueCfs": flow(date(year, month, day)), "approval": "Approved", "qualifier": None}
                                    for day in range(1, monthrange(year, month)[1] + 1)} for month in range(1, 13)}
        # Each reference year dips to (year - 1990) for one week in August; 1991 also has two dry days.
        history = {}
        for year in range(1991, 2021):
            low = float(year - 1990)
            history.update(year_of(year, lambda day, low=low: low if date(day.year, 8, 1) <= day <= date(day.year, 8, 7) else 100.0))
        history[1991, 8][3]["valueCfs"] = history[1991, 8][4]["valueCfs"] = 0.0
        dry = date(2024, 7, 10)
        observed = {**year_of(2024, lambda day: 0.0 if dry <= day < dry + timedelta(days=7) else 50.0),
                    # Equal weekly lows in March and October keep the first date; a 3-day dip at year end does not count alone.
                    **year_of(2025, lambda day: 20.0 if day.month in (3, 10) and day.day <= 7 else 40.0 if day.month == 12 and day.day >= 29 else 60.0)}
        years, reference = research.gauge_years(observed, history, 2024, 2025)
        self.assertEqual((reference["medianLowFlowCfs"], reference["zeroFlowYears"]), (15.5, 1))
        dry_year, steady = years
        self.assertEqual((dry_year["lowFlowCfs"], dry_year["lowFlowEnds"], dry_year["zeroDays"]), (0.0, "2024-07-16", 7))
        self.assertEqual((dry_year["lowFlowPercentOfReference"], dry_year["lowFlowPercentile"], dry_year["lowFlowClass"]),
                         (0.0, 0.0, "Much below normal"))
        self.assertEqual((steady["lowFlowCfs"], steady["lowFlowEnds"], steady["zeroDays"]), (20.0, "2025-03-07", 0))
        # 1991's week averages 5/7 ft³/s, so 20 sits above 19 of the 30 reference lows.
        self.assertEqual((steady["lowFlowPercentile"], steady["lowFlowClass"]), (65.0, "Normal"))
        # Fractional flows before a dry week must not leave float drift behind as a negative zero.
        drift = year_of(2023, lambda day: 0.0 if date(2023, 9, 1) <= day <= date(2023, 9, 7) else day.toordinal() % 97 / 7 + 0.1)
        drift_year = research.gauge_years(drift, history, 2023, 2023)[0][0]
        self.assertEqual((repr(drift_year["lowFlowCfs"]), drift_year["lowFlowEnds"]), ("0.0", "2023-09-07"))
        partial = research.gauge_years({(2024, 1): observed[2024, 1]}, history, 2024, 2024)[0][0]
        self.assertEqual((partial["lowFlowCfs"], partial["lowFlowEnds"], partial["zeroDays"], partial["lowFlowClass"]),
                         (None, None, None, None))

    def test_spearman_uses_average_ranks_and_pairs_complete_years_only(self):
        self.assertEqual(research.ranks([3, 1, 3, 2, 3]), [4.0, 1.0, 4.0, 2.0, 4.0])
        # Ranks of x: 1..10; y reverses two neighbours, so d² sums to 2 and ρ = 1 - 6·2/(10·99).
        pairs = [(2000 + i, i, [0, 1, 2, 3, 4, 6, 5, 7, 8, 9][i]) for i in range(10)]
        trend, note = research.spearman(pairs)
        self.assertEqual((trend["years"], trend["first"], trend["last"], trend["rho"]), (10, 2000, 2009, round(1 - 12 / 990, 3)))
        z = (1 - 12 / 990) * 3
        self.assertAlmostEqual(trend["p"], round(2 * (1 - NormalDist().cdf(z)), 4), places=4)
        self.assertIsNone(note)
        self.assertEqual(research.spearman(pairs[:9]), (None, "Needs 10 paired years; 9 years pair."))
        self.assertEqual(research.spearman([(2000 + i, 1, i) for i in range(10)])[1],
                         "One of the series does not vary across the paired years.")
        research.clear_cache()
        self.addCleanup(research.clear_cache)
        river = {"county": {"fips": "20045", "name": "Douglas"}, "gauge": {"site": "06891000", "series": "a" * 32},
                 "years": [{"year": year, "meanCfs": None if year == 2003 else float(year), "percentOfReference": 100.0,
                            "flowClass": "Normal", "lowFlowCfs": None if year == 2003 else float(3000 - year),
                            "lowFlowClass": None} for year in range(2000, 2014)]}
        rain = {"years": [{"year": year, "complete": year != 2005, "percentOfNormal": float(year - 1990)} for year in range(2000, 2014)],
                "sources": [{"fileId": 9}]}
        weeks = [(1, day.strftime("%Y%m%d"), float(day.year - 1990)) for day in
                 (date(2000, 1, 4) + timedelta(weeks=n) for n in range(52 * 14 + 3)) if day.year < 2014 and day.year != 2007]
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.archive(root, """
                CREATE TABLE kfm_sql_sources(file_id,source_id,state,source_path,sha256,source_url,receipt_json);
                INSERT INTO kfm_sql_sources VALUES (1,'usdm-county-statistics','complete','legacy/usdm.csv','u1','https://droughtmonitor.unl.edu/x','{}');
                CREATE TABLE kfm_usdm_county_stats(file_id,map_date,d2,fips,measure,statistic_format_id);
            """)
            with sqlite3.connect(root / research.OBS) as db:
                db.executemany("INSERT INTO kfm_usdm_county_stats VALUES(?,?,?,'20045','area_percent',1)", weeks)
            with patch.object(research, "river_history", return_value=river) as history, \
                    patch.object(research, "precipitation_history", return_value=rain):
                climate = research.river_climate(root, "20045", 2012, "a" * 32)
                again = research.river_climate(root, "20045", 2012, "a" * 32)
        history.assert_called_once_with(root, "20045", 2012, "a" * 32)
        by_year = {entry["year"]: entry for entry in climate["years"]}
        self.assertEqual((by_year[2005]["precipPercent"], by_year[2007]["drought"], by_year[2008]["drought"]), (None, None, 18.0))
        # 2003 has no complete flow year, 2005 no complete precipitation year and 2007 no drought maps.
        self.assertEqual((climate["rainFlow"]["years"], climate["rainFlow"]["rho"]), (12, 1.0))
        self.assertEqual((climate["droughtLowFlow"]["years"], climate["droughtLowFlow"]["rho"]), (12, -1.0))
        self.assertEqual(climate["sources"]["precipitation"], [{"fileId": 9}])
        self.assertEqual({row["fileId"] for row in climate["sources"]["drought"]}, {1})
        self.assertEqual(again["years"], climate["years"])

    def test_peaks_rank_water_years_with_shared_ties_and_name_conflicts(self):
        with sqlite3.connect(":memory:") as db:
            db.executescript("""
                CREATE TABLE kfm_sql_sources(file_id,source_id,state);
                INSERT INTO kfm_sql_sources VALUES (1,'usgs-peaks','complete'),(2,'usgs-peaks','superseded'),(3,'usgs-daily-record','complete');
                CREATE TABLE kfm_usgs_peaks(file_id,monitoring_location_id,parameter_code,value,unit_of_measure,time,water_year,qualifier);
                INSERT INTO kfm_usgs_peaks VALUES
                    (1,'USGS-06891000','00060','500','ft^3/s','2001-05-01',2001,NULL),
                    (1,'USGS-06891000','00060','900','ft^3/s','2002-06-01',2002,'2,6'),
                    (1,'USGS-06891000','00060','500','ft^3/s','2003-04-02',2003,'7'),
                    (1,'USGS-06891000','00060','500','ft^3/s','2003-04-01',2003,'7'),
                    (1,'USGS-06891000','00060','100','ft^3/s','2004-03-01',2004,'Estimated at the bridge'),
                    (1,'USGS-06891000','00060','300','ft^3/s','2005-03-01',2005,NULL),
                    (1,'USGS-06891000','00060','301','ft^3/s','2005-03-02',2005,NULL),
                    (2,'USGS-06891000','00060','99999','ft^3/s','2006-03-01',2006,NULL),
                    (3,'USGS-06891000','00060','99999','ft^3/s','2007-03-01',2007,NULL),
                    (1,'USGS-06891000','00065','99999','ft','2008-03-01',2008,NULL),
                    (1,'USGS-06891000','00060','99999','m^3/s','2009-03-01',2009,NULL),
                    (1,'USGS-11111111','00060','99999','ft^3/s','2010-03-01',2010,NULL),
                    (1,'USGS-06891000','00060','not a number','ft^3/s','2011-03-01',2011,NULL),
                    (1,'USGS-06891000','00060','-5','ft^3/s','2012-03-01',2012,NULL),
                    (1,'USGS-06891000','00060','800','ft^3/s','2013-03-01','2013',NULL);
            """)
            peaks, conflicts, files = research.gauge_peaks(db, "06891000")
        by_year = {row["waterYear"]: row for row in peaks}
        self.assertEqual(sorted(by_year), [2001, 2002, 2003, 2004, 2013])
        self.assertEqual((conflicts, files), ([2005], {1}))
        # Five peaks: the two tied 500s share rank 3, so the next is 5. A water year stored as text still reads.
        self.assertEqual([by_year[year]["rank"] for year in (2001, 2002, 2003, 2004, 2013)], [3, 1, 3, 5, 2])
        self.assertEqual((by_year[2002]["returnIntervalYears"], by_year[2002]["exceedancePercent"]), (6.0, 16.7))
        self.assertEqual((by_year[2001]["returnIntervalYears"], by_year[2004]["returnIntervalYears"]), (2.0, 1.2))
        self.assertEqual((by_year[2002]["qualifierMeaning"], by_year[2002]["regulated"], by_year[2002]["historic"]),
                         ("estimate; affected by regulation or diversion", True, False))
        self.assertEqual((by_year[2003]["date"], by_year[2003]["historic"]), ("2003-04-01", True))
        # Free text is not read as codes.
        self.assertEqual((by_year[2004]["qualifierMeaning"], by_year[2004]["regulated"]), ("Estimated at the bridge", False))
        self.assertEqual(research.peak_codes("Bd, 7"), ["Bd", "7"])
        self.assertIsNone(research.peak_codes("6 and more"))
        gauge = {"site": "06891000", "series": "a" * 32}
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.archive(root, "CREATE TABLE kfm_sql_sources(file_id,source_id,state,source_path,sha256,source_url,receipt_json);")
            with patch.object(research, "river_gauges", return_value=[gauge]):
                empty = research.river_peaks(root, "20045", 2012, "a" * 32)
                with self.assertRaises(ValueError):
                    research.river_peaks(root, "20045", 2012, "b" * 32)
        self.assertEqual((empty["peaks"], empty["first"], empty["regulatedYears"], empty["sources"]), ([], None, 0, []))

    def test_groundwater_uses_unqualified_winter_readings_and_counts_well_trends(self):
        research.clear_cache()
        self.addCleanup(research.clear_cache)
        self.assertEqual([research.winter(day) for day in ("2011-12-20", "2012-01-05", "2012-03-31T23:00:00Z", "2012-04-01", "2012-11-30")],
                         [2012, 2012, 2012, None, None])
        sites = [(2, "385700095150001", "Deepening", "20", "045", "USGS", "GW", "N100HGHPLN", "180"),
                 (2, "385700095150002", "Rising", "20", "045", "USGS", "GW", None, ""),
                 (2, "385700095150003", "Short", "20", "045", "USGS", "GW", "N100OTHER", "x"),
                 (2, "385700095150004", "Stream", "20", "045", "USGS", "ST", None, None),
                 (2, "385700095150005", "Elsewhere", "20", "173", "USGS", "GW", None, None),
                 (2, "385700095150006", "Other agency", "20", "045", "KS001", "GW", None, None),
                 (3, "385700095150007", "Old file", "20", "045", "USGS", "GW", None, None)]
        readings = []
        for year in range(2000, 2010):
            readings += [(1, "385700095150001", "72019", "ft", f"{year - 1}-12-15", str(50 + year - 2000), None),
                         (1, "385700095150001", "72019", "ft", f"{year}-02-15", str(52 + year - 2000), None),
                         (1, "385700095150002", "72019", "ft", f"{year}-01-10", str(40 - (year - 2000)), None)]
        readings += [
            (1, "385700095150001", "72019", "ft", "2005-07-01", "999", None),       # summer
            (1, "385700095150001", "72019", "ft", "2005-01-20", "999", "Pumping"),  # qualified
            (1, "385700095150001", "72019", "m", "2005-01-21", "999", None),
            (1, "385700095150001", "62611", "ft", "2005-01-22", "999", None),
            (4, "385700095150001", "72019", "ft", "2005-01-23", "999", None),       # superseded
            (1, "385700095150001", "72019", "ft", "2005-01-24", "dry", None),
            (1, "385700095150003", "72019", "ft", "2020-01-10", "12.5", None),
            (1, "385700095150003", "72019", "ft", "2021-01-10", "13", "Dry"),
            (1, "385700095150005", "72019", "ft", "2020-01-10", "5", None),
            (1, "385700095150006", "72019", "ft", "2020-01-10", "5", None),
            (1, "385700095150007", "72019", "ft", "2020-01-10", "5", None),
        ]
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.archive(root, """
                CREATE TABLE kfm_sql_sources(file_id,source_id,state,source_path,sha256,source_url,receipt_json);
                INSERT INTO kfm_sql_sources VALUES
                    (1,'usgs-field-measurements','complete','legacy/gw.csv','g1','https://api.waterdata.usgs.gov/gw','{}'),
                    (2,'usgs-sites','complete','legacy/sites.csv','s2','https://api.waterdata.usgs.gov/sites','{}'),
                    (3,'usgs-sites','superseded','legacy/old-sites.csv','s3','https://api.waterdata.usgs.gov/sites','{}'),
                    (4,'usgs-field-measurements','superseded','legacy/old-gw.csv','g4','https://api.waterdata.usgs.gov/gw','{}');
                CREATE TABLE kfm_usgs_sites(file_id,site_no,name,state_code,county_code,agency_code,site_type_code,
                    national_aquifer_code,well_constructed_depth,aquifer_code,monitoring_location_id);
                CREATE TABLE kfm_usgs_field_measurements(file_id,monitoring_location_id,parameter_code,unit_of_measure,time,value,
                    qualifier,kind);
            """)
            with sqlite3.connect(root / research.OBS) as db:
                db.executemany("INSERT INTO kfm_usgs_sites VALUES(?,?,?,?,?,?,?,?,?,NULL,'USGS-' || ?)", [(*row, row[1]) for row in sites])
                db.executemany("INSERT INTO kfm_usgs_field_measurements VALUES(?,'USGS-' || ?,?,?,?,?,?,'groundwater_level')", readings)
            profile = research.groundwater_profile(root, "20045")
            request = SimpleNamespace(guard=Mock(return_value=True), respond=Mock())
            store = SimpleNamespace(kfm_root=root, check_volume=Mock())
            for query in ("fips=20045", "fips=045", "fips=20999"):
                research.dispatch(request, "GET", store, urlsplit("/api/workspace/research/groundwater?" + query))
        wells = {well["name"]: well for well in profile["wells"]}
        self.assertEqual(list(wells), ["Deepening", "Rising", "Short"])
        deep = wells["Deepening"]
        self.assertEqual((deep["aquifer"], deep["wellDepthFt"], deep["valuedWinters"]), ("High Plains aquifer", 180.0, 10))
        # December 2004 and February 2005 make winter 2005; the summer, qualified, metre, other-parameter,
        # superseded and non-numeric readings stay out, and the pumping reading is counted.
        winter = {entry["winter"]: entry for entry in deep["winters"]}[2005]
        self.assertEqual((winter["depthFt"], winter["readings"], winter["qualified"]), (56.0, 2, 1))
        self.assertEqual((deep["trend"]["senSlopePerYear"], deep["trend"]["years"]), (1.0, 10))
        self.assertLess(deep["trend"]["p"], .05)
        self.assertEqual(wells["Rising"]["trend"]["senSlopePerYear"], -1.0)
        short = wells["Short"]
        self.assertEqual((short["aquifer"], short["wellDepthFt"], short["trend"], short["valuedWinters"]), ("N100OTHER", None, None, 1))
        self.assertEqual([(entry["winter"], entry["depthFt"], entry["qualified"]) for entry in short["winters"]],
                         [(2020, 12.5, 0), (2021, None, 1)])
        self.assertEqual(profile["summary"], {"wells": 3, "withTrend": 2, "falling": 1, "rising": 1, "noTrend": 0,
                                              "medianSlopeFtPerYear": 0.0})
        self.assertEqual(({row["fileId"] for row in profile["sources"]["readings"]}, {row["fileId"] for row in profile["sources"]["sites"]}),
                         ({1}, {2}))
        self.assertEqual([call.args[0] for call in request.respond.call_args_list], [200, 404, 400])

    def test_mann_kendall_matches_hand_computed_tie_corrected_values(self):
        trend = research.mann_kendall([(2000 + i, value) for i, value in enumerate([1, 1, 2, 2, 3, 3, 4, 4])])
        # 28 pairs, 4 tied and none decreasing; four pairs of ties shrink the variance to (1176 - 72) / 18.
        variance = (8 * 7 * 21 - 4 * 2 * 1 * 9) / 18
        z = 23 / variance ** .5
        self.assertEqual(trend["mannKendallS"], 24)
        self.assertEqual(trend["z"], round(z, 3))
        self.assertAlmostEqual(trend["p"], 2 * (1 - NormalDist().cdf(z)), places=4)
        self.assertEqual((trend["years"], trend["first"], trend["last"]), (8, 2000, 2007))
        self.assertAlmostEqual(trend["senSlopePerYear"], .5)
        flat = research.mann_kendall([(2000 + i, 5) for i in range(8)])
        self.assertEqual((flat["mannKendallS"], flat["z"], flat["p"], flat["senSlopePerYear"]), (0, 0.0, 1.0, 0))

    def test_sample_history_needs_enough_years_and_few_censored_results(self):
        def rows(years, censored_years=()):
            result = []
            for year in years:
                for month in range(1, 6):
                    censored = year in censored_years and month == 1
                    result.append({"date": f"{year}-{month:02}-01", "value": None if censored else year - 2000 + month / 10,
                                   "detection": "Not Detected" if censored else None})
            return result
        base = {"label": "Nitrate as nitrogen", "parameterCode": "00618", "unit": "mg/L"}
        steady, short, boundary, censored = research.sample_history([
            {**base, "rows": rows(range(2001, 2009)) + [{"date": "2010-04-01", "value": 1.0, "detection": None}]},
            {**base, "rows": rows(range(2001, 2008))},
            {**base, "rows": rows(range(2001, 2009), censored_years=range(2001, 2005))},
            {**base, "rows": rows(range(2001, 2009), censored_years=range(2001, 2006))},
        ])
        self.assertNotIn("rows", steady)
        self.assertEqual(steady["trend"]["senSlopePerYear"], 1)
        self.assertEqual((steady["trend"]["first"], steady["trend"]["last"], steady["trend"]["years"]), (2001, 2008, 8))
        last = steady["years"][-1]
        self.assertEqual((last["year"], last["results"], last["values"], last["median"], last["min"]), (2010, 1, 1, None, 1.0))
        self.assertEqual(steady["years"][0]["median"], 1.3)
        self.assertIsNone(short["trend"])
        self.assertIn("7 years qualify", short["trendNote"])
        # Exactly 10% censored still allows a trend; more than 10% does not.
        self.assertEqual((boundary["censored"], boundary["trend"]["years"]), (4, 8))
        self.assertIsNone(censored["trend"])
        self.assertEqual((censored["results"], censored["censored"]), (40, 5))
        self.assertEqual(censored["years"][0]["values"], 4)
        self.assertIn("5 of 40 results", censored["trendNote"])

    def test_gauge_daily_values_respect_provider_identity_and_approval(self):
        with sqlite3.connect(":memory:") as db:
            db.executescript("""
                CREATE TABLE kfm_sql_sources(file_id, source_id, state);
                INSERT INTO kfm_sql_sources VALUES(1,'usgs-daily-record','complete'),(2,'usgs-daily-modified','complete'),
                    (3,'usgs-daily-record','superseded');
                CREATE TABLE kfm_usgs_daily_values(file_id,time_series_id,monitoring_location_id,time,value,
                    approval_status,qualifier,parameter_code,statistic_id,unit_of_measure);
                INSERT INTO kfm_usgs_daily_values VALUES
                    (1,'series','USGS-01234567','2026-01-01','0','Approved',NULL,'00060','00003','ft^3/s'),
                    (2,'series','USGS-01234567','2026-01-02','-2','Provisional','ESTIMATED','00060','00003','ft^3/s'),
                    (2,'series','USGS-01234567','2026-01-03',NULL,'Provisional','UNAVAIL','00060','00003','ft^3/s'),
                    (2,'series','USGS-01234567','2026-01-04','999','Provisional','ESTIMATED, UNAVAIL','00060','00003','ft^3/s'),
                    (3,'series','USGS-01234567','2026-01-05','40','Approved',NULL,'00060','00003','ft^3/s'),
                    (1,'series','USGS-01234567','2026-01-06','300','Approved',NULL,'00065','00003','ft^3/s'),
                    (1,'series','USGS-01234567','2026-01-07','301','Approved',NULL,'00060','00001','ft^3/s'),
                    (1,'series','USGS-01234567','2026-01-08','302','Approved',NULL,'00060','00003','m^3/s'),
                    (1,'series','USGS-11111111','2026-01-09','303','Approved',NULL,'00060','00003','ft^3/s');
            """)
            gauge = {"series": "series", "site": "01234567"}
            days, export, files = research.gauge_days(db, gauge, "2026-01-01", "2026-02-01")
            approved, _, ref_files = research.gauge_days(db, gauge, "2026-01-01", "2026-02-01", approved_only=True)
        self.assertEqual([row["valueCfs"] for row in days[2026, 1].values()], [0, -2])
        self.assertEqual([row["valueCfs"] for row in export], [0, -2, None, None])
        self.assertEqual([row["valueCfs"] for row in approved[2026, 1].values()], [0])
        self.assertEqual((files, ref_files), ({1, 2}, {1}))

    def test_precipitation_uses_exact_month_products_and_latest_revision(self):
        with sqlite3.connect(":memory:") as db:
            db.executescript("""
                CREATE TABLE kfm_prism_grids(grid_id,source_path,source_sha256,source_bytes,raster_path,processed_at,unit,state);
                CREATE TABLE kfm_prism_county_stats(grid_id,county_geoid,mean,valid_pixels,quality_flag);
            """)
            folder = "time_series/us/an/800m/ppt/monthly/2026/"
            normals = "normals/us/800m/ppt/monthly/"
            grids = [
                (1, folder + "prism_ppt_us_30s_202601.zip", "a", "2026-02-02T00:00:00Z", "complete"),
                (2, folder + "prism_ppt_us_30s_202601.zip#sha256=" + "b" * 12, "b", "2026-04-01T02:00:00+02:00", "complete"),
                (3, folder + "prism_ppt_us_30s_202602.zip", "c", "2026-04-01T00:00:00Z", "complete"),
                (4, folder + "prism_ppt_us_30s_202603.zip", "d", "2026-04-01T00:00:00Z", "failed"),
                (5, folder + "prism_ppt_us_30s_202601.zip#sha256=" + "0" * 12, "e", "2026-05-01T00:00:00Z", "complete"),
                (6, normals + "prism_ppt_us_30s_202001_avg_30y.zip", "f", "2026-01-01T00:00:00Z", "complete"),
                (7, normals + "prism_ppt_us_30s_202002_avg_30y.zip", "7", "2026-01-01T00:00:00Z", "complete"),
                (8, folder.replace("/an/", "/lt/") + "prism_ppt_us_30s_202603.zip", "8", "2026-04-01T00:00:00Z", "complete"),
                (9, folder + "prism_ppt_us_30s_2026.zip", "9", "2026-12-01T00:00:00Z", "complete"),
            ]
            db.executemany("INSERT INTO kfm_prism_grids VALUES(?,?,?,10,?,?,'Millimeters',?)", [
                (gid, path, sha * 64, f"rasters/{gid}.tif", stamp, state) for gid, path, sha, stamp, state in grids
            ])
            db.executemany("INSERT INTO kfm_prism_county_stats VALUES(?,'20045',?,?,'')", [
                (1, 10, 20), (2, 4, 20), (3, 6, 21), (4, 19, 20), (5, 12, 20),
                (6, 10, 20), (7, 8, 20), (8, 34, 20), (9, 100, 20),
            ])
            months = [{"month": f"2026-{i:02}"} for i in range(1, 13)]
            precip = research.add_precipitation(db, db, Path("/unused"), "20045", 2026, months)
        self.assertEqual((months[0]["precip"], months[0]["precipDepthMm"], months[0]["precipNormalMm"]), (-6, 4, 10))
        self.assertEqual((months[1]["precip"], months[1]["precipDepthMm"], months[1]["precipNormalMm"]), (None, 6, 8))
        self.assertIsNone(months[2]["precipDepthMm"])
        self.assertIsNone(months[11]["precip"])
        self.assertEqual([grid["gridId"] for grid in precip["sources"]], [2, 6, 3, 7])
        self.assertEqual(precip["sources"][0]["href"], "/library?text=2.tif")

    def test_prism_source_links_receipt_matched_clip_without_changing_publisher_hash(self):
        import json
        from tools.local_data.intake import item_id

        with tempfile.TemporaryDirectory() as tmp, sqlite3.connect(":memory:") as db:
            db.executescript("CREATE TABLE items(id,sha256,present,status);")
            root = Path(tmp)
            relative = "sql-feeds/prism/example.tar.gz"
            clip = "c" * 64
            fingerprint = "b" * 64
            identity = item_id("raw", relative)
            db.execute("INSERT INTO items VALUES(?,?,1,'reviewed')", (identity, clip))
            receipt = root / "data/receipts/ingest" / (relative + ".json")
            receipt.parent.mkdir(parents=True)
            record = {"format": "kfm-sql-feed-receipt-v1", "feed": "prism", "path": "data/raw/" + relative,
                      "original": {"sha256": fingerprint, "bytes": 100}, "sha256": clip}
            receipt.write_text(json.dumps(record))
            grid = {"id": 5, "raster": record["path"], "sourcePath": "provider.zip",
                    "sourceSha256": fingerprint, "sourceBytes": 100, "processed": "2026-04-01T00:00:00Z", "validPixels": 20}
            source = research.prism_source(root, db, grid, "2026-03", "Monthly precipitation")
            self.assertEqual(source["sha256"], fingerprint)
            self.assertEqual(source["clipSha256"], clip)
            self.assertEqual(source["itemStatus"], "reviewed")
            self.assertEqual(source["href"], "/working-data?item=" + identity)
            self.assertEqual(source["acceptanceHref"], research.acceptance_link(identity, clip))
            record["original"]["sha256"] = "a" * 64
            receipt.write_text(json.dumps(record))
            changed = research.prism_source(root, db, grid, "2026-03", "Monthly precipitation")
            self.assertNotIn("clipSha256", changed)
            self.assertEqual(changed["href"], "/working-data?text=example.tar.gz")
            self.assertNotIn("acceptanceHref", changed)

    def test_wheat_pairs_select_annual_survey_totals_and_require_every_spring_week(self):
        with sqlite3.connect(":memory:") as db:
            db.executescript("""
                CREATE TABLE kfm_sql_sources(file_id,state,source_id);
                INSERT INTO kfm_sql_sources VALUES
                    (1,'complete','usda-nass-quickstats'), (2,'superseded','usda-nass-quickstats'),
                    (3,'complete','usdm-county-statistics');
                CREATE TABLE kfm_nass_quickstats(
                    file_id,county_ansi,year,commodity_desc,short_desc,value,state_fips_code,agg_level_desc,
                    source_desc,freq_desc,reference_period_desc,domain_desc,domaincat_desc,prodn_practice_desc,util_practice_desc
                );
                CREATE INDEX kfm_nass_quickstats_commodity ON kfm_nass_quickstats(commodity_desc,year);
                CREATE TABLE kfm_usdm_county_stats(file_id,fips,map_date,d2,measure,statistic_format_id);
            """)
            def crop(file_id, county, label, value, program="SURVEY"):
                return (file_id, county, 2025, "WHEAT", label, value, "20", "COUNTY", program, "ANNUAL", "YEAR",
                        "TOTAL", "NOT SPECIFIED", "ALL PRODUCTION PRACTICES", "ALL UTILIZATION PRACTICES")
            db.executemany("INSERT INTO kfm_nass_quickstats VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", [
                crop(1, "045", research.WHEAT_YIELD, "71.7"),
                crop(1, "045", research.WHEAT_ACRES, "2,300"),
                crop(1, "045", research.WHEAT_ACRES, "8,888", "CENSUS"),
                crop(1, "055", research.WHEAT_YIELD, "(D)"),
                crop(1, "173", research.WHEAT_YIELD, "50.5"),
                crop(2, "045", research.WHEAT_YIELD, "123.4"),
                crop(1, "998", research.WHEAT_YIELD, "12"),
            ])
            spring = ["20250304", "20250311", "20250318", "20250325", "20250401", "20250408", "20250415",
                      "20250422", "20250429", "20250506", "20250513", "20250520", "20250527"]
            db.executemany("INSERT INTO kfm_usdm_county_stats VALUES(3,?,?,?,'area_percent',1)", [
                ("20045", week, 52) for week in spring
            ] + [("20173", week, 0) for week in spring[:-1]] + [("20173", spring[0], 9), ("20173", "20250305", 10)])
            counties = {"20045": "Douglas", "20055": "Finney", "20173": "Sedgwick"}
            rows, sources = research.wheat_rows(db, counties, 2025)
        self.assertEqual(sources, {"yield": {1}, "drought": {3}})
        self.assertEqual(len(rows), 3)
        self.assertEqual((rows[0]["yield"], rows[0]["harvestedAcres"], rows[0]["drought"]), (71.7, 2300, 52))
        self.assertIsNone(rows[1]["yield"])
        self.assertEqual(rows[1]["yieldStatus"], "(D)")
        self.assertEqual((rows[2]["drought"], rows[2]["droughtWeeks"], rows[2]["expectedWeeks"]), (None, 11, 13))
        self.assertEqual(rows[2]["rejectedWeeks"], [spring[0]])

    def test_wheat_number_keep_unknown_and_conflicting_values_distinct_from_zero(self):
        self.assertEqual(research.nass_number({"0"}), (0, "Reported"))
        self.assertEqual(research.nass_number({"(S)"}), (None, "(S)"))
        self.assertEqual(research.nass_number({"5.5", "5.6"}), (None, "Conflicting estimates"))
        self.assertEqual(research.nass_number(set()), (None, "No estimate in this capture"))

    def test_statewide_air_and_flood_use_the_county_rules_for_every_kansas_county(self):
        with sqlite3.connect(":memory:") as db:
            db.executescript("""
                CREATE TABLE kfm_sql_sources(file_id,state,source_id,source_url);
                INSERT INTO kfm_sql_sources VALUES
                    (1,'complete','usdm-county-statistics',''),
                    (2,'complete','epa-aqs-daily-aqi-county',''),
                    (3,'complete','noaa-storm-events-details','https://example.test/StormEvents_details-ftp_v1.0_d2025_c20261001.csv.gz'),
                    (4,'superseded','epa-aqs-daily-aqi-county','');
                CREATE TABLE kfm_usdm_county_stats(file_id,map_date,d2,fips,measure,statistic_format_id);
                CREATE TABLE kfm_aqs_daily_aqi_county(file_id,date,aqi,state_code,county_code);
                INSERT INTO kfm_aqs_daily_aqi_county VALUES
                    (2,'2025-03-01',150,'20','045'), (2,'2025-03-02',50,'20','045'),
                    (2,'2025-03-01',120,'20','173'), (2,'2025-03-02',40,'20','173'), (2,'2025-03-03',90,'20','173'),
                    (2,'2025-03-04',101,'20','173'), (2,'2025-03-04',20,'20','173'),
                    (4,'2025-03-05',300,'20','173'), (2,'2025-03-05',300,'20','999'), (2,'2025-04-01',10,'20','045');
                CREATE TABLE kfm_storm_event_details(file_id,begin_yearmonth,event_id,cz_type,cz_fips,event_type,state_fips,year);
                INSERT INTO kfm_storm_event_details VALUES
                    (3,'202505','a','C','045','Flood','20','2025'),
                    (3,'202505','b','C','173','Flash Flood','20','2025'),
                    (3,'202505','c','C','173','Flood','20','2025'),
                    (3,'202505','d','Z','173','Flood','20','2025'),
                    (3,'202505','e','C','173','Hail','20','2025'),
                    (3,'202505','f','C','045','Flood','20','2025'), (3,'202506','f','C','045','Flood','20','2025'),
                    (3,'202507','g','C','173','Flood','20','2025');
            """)
            rows, _, _ = research.timeline(db, "20045", 2025)
            summary, ids = research.kansas_air(db, {"20045": "Douglas", "20173": "Sedgwick"}, 2025)
        by_month = {row["month"]: row for row in rows}
        may = by_month["2025-05"]
        self.assertEqual((may["flood"], may["floodKansas"], may["floodKansasCounties"]), (1, 3, 2))
        self.assertEqual((by_month["2025-06"]["flood"], by_month["2025-06"]["floodKansas"]), (0, 0))
        self.assertEqual(by_month["2025-07"]["floodKansas"], 1)
        self.assertIsNone(by_month["2025-04"]["floodKansas"])
        # Douglas has 2 county-days and Sedgwick 3; the conflicting Sedgwick day, the superseded file and
        # a county outside the layer stay out.
        self.assertEqual(summary["2025-03"], {"airKansas": 40.0, "airKansasDays": 5, "airKansasCounties": 2})
        self.assertEqual(summary["2025-04"], {"airKansas": 0.0, "airKansasDays": 1, "airKansasCounties": 1})
        self.assertEqual(ids, {2})
        rows = [{"month": "2025-03"}, {"month": "2025-08"}]
        research.add_kansas_air(rows, summary)
        self.assertEqual(rows[1], {"month": "2025-08", "airKansas": None, "airKansasDays": 0, "airKansasCounties": 0})

    def test_events_history_classes_air_years_and_counts_complete_storm_years(self):
        research.clear_cache()
        self.addCleanup(research.clear_cache)
        air = []
        def days(year, count):
            start = date(year, 1, 1)
            return [(start + timedelta(days=offset)).isoformat() for offset in range(count)]
        # Douglas reports every day from 2010 to 2017 with fewer days above AQI 100 each year.
        for year in range(2010, 2018):
            calendar = 366 if monthrange(year, 2)[1] == 29 else 365
            air += [(2, day, 150 if i < 10 * (2018 - year) else 40, "045") for i, day in enumerate(days(year, calendar))]
        air += [(2, day, 40, "045") for day in days(2018, 200)]   # incomplete
        air += [(2, day, 40, "045") for day in days(2019, 273)]   # 273 < 75% of 365
        air += [(2, day, 40, "045") for day in days(2020, 275)]   # 275 >= 75% of 366
        air += [(2, day, 50, "173") for day in days(2010, 100)]
        air += [(2, "2010-01-01", 300, "173"), (3, "2010-06-01", 300, "173"), (2, "2010-06-01", 300, "999")]
        storms = [
            (4, "201501", "w1", "Z", "001", "Winter Storm"), (4, "201512", "w2", "Z", "001", "Winter Storm"),
            (4, "201505", "a", "C", "045", "Flood"), (4, "201505", "b", "C", "045", "Flash Flood"),
            (4, "201506", "b", "C", "045", "Flash Flood"), (4, "201507", "c", "C", "173", "Flood"),
            (5, "201603", "w3", "Z", "001", "Winter Storm"),
            (5, "201608", "d", "C", "045", "Flood"), (5, "201609", "d", "C", "173", "Flood"),
        ]
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.archive(root, """
                CREATE TABLE kfm_sql_sources(file_id,source_id,state,source_path,sha256,source_url,receipt_json);
                INSERT INTO kfm_sql_sources VALUES
                    (2,'epa-aqs-daily-aqi-county','complete','legacy/aqi.csv','a2','https://aqs.epa.gov/aqi.zip','{}'),
                    (3,'epa-aqs-daily-aqi-county','superseded','legacy/old.csv','a3','https://aqs.epa.gov/old.zip','{}'),
                    (4,'noaa-storm-events-details','complete','legacy/s15.csv.gz','s4',
                     'https://example.test/StormEvents_details-ftp_v1.0_d2015_c20261001.csv.gz','{}'),
                    (5,'noaa-storm-events-details','complete','legacy/s16.csv.gz','s5',
                     'https://example.test/StormEvents_details-ftp_v1.0_d2016_c20261001.csv.gz','{}');
                CREATE TABLE kfm_aqs_daily_aqi_county(file_id,date,aqi,state_code,county_code);
                CREATE TABLE kfm_storm_event_details(file_id,begin_yearmonth,event_id,cz_type,cz_fips,event_type,state_fips,year);
            """)
            with sqlite3.connect(root / research.OBS) as db:
                db.executemany("INSERT INTO kfm_aqs_daily_aqi_county VALUES(?,?,?,'20',?)", air)
                db.executemany("INSERT INTO kfm_storm_event_details VALUES(?,?,?,?,?,?,'20',?)",
                               [(*row, row[1][:4]) for row in storms])
            douglas = research.events_history(root, "20045")
            sedgwick = research.events_history(root, "20173")
            request = SimpleNamespace(guard=Mock(return_value=True), respond=Mock())
            store = SimpleNamespace(kfm_root=root, check_volume=Mock())
            for query in ("fips=20045", "fips=045", "fips=20999"):
                research.dispatch(request, "GET", store, urlsplit("/api/workspace/research/events-history?" + query))
        years = {entry["year"]: entry for entry in douglas["years"]}
        self.assertEqual((years[2010]["airElevated"], years[2010]["airDays"], years[2010]["air"], years[2010]["airComplete"]),
                         (80, 365, round(8000 / 365, 2), True))
        self.assertEqual([years[year]["airComplete"] for year in (2018, 2019, 2020)], [False, False, True])
        self.assertIsNone(years[2005]["air"])
        # The conflicting Sedgwick day, a superseded file and a county outside the layer stay out of Kansas.
        self.assertEqual((years[2010]["airKansasDays"], years[2010]["airKansasCounties"], years[2010]["airKansas"]),
                         (464, 2, round(8000 / 464, 2)))
        trend = douglas["air"]["trend"]
        self.assertEqual((trend["years"], trend["first"], trend["last"], trend["mannKendallS"]), (9, 2010, 2020, -36))
        self.assertLess(trend["p"], 0.01)
        self.assertEqual(douglas["air"]["completeYears"], 9)
        self.assertEqual((years[2015]["flood"], years[2015]["floodKansas"], years[2015]["floodComplete"]), (1, 2, True))
        # A county counts an event whose own records begin in one month, even when Kansas leaves it out.
        self.assertEqual((years[2016]["flood"], years[2016]["floodKansas"], years[2016]["floodMonths"],
                          years[2016]["floodComplete"]), (1, 0, 7, False))
        self.assertIsNone(years[2014]["flood"])
        self.assertEqual({key: douglas["flood"][key] for key in ("completeYears", "countyReports", "kansasReports",
                                                                   "sharePercent", "meanPerYear")},
                         {"completeYears": 1, "countyReports": 1, "kansasReports": 2, "sharePercent": 50.0, "meanPerYear": 1.0})
        self.assertEqual({row["fileId"] for row in douglas["air"]["sources"]}, {2})
        self.assertEqual({row["fileId"] for row in douglas["flood"]["sources"]}, {4, 5})
        other = {entry["year"]: entry for entry in sedgwick["years"]}
        self.assertEqual((other[2010]["airDays"], other[2010]["airKansas"]), (99, years[2010]["airKansas"]))
        self.assertIsNone(sedgwick["air"]["trend"])
        self.assertEqual(sedgwick["air"]["trendNote"], "Needs 8 complete years; 0 years are complete.")
        self.assertEqual((other[2015]["flood"], other[2016]["flood"]), (1, 1))
        self.assertEqual([call.args[0] for call in request.respond.call_args_list], [200, 404, 400])

    def test_county_months_require_active_county_coded_records(self):
        with sqlite3.connect(":memory:") as db:
            db.executescript("""
                CREATE TABLE kfm_sql_sources(file_id,state,source_id,source_url);
                INSERT INTO kfm_sql_sources VALUES
                    (1,'complete','usdm-county-statistics',''),
                    (2,'complete','epa-aqs-daily-aqi-county',''),
                    (3,'complete','noaa-storm-events-details','https://example.test/StormEvents_details-ftp_v1.0_d2025_c20261001.csv.gz'),
                    (4,'superseded','usdm-county-statistics','');
                CREATE TABLE kfm_usdm_county_stats(file_id,map_date,d2,fips,measure,statistic_format_id);
                INSERT INTO kfm_usdm_county_stats VALUES
                    (1,'20250107',50,'20045','area_percent',1),
                    (4,'20250107',100,'20045','area_percent',1),
                    (1,'20250114',0,'20045','area_percent',1),
                    (1,'20250114',75,'20045','area_percent',1),
                    (1,'20250107',95,'20045','population_percent',1);
                CREATE TABLE kfm_aqs_daily_aqi_county(file_id,date,aqi,state_code,county_code);
                INSERT INTO kfm_aqs_daily_aqi_county VALUES
                    (2,'2025-01-03',100,'20','045'),(2,'2025-01-03',100,'20','045'),
                    (2,'2025-01-04',101,'20','045'),(2,'2025-01-05',200,'29','045');
                CREATE TABLE kfm_storm_event_details(file_id,begin_yearmonth,event_id,cz_type,cz_fips,event_type,state_fips,year);
                INSERT INTO kfm_storm_event_details VALUES
                    (3,'202501','f1','C','045','Flash Flood','20','2025'),
                    (3,'202501','f1','C','045','Flash Flood','20','2025'),
                    (3,'202501','f2','Z','045','Flood','20','2025'),
                    (3,'202503','h1','C','173','Hail','20','2025');
            """)
            rows, excluded, sources = research.timeline(db, "20045", 2025)
        self.assertEqual(excluded, {"drought": ["20250114"], "air": []})
        self.assertEqual(sources, {"drought": {1}, "air": {2}, "flood": {3}})
        self.assertEqual((rows[0]["drought"], rows[0]["droughtWeeks"], rows[0]["calendarWeeks"]), (50, 1, 4))
        self.assertEqual((rows[0]["air"], rows[0]["airElevated"], rows[0]["airDays"], rows[0]["calendarDays"]), (50, 1, 2, 31))
        self.assertEqual([row["flood"] for row in rows[:4]], [1, 0, 0, None])
        self.assertIsNone(rows[1]["air"])
        self.assertIsNone(rows[1]["drought"])

    def test_tuesdays_count_inclusive_calendar_weeks(self):
        from datetime import date
        self.assertEqual(research.tuesdays(date(2025, 1, 1), date(2025, 12, 31)), 52)
        self.assertEqual(research.tuesdays(date(2024, 1, 1), date(2024, 12, 31)), 53)
        self.assertEqual(research.tuesdays(date(2025, 1, 7), date(2025, 1, 7)), 1)
        self.assertEqual(research.tuesdays(date(2025, 1, 8), date(2025, 1, 13)), 0)
        self.assertEqual(research.tuesdays(date(2025, 2, 1), date(2025, 1, 1)), 0)

    def test_drought_history_and_statewide_months_use_the_same_weekly_measure(self):
        with sqlite3.connect(":memory:") as db:
            db.executescript("""
                CREATE TABLE kfm_sql_sources(file_id,state,source_id);
                INSERT INTO kfm_sql_sources VALUES (1,'complete','usdm-county-statistics'),(2,'complete','usdm-state-statistics'),
                    (3,'superseded','usdm-state-statistics');
                CREATE TABLE kfm_usdm_county_stats(file_id,map_date,d2,fips,measure,statistic_format_id);
                CREATE TABLE kfm_usdm_state_stats(file_id,map_date,d2,state_abbreviation,measure,statistic_format_id);
            """)
            from datetime import date, timedelta
            day, county, state = date(2024, 1, 2), [], []
            while day <= date(2025, 3, 4):
                key = day.strftime("%Y%m%d")
                county.append((1, key, 40 if day.year == 2024 else 10, "20045", "area_percent", 1))
                state.append((2, key, 20, "KS", "area_percent", 1))
                day += timedelta(days=7)
            county += [(1, "20240102", 99, "20045", "population_percent", 1), (1, "20240102", 99, "20045", "area_percent", 2),
                       (1, "20240109", 99, "20173", "area_percent", 1)]
            state += [(3, "20240102", 100, "KS", "area_percent", 1), (2, "20240102", 100, "KS", "area_percent", 2)]
            db.executemany("INSERT INTO kfm_usdm_county_stats VALUES(?,?,?,?,?,?)", county)
            db.executemany("INSERT INTO kfm_usdm_state_stats VALUES(?,?,?,?,?,?)", state)
            history, county_ids, kansas_ids = research.drought_history(db, "20045", True)
            months = [{"month": f"2025-{m:02}"} for m in range(1, 13)]
            month_ids = research.add_kansas_drought(db, months, 2025)
        years = {entry["year"]: entry for entry in history["years"]}
        self.assertEqual(history["through"], "2025-03-04")
        self.assertEqual((years[2024]["drought"], years[2024]["weeks"], years[2024]["expectedWeeks"], years[2024]["complete"]),
                         (40, 53, 53, True))
        self.assertEqual(years[2024]["kansas"], 20)
        # The latest year counts Tuesdays only through its newest map.
        self.assertEqual((years[2025]["drought"], years[2025]["weeks"], years[2025]["expectedWeeks"], years[2025]["complete"]),
                         (10, 9, 9, False))
        self.assertIsNone(years[research.FIRST_YEAR]["drought"])
        self.assertEqual((county_ids, kansas_ids, month_ids), ({1}, {2}, {2}))
        self.assertEqual((months[0]["droughtKansas"], months[0]["droughtKansasWeeks"]), (20, 4))
        self.assertIsNone(months[3]["droughtKansas"])

    def test_statewide_inventory_counts_match_each_county_query(self):
        area = {"20045": "Douglas", "20173": "Sedgwick", "20117": "Marshall"}
        with sqlite3.connect(":memory:") as db:
            db.executescript("""
                CREATE TABLE kfm_sql_sources(file_id,state,source_id);
                INSERT INTO kfm_sql_sources VALUES (1,'complete','x'),(2,'superseded','x');
                CREATE TABLE kfm_pbdb_collections(file_id,collection_no,state,cc,county);
                CREATE TABLE kfm_pbdb_occurrences(file_id,occurrence_no,collection_no);
                INSERT INTO kfm_pbdb_collections VALUES (1,'c1','Kansas','US','Douglas'),(1,'c2','Kansas','US','douglas'),
                    (1,'c3','Kansas','US','Sedgwick'),(1,'c4','Missouri','US','Douglas'),(2,'c5','Kansas','US','Marshall');
                INSERT INTO kfm_pbdb_occurrences VALUES (1,'o1','c1'),(1,'o2','c2'),(1,'o2','c2'),(1,'o3','c3'),(1,'o4','c4'),
                    (1,'o5','c5'),(1,'','c1'),(2,'o6','c1');
                CREATE TABLE kfm_loc_newspaper_directory(file_id,lccn,county);
                INSERT INTO kfm_loc_newspaper_directory VALUES (1,'n1','Douglas'),(1,'n1','Douglas'),(1,'n2','SEDGWICK'),(2,'n3','Douglas'),(1,'','Douglas');
                CREATE TABLE kfm_msha_mines(file_id,mine_id,state,fips_cnty_cd);
                INSERT INTO kfm_msha_mines VALUES (1,'m1','KS','045'),(1,'m2','KS','045'),(1,'m3','MO','045'),(1,'m4','KS','173'),(1,'m5','KS','999');
                CREATE TABLE kfm_fdic_locations(file_id,uninum,stcnty);
                INSERT INTO kfm_fdic_locations VALUES (1,1,'20045'),(1,2,'20173'),(1,3,'20173'),(1,NULL,'20117');
                CREATE TABLE kfm_fra_crossings(file_id,crossingid,statecode,countycode);
                INSERT INTO kfm_fra_crossings VALUES (1,'x1','20','20117'),(1,'x2','29','20117');
                CREATE TABLE kfm_asr_active_snapshot(file_id,registration_number,coordinate_county_fips,geometry_geojson);
                INSERT INTO kfm_asr_active_snapshot VALUES (1,'t1','20045','{}'),(1,'t2','20045',NULL);
                CREATE TABLE kfm_usgs_sites(file_id,monitoring_location_id,state_code,county_code,site_type_code);
                INSERT INTO kfm_usgs_sites VALUES (1,'s1','20','045','ST'),(1,'s2','20','045','GW'),(1,'s3','20','173','ST');
            """)
            for label, _, _, _, query, _ in research.INVENTORIES:
                counts = research.inventory_counts(db, area, label)
                for fips, name in area.items():
                    records = db.execute(query, {"fips": fips, "county": fips[2:], "name": name}).fetchall()
                    self.assertEqual(counts[fips], len({r[1] for r in records}), (label, fips))
            mines = research.inventory_counts(db, area, "Registered mines")
        self.assertEqual(mines, {"20045": 2, "20173": 1, "20117": 0})
        self.assertEqual(research.inventory_standing(mines, "20173"),
                         {"rank": 2, "of": 3, "tiedWith": 0, "median": 1, "max": 2, "total": 3, "countiesWithRecords": 2})
        self.assertEqual(research.inventory_standing({"a": 0, "b": 0, "c": 5, "d": 1}, "a")["rank"], 3)
        self.assertEqual(research.inventory_standing({"a": 0, "b": 0, "c": 5, "d": 1}, "a")["median"], 0.5)
        self.assertEqual(set(research.INVENTORY_GROUPS), {item[0] for item in research.INVENTORIES})

    def test_catalog_retains_registered_and_discovered_sources(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for folder in ("new-example", "drought"):
                (root / research.PREFIX / folder).mkdir(parents=True)
            (root / research.PREFIX / "ignored-symlink").symlink_to(root / research.PREFIX / "drought")
            (root / research.OBS).parent.mkdir(parents=True)
            (root / research.BULK).parent.mkdir(parents=True)
            (root / research.INDEX).parent.mkdir(parents=True)
            for path, sql in [
                (research.OBS, """CREATE TABLE kfm_feed_state(feed,updated_at);
                    INSERT INTO kfm_feed_state VALUES ('drought','2026-12-04'),('air-quality',NULL),('legacy-observation','2026-12-01');"""),
                (research.BULK, """CREATE TABLE kfm_feed_state(feed,updated_at);
                    INSERT INTO kfm_feed_state VALUES ('drought','2026-12-03'),('legacy-bulk','2026-12-05');"""),
                (research.TIGER, "CREATE TABLE us_county(geoid,name); INSERT INTO us_county VALUES ('20045','Douglas'),('29047','Clay');"),
                (research.INDEX, "CREATE TABLE items(status,present); INSERT INTO items VALUES ('reviewed',1),('review',0);"),
            ]:
                with sqlite3.connect(root / path) as db:
                    db.executescript(sql)
            databases = [root / path for path in (research.OBS, research.BULK, research.TIGER, research.INDEX)]
            before = [path.read_bytes() for path in databases]
            data = research.archive_inventory(root)
            self.assertEqual(before, [path.read_bytes() for path in databases])
        feeds = {f["id"]: f for f in data["feeds"]}
        self.assertTrue(set(research.FEEDS) <= feeds.keys())
        self.assertNotIn("ignored-symlink", feeds)
        self.assertEqual(data["counties"], [{"fips": "20045", "name": "Douglas"}])
        self.assertEqual(data["indexed"], {"reviewed": 1})
        self.assertTrue(feeds["new-example"]["hasArchive"])
        self.assertEqual(feeds["new-example"]["topic"], "Other sources")
        self.assertFalse(feeds["new-example"]["registered"])
        self.assertIsNone(feeds["new-example"]["store"])
        self.assertEqual(feeds["new-example"]["researchViews"], [])
        self.assertEqual(feeds["drought"]["lastChecked"], "2026-12-04")
        self.assertEqual(feeds["drought"]["store"], "Observations")
        self.assertEqual(feeds["drought"]["stateEntries"], [
            {"store": "Bulk data", "updatedAt": "2026-12-03"},
            {"store": "Observations", "updatedAt": "2026-12-04"},
        ])
        self.assertEqual({view["label"] for view in feeds["drought"]["researchViews"]}, {"County timeline", "Wheat & drought"})
        self.assertEqual(feeds["air-quality"]["stateEntries"], [{"store": "Observations", "updatedAt": None}])
        self.assertIsNone(feeds["legacy-bulk"]["store"])
        self.assertEqual(feeds["legacy-bulk"]["stateEntries"], [{"store": "Bulk data", "updatedAt": "2026-12-05"}])
        self.assertEqual(feeds["nass"]["stateEntries"], [])
        self.assertTrue(feeds["nass"]["registered"])
        self.assertFalse(feeds["nass"]["hasArchive"])
        scope = data["scope"]
        self.assertEqual(scope["registeredCommands"], len(research.FEEDS))
        self.assertEqual(scope["observedEntries"], 5)  # Count drought once, not three times.
        self.assertEqual(scope["unregisteredObserved"], 3)
        self.assertEqual(scope["mappedEntries"], sum(bool(feed["researchViews"]) for feed in feeds.values()))
        self.assertEqual(scope["archiveFolders"], "read")
        self.assertEqual(scope["stateStores"], [{"store": "Observations", "status": "read"}, {"store": "Bulk data", "status": "read"}])

    def test_catalog_exposes_partial_observation_scope(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.archive(root, "CREATE TABLE kfm_sql_sources(file_id,source_id,state)")
            (root / research.BULK).parent.mkdir(parents=True)
            bad_db = root / research.BULK
            bad_db.write_bytes(b"synthetic not sqlite")
            data = research.archive_inventory(root)
            self.assertEqual(bad_db.read_bytes(), b"synthetic not sqlite")
        scope = data["scope"]
        self.assertEqual(scope["stateStores"], [{"store": "Observations", "status": "no-state-table"}, {"store": "Bulk data", "status": "unavailable"}])
        self.assertEqual(scope["archiveFolders"], "not-present")
        self.assertEqual(scope["observedEntries"], 0)
        self.assertEqual(scope["registeredCommands"], len(research.FEEDS))
        self.assertEqual(data["availableStores"], [])
        self.assertEqual(data["indexed"], {"reviewed": 1, "review": 2})

    def archive(self, root, observations):
        (root / research.OBS).parent.mkdir(parents=True, exist_ok=True)
        (root / research.INDEX).parent.mkdir(parents=True, exist_ok=True)
        for path, sql in [
            (research.OBS, observations),
            (research.TIGER, "CREATE TABLE us_county(geoid,name); INSERT INTO us_county VALUES ('20045','Douglas'),('20173','Sedgwick');"),
            (research.INDEX, "CREATE TABLE items(status,present); INSERT INTO items VALUES ('reviewed',1),('review',1),('review',1);"),
        ]:
            with sqlite3.connect(root / path) as db:
                db.executescript(sql)

    def test_overview_names_ready_partial_and_missing_questions(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.archive(root, """
                CREATE TABLE kfm_feed_state(feed,updated_at);
                INSERT INTO kfm_feed_state VALUES ('drought','2026-12-01T00:00:00Z'),('nass','2026-12-03T00:00:00Z');
                CREATE TABLE kfm_sql_sources(file_id,source_id,state);
                INSERT INTO kfm_sql_sources VALUES (1,'usdm-county-statistics','complete'),
                    (2,'epa-aqs-daily-aqi-county','complete'),(3,'usda-nass-quickstats','complete'),
                    (4,'noaa-storm-events-details','superseded');
                CREATE TABLE kfm_usdm_county_stats(file_id);
                CREATE TABLE kfm_aqs_daily_aqi_county(file_id);
                CREATE TABLE kfm_storm_event_details(file_id);
                CREATE TABLE kfm_nass_quickstats(file_id);
                CREATE TABLE kfm_prism_grids(grid_id,source_path,unit,state);
                CREATE TABLE kfm_prism_county_stats(grid_id,county_geoid,valid_pixels);
                INSERT INTO kfm_prism_grids VALUES
                    (1,'normals/us/800m/ppt/monthly/prism_ppt_us_30s_202001_avg_30y.zip','Millimeters','complete'),
                    (2,'time_series/us/an/4km/ppt/monthly/2026/prism_ppt_us_25m_202601.zip','Millimeters','complete'),
                    (3,'time_series/us/an/800m/ppt/daily/2026/prism_ppt_us_30s_20260101.zip','Millimeters','complete'),
                    (4,'time_series/us/an/800m/ppt/monthly/2026/prism_ppt_us_30s_2026.zip','Millimeters','complete'),
                    (5,'time_series/us/an/800m/ppt/monthly/2026/prism_ppt_us_30s_202602.zip','Millimeters','failed');
                INSERT INTO kfm_prism_county_stats VALUES (1,'20045',20),(2,'20045',20),(3,'20045',20),(4,'20045',20),(5,'20045',20);
            """)
            data = research.research_overview(root)
        questions = {q["id"]: q for q in data["questions"]}
        self.assertEqual(len(questions), len(research.QUESTIONS))
        self.assertEqual(questions["harvest"]["status"], "ready")
        self.assertEqual(questions["harvest"]["pipelineUpdated"], "2026-12-03T00:00:00Z")
        # A superseded capture does not make a view ready.
        self.assertEqual(questions["county-year"]["status"], "partial")
        self.assertEqual(questions["county-year"]["missing"], ["NOAA Storm Events details"])
        # Only the 800 m monthly normal counts. 4 km, daily, annual and failed grids do not.
        self.assertEqual((questions["precipitation"]["status"], questions["precipitation"]["missing"]),
                         ("partial", ["PRISM 800 m monthly precipitation"]))
        self.assertEqual(questions["river-gauge"]["status"], "missing")
        self.assertEqual((questions["groundwater"]["status"], questions["groundwater"]["sources"]),
                         ("missing", ["USGS groundwater and monitoring wells", "USGS river and stream observations"]))
        self.assertEqual(questions["county-inventories"]["status"], "missing")
        self.assertTrue(questions["river-samples"]["example"]["href"].startswith("/research?"))
        self.assertEqual((data["ready"], data["counties"], data["indexedFiles"], data["heldForReview"]), (1, 2, 3, 2))
        self.assertEqual(data["latestPipelineUpdate"], "2026-12-03T00:00:00Z")
        self.assertEqual(data["sourceScope"]["registeredCommands"], len(research.FEEDS))
        self.assertEqual(data["sourceScope"]["observedEntries"], 2)

    def test_precipitation_is_ready_only_with_county_statistics_for_both_products(self):
        def status(rows, stats):
            with sqlite3.connect(":memory:") as db:
                db.executescript("""CREATE TABLE kfm_prism_grids(grid_id,source_path,unit,state);
                                    CREATE TABLE kfm_prism_county_stats(grid_id,county_geoid,valid_pixels);""")
                db.executemany("INSERT INTO kfm_prism_grids VALUES(?,?,?,?)", rows)
                db.executemany("INSERT INTO kfm_prism_county_stats VALUES(?,?,?)", stats)
                tables = {"kfm_prism_grids", "kfm_prism_county_stats"}
                needs = next(q for q in research.QUESTIONS if q["id"] == "precipitation")["needs"]
                return [research._need_ready(db, tables, set(), need) for need in needs]
        grids = [(1, "time_series/us/an/800m/ppt/monthly/2026/prism_ppt_us_30s_202601.zip#sha256=" + "a" * 12, "Millimeters", "complete"),
                 (2, "normals/us/800m/ppt/monthly/prism_ppt_us_30s_202007_avg_30y.zip", "Millimeters", "complete")]
        self.assertEqual(status(grids, [(1, "20045", 9), (2, "20173", 9)]), [True, True])
        self.assertEqual(status(grids, [(1, "20045", 0), (2, "29047", 9)]), [False, False])
        self.assertEqual(status([(g, p, "Inches", s) for g, p, _, s in grids], [(1, "20045", 9), (2, "20045", 9)]), [False, False])

    def test_overview_without_observations_reports_every_question_missing(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.archive(root, "CREATE TABLE unused(x);")
            (root / research.OBS).unlink()
            data = research.research_overview(root)
        self.assertEqual({q["status"] for q in data["questions"]}, {"missing"})
        self.assertEqual(data["ready"], 0)

    def test_cached_answers_follow_database_changes_and_never_keep_errors(self):
        research.clear_cache()
        self.addCleanup(research.clear_cache)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.archive(root, "CREATE TABLE kfm_feed_state(feed,updated_at);")
            calls = []
            def build():
                calls.append(1)
                return {"n": len(calls)}
            first = research.cached("test", 1, research.snapshot(root, research.OBS), build)
            again = research.cached("test", 1, research.snapshot(root, research.OBS), build)
            self.assertIs(first, again)
            with sqlite3.connect(root / research.OBS) as db:
                db.execute("INSERT INTO kfm_feed_state VALUES ('drought','2026-12-06')")
            changed = research.cached("test", 1, research.snapshot(root, research.OBS), build)
            self.assertEqual(changed, {"n": 2})
            def fail():
                raise sqlite3.OperationalError("busy")
            with self.assertRaises(sqlite3.OperationalError):
                research.cached("test", 2, (), fail)
            self.assertEqual(research.cached("test", 2, (), build), {"n": 3})
            for key in range(research.CACHE_ENTRIES + 5):
                research.cached("fill", key, (), dict)
            self.assertLessEqual(len(research._cache), research.CACHE_ENTRIES)

    def test_overview_route_is_read_only_and_cached(self):
        research.clear_cache()
        self.addCleanup(research.clear_cache)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.archive(root, "CREATE TABLE kfm_feed_state(feed,updated_at);")
            request = SimpleNamespace(guard=Mock(return_value=True), respond=Mock())
            store = SimpleNamespace(kfm_root=root, check_volume=Mock())
            path = urlsplit("/api/workspace/research/overview")
            research.dispatch(request, "GET", store, path)
            research.dispatch(request, "GET", store, path)
            research.dispatch(request, "GET", store, urlsplit("/api/workspace/research/overview?x=1"))
        first, second, rejected = request.respond.call_args_list
        self.assertEqual(first.args[0], 200)
        self.assertEqual(first.args[1]["schema"], "kfm.research-overview/v1")
        self.assertIs(first.args[1], second.args[1])
        self.assertEqual(rejected.args[0], 404)

    def test_catalog_refresh_rechecks_same_identity_and_unavailable_scope_is_not_cached(self):
        research.clear_cache()
        self.addCleanup(research.clear_cache)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.archive(root, "CREATE TABLE kfm_feed_state(feed,updated_at);")
            available = research.archive_inventory(root)
            unavailable = {**available, "scope": {**available["scope"], "archiveFolders": "unavailable"}}
            request = SimpleNamespace(guard=Mock(return_value=True), respond=Mock())
            store = SimpleNamespace(kfm_root=root, check_volume=Mock())
            endpoint = "/api/workspace/research/catalog"
            with patch.object(research, "archive_inventory", side_effect=[available, unavailable, available]) as build:
                for path in (endpoint, endpoint, endpoint + "?refresh=1", endpoint, endpoint + "?refresh=0"):
                    research.dispatch(request, "GET", store, urlsplit(path))
                self.assertEqual(build.call_count, 3)
            first, cached, refreshed, retried, rejected = request.respond.call_args_list
            self.assertIs(first.args[1], available)
            self.assertIs(cached.args[1], available)
            self.assertIs(refreshed.args[1], unavailable)
            self.assertIs(retried.args[1], available)
            self.assertEqual(rejected.args[0], 404)

    def test_wheat_history_ranks_each_year_among_reporting_counties_and_keeps_gaps(self):
        research.clear_cache()
        self.addCleanup(research.clear_cache)
        filters = ("COUNTY", "SURVEY", "ANNUAL", "YEAR", "TOTAL", "NOT SPECIFIED", "ALL PRODUCTION PRACTICES", "ALL UTILIZATION PRACTICES")
        crops = [(1, "045", 2010, "50"), (1, "173", 2010, "40"), (3, "045", 2010, "99"),
                 (1, "045", 2011, "(D)"), (1, "173", 2011, "30"),
                 (1, "045", 2012, "40"), (2, "045", 2012, "41"), (1, "173", 2012, "40")]
        crops += [(1, county, year, value) for year in range(2013, 2019)
                  for county, value in (("045", "36" if year < 2016 else "44"), ("173", "44" if year < 2016 else "36"))]
        spring = [("20045", day, 30 if year < 2016 else 0) for year in range(2013, 2019) for day in sorted(research.spring_weeks(year))]
        spring += [("20045", day, 5) for day in sorted(research.spring_weeks(2011))[1:]]
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.archive(root, """
                CREATE TABLE kfm_sql_sources(file_id,source_id,state,source_path,sha256,source_url,receipt_json);
                INSERT INTO kfm_sql_sources VALUES
                    (1,'usda-nass-quickstats','complete','legacy/nass-a.csv','a','https://quickstats.nass.usda.gov/a','{}'),
                    (2,'usda-nass-quickstats','complete','legacy/nass-b.csv','b','https://quickstats.nass.usda.gov/b','{}'),
                    (3,'usda-nass-quickstats','superseded','legacy/nass-c.csv','c','https://quickstats.nass.usda.gov/c','{}'),
                    (4,'usdm-county-statistics','complete','legacy/usdm-d.csv','d','https://droughtmonitor.unl.edu/d','{}');
                CREATE TABLE kfm_nass_quickstats(
                    file_id,county_ansi,year INTEGER,commodity_desc,short_desc,value,state_fips_code,agg_level_desc,
                    source_desc,freq_desc,reference_period_desc,domain_desc,domaincat_desc,prodn_practice_desc,util_practice_desc
                );
                CREATE INDEX kfm_nass_quickstats_commodity ON kfm_nass_quickstats(commodity_desc,year);
                CREATE TABLE kfm_usdm_county_stats(file_id,fips,map_date,d2,measure,statistic_format_id);
            """)
            with sqlite3.connect(root / research.OBS) as db:
                db.executemany("INSERT INTO kfm_nass_quickstats VALUES(?,?,?,'WHEAT',?,?,'20',?,?,?,?,?,?,?,?)",
                               [(file_id, county, year, research.WHEAT_YIELD, value, *filters) for file_id, county, year, value in crops])
                db.executemany("INSERT INTO kfm_usdm_county_stats VALUES(4,?,?,?,'area_percent',1)", spring)
            douglas = research.wheat_history(root, "20045")
            sedgwick = research.wheat_history(root, "20173")
            again = research.wheat_history(root, "20045")
            request = SimpleNamespace(guard=Mock(return_value=True), respond=Mock())
            store = SimpleNamespace(kfm_root=root, check_volume=Mock())
            for query in ("fips=20045", "fips=2004", "fips=20045&fips=20173", "fips=20999"):
                research.dispatch(request, "GET", store, urlsplit("/api/workspace/research/wheat-county?" + query))
        years = {entry["year"]: entry for entry in douglas["years"]}
        self.assertEqual(douglas["schema"], "kfm.wheat-county-history/v1")
        self.assertEqual((years[2010]["yield"], years[2010]["rank"], years[2010]["kansasMedian"], years[2010]["relative"]), (50, 1, 45, 111.1))
        self.assertEqual(years[2010]["countiesReporting"], 2)
        self.assertEqual((years[2011]["yield"], years[2011]["yieldStatus"], years[2011]["rank"]), (None, "(D)", None))
        self.assertEqual((years[2011]["kansasMedian"], years[2011]["countiesReporting"]), (30, 1))
        self.assertEqual((years[2011]["drought"], years[2011]["droughtWeeks"]), (None, years[2011]["expectedWeeks"] - 1))
        self.assertEqual((years[2012]["yieldStatus"], years[2012]["countiesReporting"]), ("Conflicting estimates", 1))
        self.assertEqual((years[2013]["relative"], years[2013]["rank"], years[2013]["drought"]), (90.0, 2, 30))
        self.assertEqual(years[2009]["yieldStatus"], "No estimate in this capture")
        self.assertEqual(douglas["springContrast"], {"withDrought": {"years": 3, "meanRelative": 90.0},
                                                     "withoutDrought": {"years": 3, "meanRelative": 110.0}})
        self.assertIsNone(sedgwick["springContrast"])
        self.assertEqual({entry["year"]: entry["rank"] for entry in sedgwick["years"] if entry["rank"]}[2011], 1)
        self.assertEqual(again["years"], douglas["years"])
        self.assertEqual({row["fileId"] for row in douglas["sources"]["yield"]}, {1, 2})
        self.assertEqual({row["fileId"] for row in douglas["sources"]["drought"]}, {4})
        statuses = [call.args[0] for call in request.respond.call_args_list]
        self.assertEqual(statuses, [200, 404, 400, 400])

    def test_precipitation_history_totals_comparable_months_and_ranks_complete_years(self):
        research.clear_cache()
        self.addCleanup(research.clear_cache)
        grids, stats = [], []
        def grid(path, mean, cells=100, processed="2026-11-01T00:00:00+00:00", county="20045"):
            ident = len(grids) + 1
            grids.append((ident, path, f"{ident:064x}", 1000, f"legacy/{ident}.tif", processed, "Millimeters", "complete"))
            stats.append((ident, county, mean, cells, ""))
        monthly = "time_series/us/an/800m/ppt/monthly/"
        for month in range(1, 13):
            grid(f"normals/us/800m/ppt/monthly/prism_ppt_us_30s_2020{month:02}_avg_30y.zip", 10)
            grid(f"{monthly}2020/prism_ppt_us_30s_2020{month:02}.zip", 15)
            grid(f"{monthly}2021/prism_ppt_us_30s_2021{month:02}.zip", 5)
            if month < 12:
                grid(f"{monthly}2022/prism_ppt_us_30s_2022{month:02}.zip", 10)
            grid(f"{monthly}2023/prism_ppt_us_30s_2023{month:02}.zip", 10, cells=99 if month == 6 else 100)
            grid(f"{monthly}1999/prism_ppt_us_30s_1999{month:02}.zip", 10)
        # A newer edition of one 2021 month replaces the older one; other folders and mismatched names are ignored.
        grid(f"{monthly}2021/prism_ppt_us_30s_202101.zip", 17, processed="2026-11-02T00:00:00+00:00")
        grid(f"{monthly}2019/prism_ppt_us_30s_202001.zip", 900)
        grid("time_series/us/an/4km/ppt/monthly/2020/prism_ppt_us_25m_202001.zip", 900)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.archive(root, """
                CREATE TABLE kfm_prism_grids(grid_id,source_path,source_sha256,source_bytes,raster_path,processed_at,unit,state);
                CREATE TABLE kfm_prism_county_stats(grid_id,county_geoid,mean,valid_pixels,quality_flag);
            """)
            with sqlite3.connect(root / research.OBS) as db:
                db.executemany("INSERT INTO kfm_prism_grids VALUES(?,?,?,?,?,?,?,?)", grids)
                db.executemany("INSERT INTO kfm_prism_county_stats VALUES(?,?,?,?,?)", stats)
            history = research.precipitation_history(root, "20045")
            request = SimpleNamespace(guard=Mock(return_value=True), respond=Mock())
            store = SimpleNamespace(kfm_root=root, check_volume=Mock())
            for query in ("fips=20045", "fips=045", "fips=20999"):
                research.dispatch(request, "GET", store, urlsplit("/api/workspace/research/precipitation-history?" + query))
        years = {entry["year"]: entry for entry in history["years"]}
        self.assertEqual(sorted(years), [2020, 2021, 2022, 2023])
        self.assertEqual((years[2020]["totalMm"], years[2020]["normalMm"], years[2020]["percentOfNormal"], years[2020]["rank"]),
                         (180, 120, 150, 1))
        self.assertEqual((years[2021]["totalMm"], years[2021]["departureMm"], years[2021]["rank"]), (72, -48, 2))
        self.assertEqual((years[2022]["months"], years[2022]["complete"], years[2022]["totalMm"]), (11, False, 110))
        self.assertNotIn("rank", years[2022])
        self.assertEqual((years[2023]["months"], years[2023]["percentOfNormal"]), (11, 100))
        self.assertEqual(history["completeYears"], 2)
        self.assertEqual(len([row for row in history["sources"] if row["product"] == "1991–2020 normal"]), 12)
        self.assertEqual([call.args[0] for call in request.respond.call_args_list], [200, 404, 400])

    def test_studio_overview_starts_with_research_questions_and_every_workspace(self):
        shell = (Path(research.__file__).parent / "local-web/studio-shell.html").read_text()
        overview = shell[shell.index('id="overview-view"'):shell.index('id="recovery-view"')]
        self.assertIn('id="question-grid"', overview)
        for href in ("/research", "/working-data", "/library", "/", "/recovery", "/account/password"):
            self.assertIn(f'class="module" href="{href}"', overview)
        script = (Path(research.__file__).parent / "local-web/studio-ui.js").read_text()
        self.assertIn("/api/workspace/research/overview", script)
        self.assertIn("Promise.allSettled", script)

    def test_research_tables_export_csv_and_charts_read_out_each_month(self):
        web = Path(research.__file__).parent / "local-web"
        html, script = (web / "research.html").read_text(), (web / "research.js").read_text()
        for button in ("research-csv", "river-csv", "sample-csv", "sample-history-csv", "harvest-csv", "harvest-history-csv",
                       "research-year-prev", "research-year-next"):
            self.assertIn(f'id="{button}"', html)
        self.assertIn('text/csv;charset=utf-8', script)
        # Provider text cannot become a spreadsheet formula; negative numbers stay numeric.
        self.assertIn("if (/^[=+\\-@\\t\\r]/.test(text) && !/^-?\\d/.test(text)) text = \"'\" + text;", script)
        for chart in ("plot(rows, key, measure, peer)", "precipitationPlot(rows, other?.measures.precip ? peer : null)",
                      "riverPlot(data.months)", "historyPlot(years, data.year, peer)",
                      "wheatHistoryPlot(years, selected)", "sampleHistoryPlot(entries, selected, history, history.trend)",
                      "precipitationHistoryPlot(years, data.year)", "flowHistoryPlot(years, data.year, reference)", "flowHistoryPlot(years, data.year, lowReference, FLOW_SERIES.low)", "climateYearsPlot(years, data.year)", "peaksPlot(entries, data.year)", "groundwaterPlot(entries, data.year, well.trend)",
                      "eventYearsPlot(years, data.year, {key: \"air\"", "eventYearsPlot(years, data.year, {key: \"flood\""):
            self.assertIn("readout(" + chart, script)
        self.assertIn("ui.series.append(eventsHistoryCard(data), groundwaterCard(data));", script)
        self.assertIn("flowHistory(data), riverPeaks(data), riverClimate(data));", script)

    def test_county_comparison_reuses_the_county_route_for_the_same_year(self):
        web = Path(research.__file__).parent / "local-web"
        html, script = (web / "research.html").read_text(), (web / "research.js").read_text()
        self.assertIn('id="research-compare"', html)
        self.assertIn('<option value="">No comparison</option>', html)
        # The comparison is the existing read-only county answer for the same year, never the selected county itself.
        self.assertIn('if (!fips || fips === selection.fips) return Promise.resolve(null);', script)
        self.assertIn('read("county?" + new URLSearchParams({fips, year: selection.year}), signal).catch(() => null)', script)
        self.assertIn("other.year === data.year && other.county.fips !== data.county.fips", script)
        self.assertIn('bookmark({compare: ui.compare.value || null})', script)
        for column in ("compare_fips", "compare_drought_d2_area_pct", "compare_precip_departure_mm",
                       "compare_air_pct_days_over_100", "compare_flood_reports"):
            self.assertIn(f'"{column}"', script)
        for chart in ("plot(rows, key, measure, peer)", "historyPlot(years, data.year, peer)"):
            self.assertIn(chart, script)

    def test_research_uses_workspace_guard_and_rejects_writes(self):
        request = SimpleNamespace(guard=Mock(return_value=False), respond=Mock())
        store = SimpleNamespace(kfm_root=Path("/unused"), check_volume=Mock())
        path = urlsplit("/api/workspace/research/county?fips=20045&year=2025")
        research.dispatch(request, "GET", store, path)
        request.guard.assert_called_once_with(header="X-KFM-Session")
        request.respond.assert_not_called()
        store.check_volume.assert_not_called()
        request.guard.return_value = True
        research.dispatch(request, "POST", store, path)
        self.assertEqual(request.respond.call_args.args[0], 405)
        store.check_volume.assert_not_called()

    def test_research_uses_the_shared_workspace_and_normal_links(self):
        html = page("research")
        self.assertIn('aria-current="page" id="research-nav"', html)
        self.assertIn('href="/working-data"', html)
        self.assertIn('href="/library"', html)
        self.assertIn('src="/workspace/research.js"', html)
        self.assertIn("https://kansasfrontiermatrix.com/labs/observatory", html)
