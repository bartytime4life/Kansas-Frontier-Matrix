package kfm.heritage.heritage_test

import data.kfm.heritage.arpa_470hh
import data.kfm.heritage.boarding_schools
import data.kfm.heritage.consult_first
import data.kfm.heritage.do_not_dig
import data.kfm.heritage.kora_a36
import data.kfm.heritage.kora_a57
import data.kfm.heritage.nagpra_duty_of_care
import data.kfm.heritage.pack
import data.kfm.heritage.unmarked_burials

fixture_data := {
	"config": {"consult_window_days": null, "do_not_dig_buffer_m": 1000, "landowner_self_view_enabled": false},
	"tdat_nations_by_county": {"20999": ["Example Nation A", "Example Nation B"]},
}

has_code(reasons, code) if {
	some msg in reasons
	startswith(msg, code)
}

# --- K.S.A. 45-221(a)(36) ---

test_a36_generalized_public_allowed if {
	kora_a36.allow with input as {"audience": "public", "feature": {"kind": "archeological_site", "precision": "generalized"}}
}

test_a36_exact_public_denied_with_citation if {
	reasons := kora_a36.deny with input as {"audience": "public", "feature": {"kind": "archeological_site", "precision": "exact"}}
	has_code(reasons, "KORA_A36_PRECISE_SITE_LOCATION")
	some msg in reasons
	contains(msg, "K.S.A. 45-221(a)(36)")
}

test_a36_missing_audience_is_public if {
	not kora_a36.allow with input as {"feature": {"kind": "archeological_site", "precision": "exact"}}
}

# --- K.S.A. 45-221(a)(57) ---

test_a57_listed_exact_public_denied if {
	reasons := kora_a57.deny with input as {"audience": "public", "feature": {"kind": "species_occurrence", "species_status": "federal_endangered", "precision": "exact"}}
	has_code(reasons, "KORA_A57_LISTED_SPECIES_LOCATION")
}

test_a57_landowner_deferred_by_default if {
	req := {"audience": "landowner", "requester": {"identity_proofed": true, "parcels": ["p1"]}, "feature": {"kind": "species_occurrence", "species_status": "ks_threatened", "precision": "exact", "parcel_id": "p1"}}
	reasons := kora_a57.deny with input as req with data.kfm.heritage_data as fixture_data
	has_code(reasons, "KORA_A57_LANDOWNER_SELF_VIEW_DEFERRED")
}

test_a57_landowner_allowed_only_when_enabled if {
	req := {"audience": "landowner", "requester": {"identity_proofed": true, "parcels": ["p1"]}, "feature": {"kind": "species_occurrence", "species_status": "ks_threatened", "precision": "exact", "parcel_id": "p1"}}
	enabled := object.union(fixture_data, {"config": object.union(fixture_data.config, {"landowner_self_view_enabled": true})})
	kora_a57.allow with input as req with data.kfm.heritage_data as enabled
}

test_a57_landowner_other_parcel_denied if {
	req := {"audience": "landowner", "requester": {"identity_proofed": true, "parcels": ["p1"]}, "feature": {"kind": "species_occurrence", "species_status": "ks_threatened", "precision": "exact", "parcel_id": "p2"}}
	enabled := object.union(fixture_data, {"config": object.union(fixture_data.config, {"landowner_self_view_enabled": true})})
	reasons := kora_a57.deny with input as req with data.kfm.heritage_data as enabled
	has_code(reasons, "KORA_A57_LISTED_SPECIES_LOCATION")
}

# --- K.S.A. 75-2741 et seq. ---

test_unmarked_burial_denied_at_any_precision if {
	not unmarked_burials.allow with input as {"audience": "public", "feature": {"kind": "unmarked_burial", "precision": "county"}}
	not unmarked_burials.allow with input as {"audience": "internal", "feature": {"kind": "human_remains"}}
}

test_unmarked_burial_steward_review_allowed if {
	unmarked_burials.allow with input as {"audience": "steward", "feature": {"kind": "unmarked_burial"}}
}

# --- 16 U.S.C. 470hh ---

test_arpa_federal_denied_without_finding if {
	reasons := arpa_470hh.deny with input as {"audience": "public", "feature": {"kind": "archaeological_resource", "land_status": "federal"}}
	has_code(reasons, "ARPA_470HH_LOCATION")
}

test_arpa_private_land_not_covered if {
	arpa_470hh.allow with input as {"audience": "public", "feature": {"kind": "archaeological_resource", "land_status": "private"}}
}

# --- 43 CFR 10.1(d) ---

