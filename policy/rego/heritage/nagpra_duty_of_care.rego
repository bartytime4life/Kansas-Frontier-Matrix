package kfm.heritage.nagpra_duty_of_care

# NAGPRA regulations, 43 CFR 10.1(d) (duty of care): before any exhibition of,
# access to, or research on human remains or cultural items, obtain free, prior,
# and informed consent from lineal descendants, Indian Tribes, or Native Hawaiian
# organizations. KFM treats showing images, records or 3D models of such items as
# access, and requires recorded consent first.

citation := "43 CFR 10.1(d)"

covered_kinds := {"human_remains", "funerary_object", "sacred_object", "object_of_cultural_patrimony", "cultural_item"}

access_actions := {"exhibit", "display", "research", "publish", "serve", "export"}

has_fpic if {
	input.consent.fpic == true
	count(input.consent.from) > 0
}

deny contains msg if {
	input.feature.kind in covered_kinds
	input.action in access_actions
	not has_fpic
	msg := sprintf("NAGPRA_FPIC_REQUIRED: exhibition, access or research on human remains or cultural items needs recorded free, prior and informed consent (%s)", [citation])
}

default allow := false

allow if count(deny) == 0
