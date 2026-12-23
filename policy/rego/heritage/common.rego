package kfm.heritage.common

# Shared helpers for the heritage policy pack. PROPOSED_INACTIVE: these modules
# decide on a declared request only. They do not geocode, measure distances,
# verify identity or contact anyone; callers must supply those facts.
#
# Request shape (all fields optional unless a module says otherwise):
#   audience:  "public" | "internal" | "steward" | "landowner"
#   action:    "publish" | "serve" | "export" | "exhibit" | "research" | "display"
#   feature:   {kind, precision, land_status, species_status, source_agency,
#               parcel_id, cultural_item, near_cemetery_m, near_boarding_school_m}
#   requester: {identity_proofed, parcels}
#   consent:   {fpic, from}

# Only internal and steward audiences are privileged. Everything else, including
# "landowner" and a missing audience, is treated as public (fail closed). The
# landowner exception lives in kora_a57 alone and is deferred.
privileged_audience if input.audience == "internal"

privileged_audience if input.audience == "steward"

public_audience if not privileged_audience

exact_location if input.feature.precision == "exact"

# Missing precision is treated as exact (fail closed).
exact_location if not input.feature.precision
