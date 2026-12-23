package kfm.heritage.unmarked_burials

# Kansas Unmarked Burial Sites Preservation Act, K.S.A. 75-2741 et seq.: unmarked
# human burials, skeletal remains and associated funerary objects are protected,
# and disturbing them is unlawful without the board's permission. KFM never
# serves the location of an unmarked burial, human remains or funerary objects to
# anyone outside steward review, at any precision.

citation := "K.S.A. 75-2741 et seq."

burial_kinds := {"unmarked_burial", "human_remains", "funerary_object", "boarding_school_burial"}

steward_audience if input.audience == "steward"

deny contains msg if {
	input.feature.kind in burial_kinds
	not steward_audience
	msg := sprintf("KS_UNMARKED_BURIAL: unmarked burial and human-remains locations are never released (%s)", [citation])
}

default allow := false

allow if count(deny) == 0
