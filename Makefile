.PHONY: install build watch lint format typecheck test check install-hooks

install:
	npm ci

build:
	npm run build

watch:
	npm run watch

lint:
	npm run lint

format:
	npm run format

typecheck:
	npm run typecheck

test:
	npm test

check:
	npm run check

install-hooks:
	git config core.hooksPath .githooks
	chmod +x .githooks/pre-commit
