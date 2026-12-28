#!/bin/sh
# The browser suite against the released engine (WEB-TEST-001, WEB-A11Y-001).
# Usage: sh scripts/e2e.sh [local [PLAYWRIGHT ARGS...]]   the whole suite on this machine
#        sh scripts/e2e.sh prepare                        CI: secrets to GITHUB_ENV, engine image
#        sh scripts/e2e.sh seed                           CI: the synthetic household and its users
# E2E_KEEP=1 leaves a local stack up. The next local run replaces it.
set -eu

ROOT="$(CDPATH='' cd -- "$(dirname "$0")/.." && pwd)"
cd "${ROOT}"
CACHE="${XDG_CACHE_HOME:-${HOME}/.cache}/moneta-web-ci"
SECRETS="E2E_DB_PASSWORD E2E_SESSION_SECRET E2E_IDENTIFIER_KEY E2E_PASSWORD"

secret() {
	od -An -N32 -tx1 /dev/urandom | tr -d ' \n'
}

lock() {
	python3 -c 'import json, sys; lock = json.load(open("vendor/moneta/contract.lock.json")); print({"repository": lock["repository"], "tag": lock["tag"], "sha256": lock["files"][0]["sha256"]}[sys.argv[1]])' "$1"
}

# The engine that the client was generated for, built from its public source. Its OpenAPI
# document has to be the vendored one, so a tag that moved does not pass.
engine_image() {
	repository="$(lock repository)"
	tag="$(lock tag)"
	contract="$(lock sha256)"
	if [ "$(docker image inspect --format '{{index .Config.Labels "e2e.contract"}}' moneta-engine:e2e 2>/dev/null || true)" = "${tag} ${contract}" ]; then
		echo "moneta-engine:e2e is ${tag} already"
		return
	fi
	# Below the home folder, which Docker Desktop shares with containers.
	mkdir -p "${CACHE}"
	source="$(mktemp -d "${CACHE}/engine.XXXXXX")"
	git -C "${source}" init -q
	git -C "${source}" fetch -q --depth 1 "https://github.com/${repository}.git" "refs/tags/${tag}"
	git -C "${source}" checkout -q --detach FETCH_HEAD
	echo "${contract}  ${source}/openapi.json" | sha256sum --check --quiet
	docker build --quiet --label "e2e.contract=${tag} ${contract}" --tag moneta-engine:e2e "${source}"
	rm -rf "${source}"
}

seed() {
	: "${E2E_PASSWORD:?}"
	printf '%s\n' "${E2E_PASSWORD}" | docker compose run --rm -T --no-deps api seed-demo --synthetic ada
	printf '%s\n' "${E2E_PASSWORD}" | docker compose run --rm -T --no-deps api user create bia
}

prepare() {
	for name in ${SECRETS}; do
		value="$(secret)"
		echo "::add-mask::${value}"
		echo "${name}=${value}" >>"${GITHUB_ENV:?}"
	done
	engine_image
}

finish() {
	status=$?
	if [ "${status}" -ne 0 ]; then
		docker compose logs --no-color --tail 40 >&2 || true
	fi
	if [ -z "${E2E_KEEP:-}" ]; then
		docker compose down --volumes --remove-orphans --timeout 20 >/dev/null 2>&1 || true
	fi
	exit "${status}"
}

run_local() {
	COMPOSE_FILE="${ROOT}/e2e/compose.yml"
	COMPOSE_PROJECT_NAME=moneta-web-e2e
	# Any free port. The browser joins the network of the edge, so it does not use this one.
	E2E_PORT=0
	export COMPOSE_FILE COMPOSE_PROJECT_NAME E2E_PORT
	for name in ${SECRETS}; do
		export "${name}=$(secret)"
	done
	image="$(sed -n 's/^ *playwright_image: *//p' .github/workflows/e2e.yml)"
	engine_image
	docker compose down --volumes --remove-orphans --timeout 20 >/dev/null 2>&1 || true
	trap finish EXIT
	trap 'exit 130' INT TERM
	docker compose up --detach --build --wait --wait-timeout 300
	seed
	# The host network of Docker Desktop is not this machine, so the browser shares the network
	# of the edge. There, localhost is the edge.
	docker run --rm --init --ipc host --network "container:$(docker compose ps --quiet edge)" \
		--user "$(id -u):$(id -g)" --memory 4g --env HOME=/tmp --env CI=true --env PLAYWRIGHT_HTML_OPEN=never \
		--env BASE_URL=http://localhost:8080 --env E2E_PASSWORD --env E2E_WORKERS \
		--volume "${ROOT}:${ROOT}" --workdir "${ROOT}" "${image}" \
		npx --no-install playwright test --config e2e/playwright.config.ts "$@"
}

command="${1:-local}"
[ "$#" -eq 0 ] || shift
case "${command}" in
local) run_local "$@" ;;
prepare) prepare ;;
seed) seed ;;
*)
	sed -n '2,7s/^# //p' "$0" >&2
	exit 2
	;;
esac
