#!/bin/sh
# SC-DEP-003: a deviation ends on its review date. After that day this check fails, so the
# pipeline stays red until somebody removes the entry or decides on a new date.
# Usage: check-review-dates.sh [YYYY-MM-DD]   The date is today unless one is named.
set -eu

FILE="$(git rev-parse --show-toplevel)/docs/guardrail-deviations.yml"
today="${1:-$(date -u +%Y-%m-%d)}"

awk -v today="${today}" '
	/^[[:space:]]*#/ { next }
	$1 == "-" && $2 == "id:" { id = $3; entries++ }
	$1 == "review:" {
		dated++
		if ($2 !~ /^[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]$/) { print id ": the review date " $2 " is not YYYY-MM-DD"; bad = 1 }
		else if ($2 < today) { print id ": the review date " $2 " has passed. Remove the deviation or decide on a new date."; bad = 1 }
		else print id ": review on " $2
	}
	END {
		if (entries != dated) { print "a deviation has no review date"; bad = 1 }
		exit bad
	}
' "${FILE}"
