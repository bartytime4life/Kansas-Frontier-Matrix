package kfm.heritage.kora_a36

import data.kfm.heritage.common

# Kansas Open Records Act, K.S.A. 45-221(a)(36): a public agency may withhold
# "information that would reveal the precise location of an archeological site".
# KFM mirrors that: no exact archeological site location goes to a public audience.

citation := "K.S.A. 45-221(a)(36)"

archeological_kinds := {"archeological_site", "archaeological_site", "site_candidate"}

deny contains msg if {
	input.feature.kind in archeological_kinds
	common.public_audience
	common.exact_location
	msg := sprintf("KORA_A36_PRECISE_SITE_LOCATION: precise archeological site locations are not released publicly (%s)", [citation])
}

default allow := false

allow if count(deny) == 0
