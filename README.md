# Multi-Tenant REST API

A production-grade backend API for a B2B SaaS platform with multi-tenant isolation, intelligent rate limiting, queue-based email engine, and tamper-evident audit trail.

## Tech Stack

- **Runtime:** Node.js with TypeScript
- **Framework:** Express (chosen for its mature ecosystem, extensive middleware support, and widespread community adoption — making it ideal for a production API with custom middleware requirements like rate limiting and tenant resolution)
- **Database:** PostgreSQL with Prisma ORM (Prisma provides type-safe queries while keeping query structure visible, unlike Sequelize)
- **Cache/Queue:** Redis — used for both rate limiting (sorted sets) and job queue (BullMQ)
- **Testing:** Jest with ts-jest
- **Email:** Nodemailer with Ethereal test SMTP

## Local Setup

### Prerequisites

- Node.js v18+
- Docker Desktop
- Git

### 1. Clone and Install

```bash
git clone <your-repo-url>
cd multi-tenant-api
npm install