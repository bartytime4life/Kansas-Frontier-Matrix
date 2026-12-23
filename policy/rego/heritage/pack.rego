package kfm.heritage.pack

import data.kfm.heritage

# One decision over every module in the heritage pack.

deny_reasons := sort([msg |
	some module in [
		heritage.kora_a36.deny,
		heritage.kora_a57.deny,
		heritage.unmarked_burials.deny,
		heritage.arpa_470hh.deny,
		heritage.nagpra_duty_of_care.deny,
		heritage.boarding_schools.deny,
		heritage.do_not_dig.deny,
		heritage.consult_first.deny,
	]
	some msg in module
])

default allow := false

allow if count(deny_reasons) == 0

decision := {"allow": allow, "deny_reasons": deny_reasons}
