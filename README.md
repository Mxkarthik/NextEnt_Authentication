NextENT - Role-Based College Management System
01 · Project introduction
NextENTAuthentication is a backend  for managing college users, departments, subjects, enrollments, and attendance. Administrators configure academic records, faculty manage attendance for assigned subjects, and students read their own records.

Live Deployment :
**Base URL:** https://nextent-authentication.onrender.com/health/ready
**Liveness:** [Check Server Status](https://nextent-authentication.onrender.com/health/live)
**Readiness:** [Check Service Readiness](https://nextent-authentication.onrender.com/health/ready)

Tech Stack : 
Node.js, Express, MongoDB Atlas, Mongoose, Upstash Redis, JWT, bcrypt, Zod, Helmet, and Pino
Baseline : 285/285 local standard HTTP regression tests passed, developer-confirmed.

02 · Original proposed High Level Architecture

<img width="1407" height="684" alt="image" src="https://github.com/user-attachments/assets/4a56030d-aa59-448a-98cb-53203d939266" />

### Initial Architectural Commitments

- **Edge Layer:** NGINX-based reverse proxy, load balancing, TLS termination, and request forwarding.

- **Horizontal Scalability:** Three independent Node.js/Express API replicas sharing centralized infrastructure.

- **Modular Architecture:** Separation of authentication, authorization, user management, departments, subjects, enrollments, and attendance into dedicated modules.

- **Access Control:** Centralized Role-Based Access Control (RBAC) combined with resource ownership authorization.

- **Database Layer:** Centralized MongoDB persistence with schema relationships, indexing, and transactional consistency.

- **Redis Security Layer:** Distributed rate limiting, OTP storage, expiration management, verification attempt limits, and resend cooldowns.

- **Asynchronous Processing:** Redis and BullMQ for notification queues, retry management, and exponential backoff.

- **Notification Service:** Independent background worker for asynchronous OTP email delivery.

- **Observability:** Structured Pino logging, unique request correlation IDs, liveness and readiness checks, and performance metrics.

- **Network Isolation:** Private application network separating internal services from public client access.

## 03 · Implemented Architecture

<img width="985" height="694" alt="image" src="https://github.com/user-attachments/assets/36910a2a-8816-4345-98b9-0e99c6054a18" />

### Implemented Architectural Components

- **Edge Layer:** Render-managed HTTPS reverse proxy providing secure access to the deployed REST API.

- **Application Architecture:** Single-instance Node.js/Express backend following a hybrid layered modular monolith architecture.

- **Authentication:** JWT-based authentication, bcrypt password hashing, database-backed sessions, and authentication-version invalidation.

- **Access Control:** Centralized RBAC middleware combined with dynamic resource ownership authorization.

- **Academic Modules:** Fully implemented user management, departments, subjects, faculty assignments, student enrollments, and attendance management.

- **Database Layer:** MongoDB Atlas with six collections, unique compound indexes, session TTL, and transactional dependency safeguards.

- **Redis Security Layer:** Upstash Redis for distributed IP-based and account-based login rate limiting.

- **Observability:** Structured Pino logging, unique request correlation IDs, request execution timing, liveness and readiness checks.

- **Application Reliability:** Strict input validation, centralized error handling, graceful shutdown, and dependency health monitoring.

- **Automated Verification:** 285/285 local regression tests passed, covering API functionality, authentication, RBAC, and ownership restrictions.