test_nagpra_display_needs_fpic if {
	not nagpra_duty_of_care.allow with input as {"action": "display", "feature": {"kind": "sacred_object"}}
	nagpra_duty_of_care.allow with input as {"action": "display", "feature": {"kind": "sacred_object"}, "consent": {"fpic": true, "from": ["Example Nation A"]}}
}

# --- Boarding schools ---

test_boarding_school_burial_denied_for_stewards_too if {
	reasons := boarding_schools.deny with input as {"audience": "steward", "feature": {"kind": "boarding_school_burial"}}
	has_code(reasons, "BOARDING_SCHOOL_BURIAL_DENY")
	not unmarked_burials.allow with input as {"audience": "public", "feature": {"kind": "boarding_school_burial"}}
}

test_boarding_school_site_allowed if {
	boarding_schools.allow with input as {"audience": "public", "feature": {"kind": "boarding_school_site", "id": "haskell", "precision": "exact"}}
}

test_boarding_school_context_needs_tribal_review if {
	not boarding_schools.allow with input as {"audience": "public", "feature": {"kind": "boarding_school_context", "id": "c1"}}
	boarding_schools.allow with input as {"audience": "public", "feature": {"kind": "boarding_school_context", "id": "c1"}, "reviews": [{"kind": "tribal_review", "decision": "APPROVED", "subject": "c1"}]}
}

# --- Do not dig ---

test_do_not_dig_near_cemetery_denied if {
	reasons := do_not_dig.deny with input as {"audience": "public", "feature": {"kind": "lidar_anomaly", "id": "t", "near_cemetery_m": 999, "near_boarding_school_m": 50000}}
	has_code(reasons, "DO_NOT_DIG_NEAR_CEMETERY")
}

test_do_not_dig_far_allowed if {
	do_not_dig.allow with input as {"audience": "public", "feature": {"kind": "lidar_anomaly", "id": "t", "near_cemetery_m": 1001, "near_boarding_school_m": 50000}}
}

test_do_not_dig_missing_distance_fails_closed if {
	not do_not_dig.allow with input as {"audience": "public", "feature": {"kind": "lidar_anomaly", "id": "t", "near_cemetery_m": 5000}}
}

test_do_not_dig_override_needs_tribal_ref if {
	base := {"audience": "public", "feature": {"kind": "lidar_anomaly", "id": "t", "near_cemetery_m": 10, "near_boarding_school_m": 50000}}
	without_ref := object.union(base, {"reviews": [{"kind": "do_not_dig_override", "decision": "APPROVED", "subject": "t", "tribal_review_ref": ""}]})
	with_ref := object.union(base, {"reviews": [{"kind": "do_not_dig_override", "decision": "APPROVED", "subject": "t", "tribal_review_ref": "review:1"}]})
	not do_not_dig.allow with input as without_ref
	do_not_dig.allow with input as with_ref
}

# --- Consult first ---

layer_move := {"transition": {"from": "internal", "to": "public"}, "layer": {"id": "L1", "heritage": true, "county_fips": ["20999"]}}

test_consult_first_all_reviewed_allowed if {
	req := object.union(layer_move, {"reviews": [
		{"kind": "tribal_review", "nation": "Example Nation A", "layer_id": "L1", "decision": "NO_OBJECTION"},
		{"kind": "tribal_review", "nation": "Example Nation B", "layer_id": "L1", "decision": "APPROVED"},
	]})
	consult_first.allow with input as req with data.kfm.heritage_data as fixture_data
}

test_consult_first_pending_nation_denied if {
	req := object.union(layer_move, {"reviews": [{"kind": "tribal_review", "nation": "Example Nation A", "layer_id": "L1", "decision": "APPROVED"}]})
	reasons := consult_first.deny with input as req with data.kfm.heritage_data as fixture_data
	has_code(reasons, "CONSULT_FIRST_PENDING")
}

test_consult_first_review_for_other_layer_does_not_count if {
	req := object.union(layer_move, {"reviews": [
		{"kind": "tribal_review", "nation": "Example Nation A", "layer_id": "L9", "decision": "APPROVED"},
		{"kind": "tribal_review", "nation": "Example Nation B", "layer_id": "L1", "decision": "APPROVED"},
	]})
	not consult_first.allow with input as req with data.kfm.heritage_data as fixture_data
}

test_consult_first_no_response_blocked_while_window_unset if {
	req := object.union(layer_move, {
		"reviews": [{"kind": "tribal_review", "nation": "Example Nation A", "layer_id": "L1", "decision": "APPROVED"}],
		"requests": [{"nation": "Example Nation B", "layer_id": "L1", "days_without_response": 400}],
	})
	reasons := consult_first.deny with input as req with data.kfm.heritage_data as fixture_data
	has_code(reasons, "CONSULT_FIRST_WINDOW_UNSET")
}

