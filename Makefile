PORT ?= 8000

.PHONY: run
run: ## Serve the site and open it in the browser
	@uv run --locked serve.py $(PORT)
