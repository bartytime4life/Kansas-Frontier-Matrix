package kfm.heritage.do_not_dig

import data.kfm.heritage.common

# "Do not dig" protection. A LiDAR, aerial or other remote-sensing anomaly tile
# that lies near a historic cemetery or a boarding-school site is left out of
# public candidate layers by default, because it may mark an unmarked grave.
# Callers supply the distances (metres) to the nearest cemetery and school site.
# A missing distance counts as near (fail closed).
#
# Basis: K.S.A. 75-2741 et seq. (unmarked burials) and K.S.A. 45-221(a)(36).
# The buffer is a KFM choice, kept in data.kfm.heritage_data.config.do_not_dig_buffer_m.

citation := "K.S.A. 75-2741 et seq.; K.S.A. 45-221(a)(36)"

anomaly_kinds := {"lidar_anomaly", "aerial_anomaly", "remote_sensing_anomaly", "anomaly_candidate"}

default buffer_m := 1000

buffer_m := data.kfm.heritage_data.config.do_not_dig_buffer_m

near(distance) if not is_number(distance)

near(distance) if {
	is_number(distance)
	distance <= buffer_m
}

override_ok if {
	some review in input.reviews
	review.kind == "do_not_dig_override"
	review.decision == "APPROVED"
	review.subject == input.feature.id
	review.tribal_review_ref != ""
}

deny contains msg if {
	input.feature.kind in anomaly_kinds
	common.public_audience
	near(object.get(input.feature, "near_cemetery_m", null))
	not override_ok
	msg := sprintf("DO_NOT_DIG_NEAR_CEMETERY: anomaly tiles within %v m of a historic cemetery stay out of public layers (%s)", [buffer_m, citation])
}

deny contains msg if {
	input.feature.kind in anomaly_kinds
	common.public_audience
	near(object.get(input.feature, "near_boarding_school_m", null))
	not override_ok
	msg := sprintf("DO_NOT_DIG_NEAR_BOARDING_SCHOOL: anomaly tiles within %v m of a boarding-school site stay out of public layers (%s)", [buffer_m, citation])
}

default allow := false

allow if count(deny) == 0
