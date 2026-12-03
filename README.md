# SupportDesk

SupportDesk is a full-stack customer support ticketing platform built with Next.js and MongoDB.

The platform provides a complete support workflow for both customers and support teams, including ticket management, SLA tracking, realtime updates, AI-assisted support tools, role-based administration, email notifications, and file uploads.

Built as a single Next.js application, SupportDesk combines frontend, backend, authentication, database operations, and third-party integrations into one deployable project.

## Live Demo

Live Application: https://supportdesk-seven.vercel.app

## Features

- Ticket creation and management
- Team-based ticket assignment
- SLA monitoring and deadline tracking
- Realtime updates using Server-Sent Events (SSE)
- Customer self-service portal
- Role-based access control
- Admin dashboard for users, teams, and SLA policies
- Audit logging for sensitive actions
- AI-powered ticket summaries, suggestions, and reply drafts using Gemini
- Email notifications and password reset flows
- Cloudinary-powered file uploads and avatar management
- Secure session-based authentication
- Rate limiting and account security controls

## Screenshots

### Agent Workspace

![Agent Workspace](./screenshots/agent-workspace.png)

### AI Assistant

![AI Assistant](./screenshots/ai-assistant.png)

### Customer Portal

![Customer Portal](./screenshots/customer-portal.png)

### Admin Dashboard

![Admin Dashboard](./screenshots/admin-dashboard.png)

## Architecture

![Architecture](./screenshots/architecture.png)

## Tech Stack

### Frontend

- React 19
- Next.js 16
- Tailwind CSS v4

### Backend

- Next.js Route Handlers
- Node.js Runtime
- MongoDB
- Mongoose

### Integrations

- Google Gemini API
- Cloudinary
- Nodemailer
- SMTP Email Service

### Deployment

- Vercel
- MongoDB Atlas

## Running Tests

```bash
npm test
```

The test suite starts its own in-memory MongoDB, so you do **not** need a local MongoDB installed or running, and it never touches your development database.

- **The first run on a machine may download MongoDB.** `mongodb-memory-server` fetches the pinned `mongod` 8.0.9 binary the first time the tests start. The download archive is about 745 MB; the extracted binary that is kept is about 73 MB. It needs an internet connection and can take several minutes.
- **Where it is cached.** The binary is stored in the MongoDB binary cache in your user home directory (`.cache/mongodb-binaries`), outside the project, and is shared by every project that uses `mongodb-memory-server`. Later runs reuse it, and reinstalling dependencies (for example `npm ci`) does not clear it.
- **No download at install time.** `package.json` sets `config.mongodbMemoryServer.disablePostinstall`, so `npm install` and `npm ci` do not fetch a default MongoDB binary. Only the pinned 8.0.9 binary is downloaded, when the tests first run.
- **Optional override:** set `TEST_MONGODB_URI` to use an existing MongoDB instead (for example a CI service container). It is only accepted if the host is `localhost` or `127.0.0.1` and the database name ends in `_test`; anything else is rejected.

## About This Project

SupportDesk was built as a full-stack project to explore realtime systems, role-based access control, AI integrations, and customer support workflows within a single Next.js application.

The project is fully deployed and operational on Vercel.