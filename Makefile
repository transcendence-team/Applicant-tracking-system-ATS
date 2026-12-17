COMPOSE      ?= docker compose
ENV_FILE     := .env
ENV_EXAMPLE  := .env.example
ATS_DIR      := src/ats-service

DB_SERVICE      ?= ats_db
AUTH_DB_SERVICE ?= auth_db

# Load development environment variables.
-include $(ENV_EXAMPLE)
-include $(ENV_FILE)
export

DB_NAME      ?= ats_core_db
DB_USER      ?= ats_admin
DB_PASS      ?= ats_password123
AUTH_DB_NAME ?= auth_service_db
AUTH_DB_USER ?= auth_admin
AUTH_DB_PASS ?= auth_password123

.DEFAULT_GOAL := help

.PHONY: help env up dev down restart build rebuild logs ps \
        clean fclean re db-up db-down db-status \
        db-check db-shell db-logs auth-db-check auth-db-shell \
        install db-generate db-migrate db-deploy db-seed \
        db-studio db-reset ats-test

help: ## Show available make targets
	@awk 'BEGIN {FS = ":.*?## "} /^[a-zA-Z0-9_-]+:.*?## / {printf "  \033[36m%-15s\033[0m %s\n", $$1, $$2}' $(MAKEFILE_LIST)

env:
	@test -f .env || cp .env.example .env

up: env ## Build and start all services
	$(COMPOSE) up -d --build

dev: env ## Start the stack with Next.js Fast Refresh at https://localhost:8443
	$(COMPOSE) -f docker-compose.yml -f docker-compose.dev.yml up -d

down: ## Stop services and keep volumes
	$(COMPOSE) down

restart: ## Restart running services
	$(COMPOSE) restart

build: env ## Build service images
	$(COMPOSE) build

rebuild: env ## Rebuild images without cache
	$(COMPOSE) build --no-cache

logs: ## Follow logs (make logs s=ats-api)
	$(COMPOSE) logs -f $(s)

ps: ## Show service status
	$(COMPOSE) ps

clean: ## Stop services and DELETE volumes
	$(COMPOSE) down -v

fclean: ## Remove services, volumes, and local images
	$(COMPOSE) down --rmi local -v

re: fclean up ## Full reset (DELETES DATABASE DATA)

# ============================================================
# Databases (PostgreSQL ats_db & MongoDB auth_db)
# ============================================================

db-up: env ## Start PostgreSQL and MongoDB and wait until healthy
	$(COMPOSE) up -d $(DB_SERVICE) $(AUTH_DB_SERVICE)
	@echo "Waiting for $(DB_SERVICE)..."
	@i=0; \
	while [ $$i -lt 30 ]; do \
		if $(COMPOSE) exec -T $(DB_SERVICE) \
			pg_isready -U "$(DB_USER)" \
			-d "$(DB_NAME)" >/dev/null 2>&1; then \
			echo "$(DB_SERVICE) is ready!"; \
			exit 0; \
		fi; \
		i=$$((i + 1)); \
		sleep 2; \
	done; \
	$(COMPOSE) ps $(DB_SERVICE) $(AUTH_DB_SERVICE); \
	echo "Database did not become ready. Run: make db-logs"; \
	exit 1

db-down: ## Stop database containers only
	$(COMPOSE) stop $(DB_SERVICE) $(AUTH_DB_SERVICE)

db-status: ## Show database container status
	$(COMPOSE) ps $(DB_SERVICE) $(AUTH_DB_SERVICE)

db-check: ## Check PostgreSQL readiness and list databases
	$(COMPOSE) exec -T $(DB_SERVICE) \
		pg_isready -U "$(DB_USER)" -d "$(DB_NAME)"
	$(COMPOSE) exec -T $(DB_SERVICE) \
		psql -U "$(DB_USER)" -d "$(DB_NAME)" -c '\l'

auth-db-check: ## Check MongoDB readiness
	$(COMPOSE) exec -T $(AUTH_DB_SERVICE) \
		mongosh --quiet -u "$(AUTH_DB_USER)" -p "$(AUTH_DB_PASS)" \
		--authenticationDatabase admin --eval "db.adminCommand('ping').ok"

db-shell: ## Open a PostgreSQL shell in ats_db
	$(COMPOSE) exec $(DB_SERVICE) \
		psql -U "$(DB_USER)" -d "$(DB_NAME)"

auth-db-shell: ## Open a MongoDB shell in auth_db
	$(COMPOSE) exec $(AUTH_DB_SERVICE) \
		mongosh -u "$(AUTH_DB_USER)" -p "$(AUTH_DB_PASS)" \
		--authenticationDatabase admin "$(AUTH_DB_NAME)"

db-logs: ## Follow database logs
	$(COMPOSE) logs -f $(DB_SERVICE) $(AUTH_DB_SERVICE)

# ============================================================
# ATS - Prisma & Service Helpers
# ============================================================

install: ## Install ATS npm dependencies (host Node required)
	cd $(ATS_DIR) && npm install

db-generate: ## Generate Prisma client (host Node required)
	cd $(ATS_DIR) && npm run prisma:generate

db-migrate: ## Create and apply migration (make db-migrate name=init, host Node)
	cd $(ATS_DIR) && npx prisma migrate dev --name $(or $(name),update)

db-deploy: env ## Apply ATS migrations inside ats-api container
	$(COMPOSE) run --rm --no-deps ats-api ./node_modules/.bin/prisma migrate deploy

db-seed: env ## Seed ATS statuses and skills inside ats-api container
	$(COMPOSE) run --rm --no-deps ats-api node dist/prisma/seed.js

db-studio: ## Open Prisma Studio (host Node required)
	cd $(ATS_DIR) && npm run prisma:studio

db-reset: ## Reset ATS database (DELETES ATS DATA, host Node required)
	cd $(ATS_DIR) && npx prisma migrate reset --force

ats-test: ## Run ATS TypeScript tests (host Node required)
	cd $(ATS_DIR) && npm run typecheck && npm test
