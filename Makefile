PORT ?= 8000

.PHONY: run
run: ## Serve the site and open it in the browser
	@python3 serve.py $(PORT)