test_consult_first_no_response_passes_once_window_set if {
	req := object.union(layer_move, {
		"reviews": [{"kind": "tribal_review", "nation": "Example Nation A", "layer_id": "L1", "decision": "APPROVED"}],
		"requests": [{"nation": "Example Nation B", "layer_id": "L1", "days_without_response": 90}],
	})
	windowed := object.union(fixture_data, {"config": object.union(fixture_data.config, {"consult_window_days": 60})})
	consult_first.allow with input as req with data.kfm.heritage_data as windowed
}

test_consult_first_unknown_county_fails_closed if {
	req := {"transition": {"to": "public"}, "layer": {"id": "L1", "heritage": true, "county_fips": ["20001"]}}
	reasons := consult_first.deny with input as req with data.kfm.heritage_data as fixture_data
	has_code(reasons, "CONSULT_FIRST_TDAT_UNKNOWN")
}

test_consult_first_ignores_non_heritage_layers if {
	consult_first.allow with input as {"transition": {"to": "public"}, "layer": {"id": "L2", "heritage": false}}
}

# --- Pack ---

test_pack_collects_every_reason_sorted if {
	req := {"audience": "public", "feature": {"kind": "archeological_site", "land_status": "federal", "precision": "exact"}}
	result := pack.decision with input as req with data.kfm.heritage_data as fixture_data
	result.allow == false
	count(result.deny_reasons) == 2
	result.deny_reasons == sort(result.deny_reasons)
}

test_pack_allows_ordinary_feature if {
	pack.allow with input as {"audience": "public", "feature": {"kind": "county_population", "precision": "county"}}
}

test_missing_audience_fails_closed_in_every_module if {
	not kora_a57.allow with input as {"feature": {"kind": "species_occurrence", "species_status": "federal_endangered", "precision": "exact"}}
	not unmarked_burials.allow with input as {"feature": {"kind": "unmarked_burial"}}
	not boarding_schools.allow with input as {"feature": {"kind": "boarding_school_context", "id": "c1"}}
	not pack.allow with input as {"feature": {"kind": "unmarked_burial"}}
}

test_landowner_is_public_outside_species_exception if {
	owner := {"identity_proofed": true, "parcels": ["p1"]}
	not kora_a36.allow with input as {"audience": "landowner", "requester": owner, "feature": {"kind": "archeological_site", "precision": "exact", "parcel_id": "p1"}}
	not arpa_470hh.allow with input as {"audience": "landowner", "requester": owner, "feature": {"kind": "archaeological_resource", "land_status": "federal", "parcel_id": "p1"}}
	not do_not_dig.allow with input as {"audience": "landowner", "requester": owner, "feature": {"kind": "lidar_anomaly", "id": "t", "near_cemetery_m": 10, "near_boarding_school_m": 50000, "parcel_id": "p1"}}
}

# --- the real county lists from HUD, not the example ones ---

kansas_fips := {format_int(20000 + number, 10) | some number in numbers.range_step(1, 209, 2)}

test_tdat_lists_cover_every_kansas_county if {
	lists := data.kfm.heritage_data.tdat_nations_by_county
	object.keys(lists) == kansas_fips
	count(kansas_fips) == 105
	every nations in lists {
		count(nations) > 0
		count({nation | some nation in nations}) == count(nations)
		every nation in nations { trim_space(nation) == nation; nation != ""}
	}
	regex.match(`^\d{4}-\d{2}-\d{2}$`, data.kfm.heritage_data.tdat_source.read_on)
}

test_real_county_waits_for_every_listed_nation if {
	every county, nations in data.kfm.heritage_data.tdat_nations_by_county {
		reasons := consult_first.deny with input as {"transition": {"from": "internal", "to": "public"}, "layer": {"id": "L1", "heritage": true, "county_fips": [county]}, "reviews": [], "requests": []}
		pending := {msg | some msg in reasons; startswith(msg, "CONSULT_FIRST_PENDING")}
		count(pending) == count(nations)
	}
}

test_silence_never_opens_the_gate_for_a_real_county if {
	nations := data.kfm.heritage_data.tdat_nations_by_county["20045"]
	data.kfm.heritage_data.config.consult_window_days == null
	not consult_first.allow with input as {
		"transition": {"from": "internal", "to": "public"},
		"layer": {"id": "L1", "heritage": true, "county_fips": ["20045"]},
		"reviews": [], "requests": [{"nation": nation, "layer_id": "L1", "days_without_response": 100000} | some nation in nations],
	}
}
