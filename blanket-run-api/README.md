
# Blanket Run — Backend

A serverless backend for a winter-relief platform connecting donors, shelters and volunteers.

## Technology Stack

- Node.js 24.x
- AWS Lambda
- AWS SAM
- Amazon DynamoDB
- AWS SDK for JavaScript v3
- Vite and JavaScript

## Features

- View available donations.
- Add donations.
- Create shelter requests.
- Claim delivery requests.
- Reserve inventory using DynamoDB transactions.
- Mark deliveries as completed.
- Persist data in DynamoDB.

## Architecture

**Local development:**

Vite Frontend → Local HTTP Adapter → Lambda Handler → DynamoDB Local

**Planned AWS deployment:**

Vite Frontend → API Gateway → AWS Lambda → Amazon DynamoDB

The AWS deployment has not yet been performed.

## Project Structure

```text
blanket-run/
├── src/
│   ├── main.js
│   └── style.css
└── blanket-run-api/
    ├── hello-world/
    │   ├── app.mjs
    │   ├── package.json
    │   └── tests/
    ├── local-dev/
    │   ├── dev-server.mjs
    │   └── seed-data.json
    ├── template.yaml
    └── README.md
```

## Local Development Requirements

- Node.js
- npm
- AWS CLI
- AWS SAM CLI
- Java 17 or newer
- DynamoDB Local

Docker is not required for the custom local HTTP adapter.

## Local Development

### 1. Start DynamoDB Local

Download DynamoDB Local from:

https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DynamoDBLocal.html

Extract it into `blanket-run-api/local-dev/dynamodb-local/`.

From that directory, run:

```powershell
java "-Djava.library.path=./DynamoDBLocal_lib" -jar DynamoDBLocal.jar -sharedDb -dbPath ./data -port 8000 -disableTelemetry
```

### 2. Create database tables

Configure dummy local credentials:

```powershell
$env:AWS_ACCESS_KEY_ID = "local"
$env:AWS_SECRET_ACCESS_KEY = "local"
$env:AWS_DEFAULT_REGION = "us-east-1"
```

Create the inventory table:

```powershell
aws dynamodb create-table --table-name BlanketRunInventory --attribute-definitions AttributeName=id,AttributeType=N --key-schema AttributeName=id,KeyType=HASH --billing-mode PAY_PER_REQUEST --endpoint-url http://127.0.0.1:8000 --region us-east-1
```

Create the requests table:

```powershell
aws dynamodb create-table --table-name BlanketRunRequests --attribute-definitions AttributeName=id,AttributeType=N --key-schema AttributeName=id,KeyType=HASH --billing-mode PAY_PER_REQUEST --endpoint-url http://127.0.0.1:8000 --region us-east-1
```

Import sample records:

```powershell
aws dynamodb batch-write-item --request-items file://local-dev/seed-data.json --endpoint-url http://127.0.0.1:8000 --region us-east-1
```

### 3. Start the backend API

From `blanket-run-api/local-dev`:

```powershell
node dev-server.mjs
```

Backend address:

`http://127.0.0.1:3001`

### 4. Start the frontend

From the main project directory:

```powershell
npm install
npm run dev
```

Frontend address:

`http://localhost:5173`

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/inventory` | Retrieve donations |
| POST | `/inventory` | Add donation |
| GET | `/requests` | Retrieve shelter requests |
| POST | `/requests` | Create request |
| POST | `/requests/{id}/claim` | Claim delivery |
| POST | `/requests/{id}/delivered` | Mark delivered |

## Backend Tests

From `blanket-run-api/hello-world`, configure the local database environment variables and run:

```powershell
npm.cmd test -- --timeout 10000
```

## SAM Build

From `blanket-run-api`:

```powershell
sam validate --lint
sam build
```

## Security and Deployment

The application is currently running in local development.

Before public AWS deployment, authentication, authorization, production CORS restrictions, IAM permissions and cost controls must be reviewed.

No AWS cloud resources have been deployed yet.

## Project Goal

Help communities coordinate winter donations and shelter requirements so essential items reach people who need them.
