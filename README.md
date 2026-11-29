# NextENT — Role-Based College Management System

## 01 · Project Introduction

NextENT is a modular backend REST API developed for managing college users, departments, subjects, enrollments, and attendance.

The system implements Role-Based Access Control (RBAC) and resource ownership authorization to ensure that administrators, faculty members, and students operate within their respective permissions.

Developed as part of the NextENT Backend Developer Intern hiring assignment.

### Live Deployment

- **Base URL:** https://nextent-authentication.onrender.com
- **Liveness:** [Check Server Status](https://nextent-authentication.onrender.com/health/live)
- **Readiness:** [Check Service Readiness](https://nextent-authentication.onrender.com/health/ready)

### Technology Stack

| Layer | Technology |
|---|---|
| Backend | Node.js, Express.js |
| Database | MongoDB Atlas, Mongoose |
| Authentication | JWT, bcrypt |
| Distributed Security | Upstash Redis |
| Validation | Zod |
| HTTP Security | Helmet |
| Observability | Pino |
| Testing | Node.js Test Runner, Supertest |
| Deployment | Render |

**Verification Baseline:** 285/285 local regression tests passed using standard HTTP transport.

---

## 02 · Original Proposed High-Level Architecture

The initial architecture was designed around horizontal scalability, centralized security, asynchronous processing, and shared infrastructure.

<img width="1407" height="684" alt="Original Proposed High-Level Architecture" src="https://github.com/user-attachments/assets/4a56030d-aa59-448a-98cb-53203d939266" />

### Initial Architectural Commitments

- **Edge Layer:** NGINX-based reverse proxy, load balancing, TLS termination, and request forwarding.
- **Horizontal Scalability:** Three independent Node.js/Express API replicas sharing centralized infrastructure.
- **Modular Architecture:** Dedicated modules for authentication, authorization, users, departments, subjects, enrollments, and attendance.
- **Access Control:** Centralized RBAC combined with resource ownership authorization.
- **Database Layer:** MongoDB persistence with schema relationships, database indexes, and transactional consistency.
- **Redis Security Layer:** Distributed rate limiting, OTP storage, expiration management, verification attempt limits, and resend cooldowns.
- **Asynchronous Processing:** Redis and BullMQ for notification queues, retry management, and exponential backoff.
- **Notification Service:** Independent background worker for asynchronous OTP email delivery.
- **Observability:** Structured Pino logging, unique request correlation IDs, liveness and readiness checks, and performance metrics.
- **Network Isolation:** Private application network separating internal services from public client access.

---

## 03 · Implemented Architecture

The delivered architecture prioritizes the assignment's mandatory requirements, application security, database integrity, and maintainability while minimizing unnecessary infrastructure complexity.

<img width="985" height="694" alt="Implemented Backend Architecture" src="https://github.com/user-attachments/assets/36910a2a-8816-4345-98b9-0e99c6054a18" />

### Implemented Architectural Components

- **Edge Layer:** Render-managed HTTPS reverse proxy providing encrypted access to the deployed REST API.
- **Application Architecture:** Single-instance Node.js/Express backend following a hybrid layered modular monolith architecture.
- **Authentication:** JWT-based authentication, bcrypt password hashing, database-backed sessions, and authentication-version invalidation.
- **Authorization:** Centralized RBAC middleware combined with dynamic, database-driven resource ownership authorization.
- **Academic Modules:** User management, departments, subjects, faculty assignments, student enrollments, and attendance management.
- **Database Layer:** Six MongoDB collections supported by unique indexes, compound indexes, session TTL, and transactional dependency safeguards.
- **Redis Security Layer:** Upstash Redis for distributed IP-based and account-based login rate limiting.
- **Observability:** Structured Pino logging, unique request correlation IDs, request execution timing, liveness and readiness checks.
- **Application Reliability:** Strict input validation, centralized error handling, graceful shutdown, and dependency health monitoring.
- **Automated Verification:** 285 passing local regression tests covering authentication, authorization, API functionality, and ownership restrictions.

---

---

## 04 · REST API Reference & Postman Collections

The backend exposes 29 explicit REST API operations across seven
functional modules. Protected endpoints enforce authentication,
role-based authorization, and resource ownership wherever applicable.

### Postman Collections

All Postman collections used during development and manual API
verification are available in the following folder:

[Download Postman API Collections](https://drive.google.com/drive/folders/1FWeu-4Am7p25g5LJCsY_fcGKIZqntTTd?usp=sharing)

The collections demonstrate academic management workflows,
authentication, and role-specific API operations.

### Base URLs

| Environment | Base URL |
|---|---|
| Local Development | http://localhost:3000 |
| Deployed Backend | https://nextent-authentication.onrender.com |

All business endpoints use the `/api/v1` prefix.

### 4.1 · Health and Readiness

| Method | Endpoint | Access |
|---|---|---|
| GET | `/health/live` | Public |
| GET | `/health/ready` | Public |

### 4.2 · Authentication

| Method | Endpoint | Access |
|---|---|---|
| POST | `/api/v1/auth/login` | Public |
| GET | `/api/v1/auth/me` | All authenticated roles |

### 4.3 · Department Management

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/v1/departments` | Create department |
| GET | `/api/v1/departments` | List departments |
| GET | `/api/v1/departments/:id` | Retrieve department |
| PATCH | `/api/v1/departments/:id` | Update department |
| DELETE | `/api/v1/departments/:id` | Soft-deactivate department |

**Access:** ADMIN only.

### 4.4 · User Management and RBAC

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/v1/users` | Create faculty or student |
| GET | `/api/v1/users` | List registered users |
| GET | `/api/v1/users/:id` | Retrieve user |
| PATCH | `/api/v1/users/:id` | Update user profile |
| PATCH | `/api/v1/users/:id/role` | Modify user role |
| PATCH | `/api/v1/users/:id/status` | Activate or deactivate user |

**Access:** ADMIN only.

### 4.5 · Subject Management and Faculty Assignment

| Method | Endpoint | Access |
|---|---|---|
| POST | `/api/v1/subjects` | ADMIN |
| GET | `/api/v1/subjects` | ADMIN, FACULTY, STUDENT |
| GET | `/api/v1/subjects/:id` | ADMIN, FACULTY, STUDENT |
| PATCH | `/api/v1/subjects/:id` | ADMIN |
| DELETE | `/api/v1/subjects/:id` | ADMIN |
| PATCH | `/api/v1/subjects/:id/faculty` | ADMIN |
| GET | `/api/v1/subjects/:id/students` | ADMIN, Assigned FACULTY |

Faculty members can retrieve only their assigned active subjects,
while students can retrieve their actively enrolled subjects.

### 4.6 · Student Enrollment and Ownership Authorization

| Method | Endpoint | Access |
|---|---|---|
| POST | `/api/v1/enrollments` | ADMIN |
| GET | `/api/v1/enrollments` | ADMIN, FACULTY, STUDENT |
| GET | `/api/v1/enrollments/:id` | ADMIN, FACULTY, STUDENT |
| PATCH | `/api/v1/enrollments/:id/status` | ADMIN |
| DELETE | `/api/v1/enrollments/:id` | ADMIN |

Enrollment retrieval is restricted according to the authenticated
user's role and current resource ownership.

### 4.7 · Attendance Management

| Method | Endpoint | Access |
|---|---|---|
| POST | `/api/v1/attendance` | Assigned FACULTY |
| GET | `/api/v1/attendance` | ADMIN, FACULTY, STUDENT |
| GET | `/api/v1/attendance/:id` | ADMIN, FACULTY, STUDENT |
| PATCH | `/api/v1/attendance/:id` | Assigned FACULTY |

Administrators have read-only access to attendance records.

Faculty members can mark and correct attendance only for
eligible students in their currently assigned subjects.

Students can retrieve only their own attendance records,
including historical attendance, and cannot modify them.

### API Implementation Summary

| Module | API Operations |
|---|---:|
| Health and Readiness | 2 |
| Authentication | 2 |
| Department Management | 5 |
| User Management and RBAC | 6 |
| Subject Management | 7 |
| Student Enrollment | 5 |
| Attendance Management | 4 |
| **Total** | **31** |

The total represents explicitly defined HTTP method and route
combinations, excluding implicit HEAD handling.

### How to Import and Execute Postman Collections

1. Download the JSON collection files from the provided Google Drive folder.
2. Open the Postman desktop application.
3. Select Import.
4. Import the downloaded JSON collection files.
5. Configure the base URL for local or deployed execution.
6. Log in using a provisioned user account.
7. Copy the returned access token.
8. Configure Bearer Token authorization for protected requests.
9. Execute the requests according to the required user role.

For local testing, provision the initial administrator using
the setup instructions provided below.

### HTTP Response Conventions

| Status Code | Description |
|---|---|
| 200 OK | Successful retrieval or update |
| 201 Created | Resource successfully created |
| 400 Bad Request | Invalid request input |
| 401 Unauthorized | Missing or invalid authentication |
| 403 Forbidden | Insufficient permissions |
| 404 Not Found | Missing or inaccessible resource |
| 409 Conflict | Duplicate record or dependency conflict |
| 429 Too Many Requests | Login rate limit exceeded |
| 500 Internal Server Error | Unexpected server error |
| 503 Service Unavailable | Required dependency unavailable |

---

## 05 · Project Initialization & Local Setup

The backend can be executed locally using Node.js, MongoDB Atlas,
and Upstash Redis. Follow the steps below to configure and initialize
the application.

### 5.1 · Prerequisites

Before starting, ensure the following requirements are available:

| Requirement | Purpose |
|---|---|
| Node.js 24.x | Backend JavaScript runtime |
| npm | Dependency management |
| Git | Repository cloning |
| MongoDB Atlas | Persistent database |
| Upstash Redis | Distributed rate limiting |
| Postman | API execution and verification |

MongoDB must support transactions through a replica set or
a transaction-capable Atlas deployment.

### 5.2 · Clone the Repository

```bash
git clone https://github.com/Mxkarthik/NextEnt_Authentication.git
```

Navigate to the backend directory:

```bash
cd NextEnt_Authentication/Auth_backend
```

All subsequent npm commands must be executed from the
`Auth_backend` directory.

### 5.3 · Install Dependencies

```bash
npm ci
```

This installs the dependencies using the versions defined in
`package-lock.json`, ensuring a reproducible installation across
development and deployment environments.

### 5.4 · Configure Environment Variables

Create a `.env` file using the provided `.env.example` template.

Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Linux or macOS:

```bash
cp .env.example .env
```

Configure the following environment variables:

```env
# Application Configuration
NODE_ENV=development
PORT=3000
LOG_LEVEL=info

# Database Configuration
MONGODB_URI=YOUR_MONGODB_CONNECTION_URI

# Redis Configuration
REDIS_URL=YOUR_REDIS_CONNECTION_URL

# Authentication Configuration
JWT_ACCESS_SECRET=YOUR_64_CHARACTER_HEXADECIMAL_SECRET
BCRYPT_COST=12

# Initial Administrator Provisioning
ADMIN_NAME=College Administrator
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=YOUR_STRONG_ADMIN_PASSWORD
```

Replace all placeholders with valid configuration values.

The `.env` file contains sensitive credentials and must never
be committed to the repository.

### 5.5 · Configure MongoDB Atlas

1. Create an account at [MongoDB Atlas](https://www.mongodb.com/atlas).
2. Create or select a MongoDB cluster.
3. Create a database user with the required permissions.
4. Configure Network Access to allow your development machine.
5. Obtain the MongoDB connection URI.
6. Configure the URI in the `.env` file.

Example:

```env
MONGODB_URI=mongodb+srv://USERNAME:PASSWORD@CLUSTER_HOST/nextent
```

MongoDB is responsible for persistent storage of:

- Users
- Sessions
- Departments
- Subjects
- Enrollments
- Attendance

### 5.6 · Configure Upstash Redis

1. Open the [Upstash Console](https://console.upstash.com/).
2. Create a Redis database.
3. Obtain the Redis TLS connection URL.
4. Configure the URL in the `.env` file.

Example:

```env
REDIS_URL=rediss://default:PASSWORD@REDIS_HOST:6379
```

The application uses the native Redis connection URL rather
than the Upstash REST API credentials.

Redis provides distributed IP-based and account-based login
rate limiting. This prevents rate-limit counters from being
restricted to individual application instances.

### 5.7 · Generate the JWT Signing Secret

Generate a cryptographically secure 32-byte secret encoded
as 64 hexadecimal characters.

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Copy the generated value into the `.env` file:

```env
JWT_ACCESS_SECRET=YOUR_GENERATED_SECRET
```

Use a unique secret for each application environment.

### 5.8 · Environment Variable Reference

| Variable | Description | Requirement |
|---|---|---|
| NODE_ENV | Application environment | Optional |
| PORT | HTTP port, default 3000 | Optional |
| LOG_LEVEL | Logging verbosity, default info | Optional |
| MONGODB_URI | MongoDB connection URI | Required |
| REDIS_URL | Redis connection URL | Required |
| JWT_ACCESS_SECRET | 64-character hexadecimal signing secret | Required |
| BCRYPT_COST | Password hashing cost, default 12 | Optional |
| ADMIN_NAME | Initial administrator name | Provisioning only |
| ADMIN_EMAIL | Initial administrator email | Provisioning only |
| ADMIN_PASSWORD | Initial administrator password | Provisioning only |

Administrator provisioning credentials are not required for
normal application startup after the administrator has been created.

### 5.9 · Initialize the Database and Provision Administrator

The application follows an administrator-controlled account
management model.

Public registration is intentionally unavailable in the current
implementation. The initial administrator is provisioned through
a dedicated command-line script.

Execute:

```bash
npm run seed:admin
```

The administrator provisioning script performs the following:

- Establishes the MongoDB connection.
- Initializes the required database indexes.
- Validates administrator provisioning details.
- Hashes the administrator password using bcrypt.
- Creates the initial ADMIN account.
- Prevents unauthorized promotion of existing accounts.
- Prevents overwriting an existing administrator.

This operation is idempotent for an existing valid administrator.

### 5.10 · Database Index Initialization

For an existing database, or when introducing additional schema
indexes, execute:

```bash
npm run db:indexes
```

The command initializes indexes for all six database collections.

| Collection | Index Responsibility |
|---|---|
| Users | Unique email addresses |
| Sessions | TTL-based expired session cleanup |
| Departments | Unique department codes |
| Subjects | Unique subject codes |
| Enrollments | Unique student-subject combinations |
| Attendance | Unique student-subject-date combinations |

Additional indexes support efficient resource retrieval,
filtering, and ownership-based queries.

Automatic index creation is disabled in production to provide
better control over database initialization and deployment.

Database indexes persist independently of the application
process and do not need to be recreated on every restart.

**Note:** `npm run seed:admin` already initializes the required
indexes. Running both commands is unnecessary during a fresh
installation if administrator provisioning succeeds.

### 5.11 · Start the Backend

Execute:

```bash
npm start
```

The application startup sequence includes:

1. Environment configuration validation.
2. MongoDB connection initialization.
3. Redis connection initialization.
4. Authentication runtime initialization.
5. Express HTTP server startup.

Expected structured logging events:

```text
DATABASE_CONNECTED
REDIS_CONNECTED
AUTH_RUNTIME_INITIALIZED
SERVER_STARTED
```

The application is now accessible at:

```text
http://localhost:3000
```

### 5.12 · Verify Application Health

#### Liveness Endpoint

```http
GET http://localhost:3000/health/live
```

Expected response status:

```text
200 OK
```

The liveness endpoint verifies that the application process
is running.

#### Readiness Endpoint

```http
GET http://localhost:3000/health/ready
```

Expected response status:

```text
200 OK
```

The readiness endpoint verifies connectivity to MongoDB and Redis.

If a required dependency becomes unavailable, the readiness
endpoint can return `503 Service Unavailable`.

Readiness verifies dependency connectivity. Database index
initialization must be verified separately.

### 5.13 · Authenticate and Access Protected APIs

Open Postman and import the collections provided in Section 04.

Configure the base URL:

```text
http://localhost:3000
```

Execute the administrator login request:

```http
POST /api/v1/auth/login
Content-Type: application/json
```

Request body:

```json
{
  "email": "admin@example.com",
  "password": "YOUR_ADMIN_PASSWORD"
}
```

Use the credentials configured during administrator provisioning.

Expected response:

```text
200 OK
```

Retrieve the JWT access token from:

```text
data.tokens.accessToken
```

Configure protected requests with the following header:

```http
Authorization: Bearer YOUR_ACCESS_TOKEN
```

In Postman, this can be configured through:

Authorization → Bearer Token

Access tokens expire after 15 minutes. Obtain a new token through
the login endpoint when the current access token expires.

### 5.14 · Recommended API Execution Sequence

Execute the API collections in the following order for a fresh
database:

| Step | Operation | Required Role |
|---|---|---|
| 1 | Verify liveness and readiness | Public |
| 2 | Administrator login | Public |
| 3 | Create department | ADMIN |
| 4 | Create faculty account | ADMIN |
| 5 | Create student account | ADMIN |
| 6 | Create subject | ADMIN |
| 7 | Assign faculty to subject | ADMIN |
| 8 | Enroll student in subject | ADMIN |
| 9 | Faculty login | Public |
| 10 | View assigned subjects | FACULTY |
| 11 | View enrolled students | FACULTY |
| 12 | Mark student attendance | FACULTY |
| 13 | Student login | Public |
| 14 | View student profile | STUDENT |
| 15 | View enrolled subjects | STUDENT |
| 16 | View personal attendance | STUDENT |

Use the MongoDB ObjectIds returned by resource creation
endpoints in subsequent requests.

Use the correct role-specific JWT for every protected operation.

### 5.15 · Run Automated Regression Tests

Execute:

```bash
npm test
```

Final verified local regression baseline:

```text
Total Tests : 285
Passed      : 285
Failed      : 0
```

The test suite covers authentication, authorization, ownership,
request validation, academic management, attendance, database
repository behavior, and application lifecycle operations.

To audit runtime dependency vulnerabilities:

```bash
npm audit --omit=dev
```

### 5.16 · Stop the Application

Press:

```text
Ctrl + C
```

The application implements graceful shutdown to stop accepting
new requests, drain existing HTTP connections, and close MongoDB
and Redis connections.

---
