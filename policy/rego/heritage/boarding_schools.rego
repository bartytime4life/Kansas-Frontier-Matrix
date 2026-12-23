package kfm.heritage.boarding_schools

import data.kfm.heritage.common

# Federal Indian boarding schools in Kansas (the Interior Department's Federal
# Indian Boarding School Initiative, 2022, lists 12 Kansas schools at 14 sites).
# - The school sites themselves may be shown.
# - Burial locations at or near a boarding school are always denied, for every
#   audience including stewards: KFM does not hold or serve them.
# - Narrative context for a school (Haskell first) is published only with a
#   recorded tribal review.

citation := "Federal Indian Boarding School Initiative Investigative Report (U.S. DOI, 2022); K.S.A. 75-2741 et seq."

deny contains msg if {
	input.feature.kind == "boarding_school_burial"
	msg := sprintf("BOARDING_SCHOOL_BURIAL_DENY: boarding-school burial locations are never held or served (%s)", [citation])
}

deny contains msg if {
	input.feature.kind == "boarding_school_site"
	input.feature.precision == "burial"
	msg := sprintf("BOARDING_SCHOOL_BURIAL_DENY: a school site may not carry burial locations (%s)", [citation])
}

tribal_review_ok if {
	some review in input.reviews
	review.kind == "tribal_review"
	review.decision in {"APPROVED", "APPROVED_WITH_CHANGES"}
	review.subject == input.feature.id
}

deny contains msg if {
	input.feature.kind == "boarding_school_context"
	not common.privileged_audience
	not tribal_review_ok
	msg := sprintf("BOARDING_SCHOOL_CONTEXT_NEEDS_TRIBAL_REVIEW: school history text is published only after a recorded tribal review (%s)", [citation])
}

default allow := false

allow if count(deny) == 0
