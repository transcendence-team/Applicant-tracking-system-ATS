# ft_transcendence

## Frontend development

Run `make dev` from the repository root with Docker Compose 2.24.4 or newer.
Open [https://localhost:8443](https://localhost:8443) and accept the local
self-signed certificate if prompted. Development mode binds Nginx to loopback.

Save changes in [app](src/frontend/app), [components](src/frontend/components),
[hooks](src/frontend/hooks), or [utils](src/frontend/utils) to trigger Next.js
Fast Refresh. No Docker rebuild is needed for these edits. Dependencies and
Next.js build output stay inside the container.

- Run `make dev` again after changing dependencies, root frontend files, or the Dockerfile.
- Follow the development server with `make logs s=frontend`.
- Use `make down` to stop the stack without deleting data, or `make up` to
  switch back to the production build and normal port mapping.
