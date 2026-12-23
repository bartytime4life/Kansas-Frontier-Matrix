package kfm.heritage.kora_a57

import data.kfm.heritage.common

# Kansas Open Records Act, K.S.A. 45-221(a)(57) (added 2026): records of the
# Kansas Department of Wildlife and Parks on the precise location of a species
# listed as threatened or endangered under federal law, or as threatened,
# endangered or in need of conservation under Kansas law, may be withheld. It
# does not apply when a landowner (or their lessee or designee) asks for records
# about their own property.
#
# KFM's landowner self-view is DEFERRED: it needs identity proofing that KFM does
# not have, so the landowner path stays closed until data.kfm.heritage_data.config
# sets landowner_self_view_enabled to true by an owner decision.

citation := "K.S.A. 45-221(a)(57)"

listed_status := {"federal_threatened", "federal_endangered", "ks_threatened", "ks_endangered", "ks_sinc"}

covered if {
	input.feature.kind == "species_occurrence"
	input.feature.species_status in listed_status
}

self_view_enabled if data.kfm.heritage_data.config.landowner_self_view_enabled == true

landowner_own_parcel if {
	input.audience == "landowner"
	input.requester.identity_proofed == true
	input.feature.parcel_id in input.requester.parcels
}

deny contains msg if {
	covered
	common.exact_location
	input.audience != "internal"
	input.audience != "steward"
	not landowner_own_parcel
	msg := sprintf("KORA_A57_LISTED_SPECIES_LOCATION: precise locations of listed species are withheld (%s)", [citation])
}

deny contains msg if {
	covered
	common.exact_location
	landowner_own_parcel
	not self_view_enabled
	msg := sprintf("KORA_A57_LANDOWNER_SELF_VIEW_DEFERRED: the landowner exception needs identity proofing, which KFM does not offer yet (%s)", [citation])
}

default allow := false

allow if count(deny) == 0
