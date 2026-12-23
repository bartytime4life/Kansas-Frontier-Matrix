package kfm.heritage.consult_first

# Consult-first gate. Before a heritage layer moves from internal to public,
# every Tribal Nation that HUD's Tribal Directory Assessment Tool (TDAT) lists
# for each county the layer touches must have either:
#   - a ReviewRecord for this layer (decision APPROVED, APPROVED_WITH_CHANGES or
#     NO_OBJECTION), or
#   - a documented request with no response after the consultation window.
#
# The window (in days) must be set by an ADR agreed with the Nations. Until then
# data.kfm.heritage_data.config.consult_window_days is null and the "no response" path
# cannot pass, so only an actual review opens the gate. A county with no TDAT
# list on file also blocks the move (fail closed).
#
# Request shape:
#   transition: {from: "internal", to: "public"}
#   layer:      {id, heritage: true, county_fips: ["20045", ...]}
#   reviews:    [{kind: "tribal_review", nation, layer_id, decision}]
#   requests:   [{nation, layer_id, sent_on, days_without_response}]

citation := "KFM consult-first gate (window pending ADR with Tribal Nations)"

moving_public if {
	input.layer.heritage == true
	input.transition.to == "public"
}

tdat := object.get(data.kfm.heritage_data, "tdat_nations_by_county", {})

window := object.get(object.get(data.kfm.heritage_data, "config", {}), "consult_window_days", null)

reviewed(nation) if {
	some review in input.reviews
	review.kind == "tribal_review"
	review.nation == nation
	review.layer_id == input.layer.id
	review.decision in {"APPROVED", "APPROVED_WITH_CHANGES", "NO_OBJECTION"}
}

no_response_documented(nation) if {
	is_number(window)
	some request in input.requests
	request.nation == nation
	request.layer_id == input.layer.id
	request.days_without_response >= window
}

nation_cleared(nation) if reviewed(nation)

nation_cleared(nation) if no_response_documented(nation)

deny contains msg if {
	moving_public
	count(object.get(input.layer, "county_fips", [])) == 0
	msg := sprintf("CONSULT_FIRST_NO_COUNTIES: a heritage layer must list the counties it touches before it can go public (%s)", [citation])
}

deny contains msg if {
	moving_public
	some county in input.layer.county_fips
	not tdat[county]
	msg := sprintf("CONSULT_FIRST_TDAT_UNKNOWN: no TDAT nation list on file for county %s (%s)", [county, citation])
}

deny contains msg if {
	moving_public
	some county in input.layer.county_fips
	some nation in tdat[county]
	not nation_cleared(nation)
	msg := sprintf("CONSULT_FIRST_PENDING: %s has no review or documented no-response for county %s (%s)", [nation, county, citation])
}

deny contains msg if {
	moving_public
	not is_number(window)
	some request in input.requests
	request.layer_id == input.layer.id
	not reviewed(request.nation)
	msg := sprintf("CONSULT_FIRST_WINDOW_UNSET: the no-response window is not set yet, so %s must answer before this layer goes public (%s)", [request.nation, citation])
}

default allow := false

allow if count(deny) == 0
