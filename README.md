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

## 04 · Architecture Coverage

The following comparison evaluates the delivered implementation against the original architectural vision.

| Architectural Component | Implementation Status |
|---|---|
| REST API Client Layer | Implemented |
| Authentication | Implemented |
| RBAC and Ownership Authorization | Implemented |
| User Management | Implemented |
| Department Management | Implemented |
| Subject Management | Implemented |
| Student Enrollments | Implemented |
| Attendance Management | Implemented |
| MongoDB Persistence | Implemented |
| Distributed Rate Limiting | Implemented |
| Structured Logging | Implemented |
| Request Correlation | Implemented |
| Health Checks | Implemented |
| Edge Layer | Partial — Render-managed reverse proxy |
| Performance Metrics | Partial — Request execution timing |
| Multiple API Replicas | Deferred |
| OTP Verification | Deferred |
| BullMQ Notification Queues | Deferred |
| Background Notification Worker | Deferred |
| Email Delivery Service | Deferred |

### Implementation Summary

| Metric | Result |
|---|---:|
| Fully Implemented Component Groups | 65% (13/20) |
| Partially Implemented Component Groups | 10% (2/20) |
| Deferred Component Groups | 25% (5/20) |
| Mandatory Assignment Requirements | 100% |
| Regression Tests Passed | 285/285 |

Architecture coverage is calculated using an unweighted count of the 20 selected architectural component groups. It represents component-level implementation coverage rather than engineering effort or production readiness.

Mandatory requirement coverage is based on the pre-deployment compliance audit.

### Engineering Trade-offs

The original design envisioned a horizontally scalable backend with asynchronous notification processing and advanced observability.

Development was focused on delivering the complete academic management workflow, secure authentication, centralized authorization, resource ownership protection, and database integrity.

Multiple API replicas, OTP verification, background notification processing, and advanced performance monitoring were deferred to preserve a stable and functional MVP within the submission deadline.

The implemented database-backed sessions, distributed Redis rate limiting, modular application structure, and health-check mechanisms provide a foundation for future horizontal scaling.

Actual multi-instance operation and production-scale concurrency remain unverified.

---
