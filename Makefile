PORT ?= 8000

.PHONY: run test
run: ## Serve the site and open it in the browser
	@python3 serve.py $(PORT)

test: ## Run the tests (needs Node 22 or newer)
	@node --test
