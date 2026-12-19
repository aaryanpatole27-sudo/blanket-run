# 🧣 Blanket Run

### Connecting winter donations with the people who need them.

Blanket Run is a community-driven winter relief platform that connects donation centres, shelters, and volunteers to coordinate the collection and delivery of essential winter supplies.

## 🎯 Problem

During winter, shelters and vulnerable communities need blankets and jackets. However, donation availability, shelter requests, and volunteer deliveries can be difficult to coordinate.

## 💡 Our Solution

Blanket Run provides a simple platform to manage winter donations, track shelter requirements, and coordinate deliveries through one connected platform.

## ✨ Features

- View available blanket and jacket donations.
- Search and filter donation records.
- Record new donations.
- Create shelter requests.
- Claim delivery requests.
- Automatically update inventory when deliveries are claimed.
- Mark deliveries as completed.
- View community activity statistics.
- Store donation and shelter request records persistently.

## 🛠️ Technology Stack

**Frontend**
- HTML
- CSS
- JavaScript
- Vite

**Backend**
- Node.js 24.x
- AWS Lambda
- AWS Serverless Application Model (SAM)
- AWS SDK for JavaScript v3

**Database**
- Amazon DynamoDB
- DynamoDB Local for development and testing

**Development Tools**
- VS Code
- AWS CLI
- AWS SAM CLI
- Git and GitHub

## ☁️ AWS Architecture

The backend is designed around AWS serverless technologies:

- **AWS Lambda** – Backend processing and application logic.
- **Amazon API Gateway** – HTTP API communication.
- **Amazon DynamoDB** – Persistent data storage.

The current implementation uses DynamoDB Local and a local HTTP adapter to test the Lambda handler.

Actual AWS cloud deployment is still pending.

## 🚀 Run Locally

### Prerequisites

- Node.js
- npm
- Java 17 or newer
- AWS CLI
- DynamoDB Local

### Installation

```bash
git clone https://github.com/aaryanpatole27-sudo/blanket-run.git
cd blanket-run
npm install
```

For complete backend and database setup instructions, see [`blanket-run-api/README.md`](blanket-run-api/README.md).

### Start the application

Start DynamoDB Local, then the backend API, and finally the Vite frontend.

Open the frontend URL displayed in your terminal, usually:

`http://localhost:5173`

## 🔗 Backend API

| Method | Endpoint | Description |
|---|---|---|
| GET | `/inventory` | Retrieve donations |
| POST | `/inventory` | Add donation |
| GET | `/requests` | Retrieve shelter requests |
| POST | `/requests` | Create shelter request |
| POST | `/requests/{id}/claim` | Claim delivery |
| POST | `/requests/{id}/delivered` | Mark delivery completed |

## 🧪 Testing

The backend includes automated tests using Mocha and Chai.

The current local test suite has successfully passed **7 tests**.

## ⚠️ Development Status

Blanket Run currently has a working full-stack local implementation.

- Frontend connected to backend API.
- Donations and shelter requests saved in DynamoDB Local.
- Inventory deductions implemented using DynamoDB transactions.
- Delivery status updates persisted in the database.
- Data remains available after page refresh.
- AWS SAM template validated and backend successfully built.

Authentication, authorization, production security configuration, and actual AWS cloud deployment are still pending.

## 👨‍💻 Developer

Aaryan Patole

Built with the goal of making winter relief coordination easier for communities.

---

**Small acts. Warmer lives.**