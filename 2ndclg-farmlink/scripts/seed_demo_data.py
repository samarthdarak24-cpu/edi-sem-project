#!/usr/bin/env python3
"""Host wrapper for the demo seeder (`make seed`).

Runs backend/seed_demo_data.py inside the already-running backend container so
it uses the same environment and DATABASE_URL as the application. The seeder
is idempotent and creates farmer@demo.com, buyer@demo.com, fpo@demo.com and
admin@demo.com plus listings, an RFQ, a quote, an order and an escrow payment.
Start the stack first (`docker compose up -d`); this script does not start it.
"""
import subprocess
import sys

result = subprocess.run(
    ["docker", "compose", "exec", "-T", "backend", "python", "seed_demo_data.py"],
    check=False,
)
if result.returncode != 0:
    print(
        "Seed failed. Ensure the backend container is running "
        "(`docker compose up -d`) and Postgres is healthy.",
        file=sys.stderr,
    )
sys.exit(result.returncode)
