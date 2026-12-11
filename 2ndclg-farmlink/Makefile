.PHONY: up down test eval seed lint

up:
	docker compose up --build -d

down:
	docker compose down

test:
	docker compose exec -T backend pytest -q
	docker compose exec -T ml-service pytest -q

eval:
	docker compose exec -T ml-service python evaluate.py --module all

seed:
	python scripts/seed_demo_data.py

lint:
	python -m compileall -q backend ml-service scripts
	npm run lint
