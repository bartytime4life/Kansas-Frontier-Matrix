package kfm.heritage.arpa_470hh

import data.kfm.heritage.common

# Archaeological Resources Protection Act, 16 U.S.C. 470hh(a): information on the
# nature and location of archaeological resources on public or Indian lands may
# not be made available to the public unless the federal land manager finds it
# would not create a risk of harm.

citation := "16 U.S.C. 470hh(a)"

archaeological_kinds := {"archeological_site", "archaeological_site", "site_candidate", "archaeological_resource"}

covered_land := {"federal", "tribal", "indian_trust"}

manager_finding if input.feature.federal_manager_no_harm_finding == true

deny contains msg if {
	input.feature.kind in archaeological_kinds
	input.feature.land_status in covered_land
	common.public_audience
	not manager_finding
	msg := sprintf("ARPA_470HH_LOCATION: nature and location of archaeological resources on public or Indian lands are withheld without a federal no-harm finding (%s)", [citation])
}

default allow := false

allow if count(deny) == 0
