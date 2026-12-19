
import { lambdaHandler } from "../../app.mjs";
import { expect } from "chai";

import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  DeleteCommand
} from "@aws-sdk/lib-dynamodb";

const endpoint = process.env.DYNAMODB_ENDPOINT;

if (!endpoint) {
  throw new Error(
    "Set DYNAMODB_ENDPOINT to your local DynamoDB URL before running tests."
  );
}

const testDb = DynamoDBDocumentClient.from(
  new DynamoDBClient({
    region: "us-east-1",
    endpoint,
    credentials: {
      accessKeyId: "local",
      secretAccessKey: "local"
    }
  })
);

const INVENTORY_TABLE =
  process.env.INVENTORY_TABLE || "BlanketRunInventory";

const REQUESTS_TABLE =
  process.env.REQUESTS_TABLE || "BlanketRunRequests";

async function invoke(method, path, body, user = null) {
  const requestContext = {
    http: { method }
  };

  if (user) {
    requestContext.authorizer = {
      jwt: {
        claims: {
          sub: user.userId,
          "cognito:groups": user.roles
        }
      }
    };
  }

  return lambdaHandler({
    version: "2.0",
    rawPath: path,
    requestContext,
    body: body === undefined ? undefined : JSON.stringify(body),
    isBase64Encoded: false
  });
}

function makeTestFixture() {
  const requestId =
    Date.now() * 1000 + Math.floor(Math.random() * 1000);

  return {
    requestId,
    inventoryId: -requestId,
    marker: `security-test-${requestId}`
  };
}

async function seedTestFixture(fixture, category, quantity) {
  await testDb.send(
    new PutCommand({
      TableName: INVENTORY_TABLE,
      Item: {
        id: fixture.inventoryId,
        name: "Temporary security test stock",
        source: "Automated test",
        category,
        quantity,
        location: "Test only",
        date: "Test",
        testRun: fixture.marker
      },
      ConditionExpression: "attribute_not_exists(id)"
    })
  );

  await testDb.send(
    new PutCommand({
      TableName: REQUESTS_TABLE,
      Item: {
        id: fixture.requestId,
        shelter: "Temporary security test shelter",
        category,
        quantity,
        location: "Test only",
        status: "Open",
        testRun: fixture.marker
      },
      ConditionExpression: "attribute_not_exists(id)"
    })
  );
}

async function cleanupTestFixture(fixture) {
  const deletions = [
    {
      TableName: INVENTORY_TABLE,
      Key: { id: fixture.inventoryId }
    },
    {
      TableName: REQUESTS_TABLE,
      Key: { id: fixture.requestId }
    }
  ];

  for (const deletion of deletions) {
    try {
      await testDb.send(
        new DeleteCommand({
          ...deletion,
          ConditionExpression: "testRun = :marker",
          ExpressionAttributeValues: {
            ":marker": fixture.marker
          }
        })
      );
    } catch (error) {
      if (error.name !== "ConditionalCheckFailedException") {
        throw error;
      }
    }
  }
}

describe("Blanket Run API", function () {

  // Public access tests

  it("GET /inventory returns existing donations", async () => {
    const result = await invoke("GET", "/inventory");

    expect(result.statusCode).to.equal(200);

    const data = JSON.parse(result.body);

    expect(data.items).to.be.an("array");
    expect(
      data.items.some(item => Number(item.id) === 1)
    ).to.equal(true);
  });

  it("GET /requests returns shelter requests", async () => {
    const result = await invoke("GET", "/requests");

    expect(result.statusCode).to.equal(200);

    const data = JSON.parse(result.body);

    expect(data.requests).to.be.an("array");
    expect(
      data.requests.some(request => Number(request.id) === 101)
    ).to.equal(true);
  });

  // Authentication and authorization tests

  it("rejects donation creation without authentication", async () => {
    const result = await invoke("POST", "/inventory", {
      name: "Test Donation Centre",
      category: "Blankets",
      quantity: 10,
      location: "Pune"
    });

    expect(result.statusCode).to.equal(401);
  });

  it("rejects shelter requests from users without the required role", async () => {
    const result = await invoke("POST", "/requests", {
      shelter: "Test Shelter",
      category: "Blankets",
      quantity: 5,
      location: "Pune"
    }, {
      userId: "test-donor",
      roles: ["Donor"]
    });

    expect(result.statusCode).to.equal(403);
  });

  // Input validation tests

  it("rejects an invalid donation category", async () => {
    const result = await invoke("POST", "/inventory", {
      name: "Test Donation Centre",
      category: "Food",
      quantity: 10,
      location: "Pune"
    }, {
      userId: "test-donor",
      roles: ["Donor"]
    });

    expect(result.statusCode).to.equal(400);
  });

  it("rejects an invalid shelter request quantity", async () => {
    const result = await invoke("POST", "/requests", {
      shelter: "Test Shelter",
      category: "Blankets",
      quantity: 0,
      location: "Pune"
    }, {
      userId: "test-shelter",
      roles: ["ShelterStaff"]
    });

    expect(result.statusCode).to.equal(400);
  });

  // Basic volunteer delivery tests

  it("returns 404 for a nonexistent shelter request", async () => {
    const result = await invoke(
      "POST",
      "/requests/999999/claim",
      undefined,
      {
        userId: "test-volunteer",
        roles: ["Volunteer"]
      }
    );

    expect(result.statusCode).to.equal(404);
  });

  it("prevents an Open request from being marked delivered", async () => {
    const result = await invoke(
      "POST",
      "/requests/101/delivered",
      undefined,
      {
        userId: "test-volunteer",
        roles: ["Volunteer"]
      }
    );

    expect(result.statusCode).to.equal(409);
  });

  // Complete volunteer ownership test

  it("allows only the claiming volunteer to complete a delivery", async () => {
    const fixture = makeTestFixture();

    const volunteerA = {
      userId: "security-volunteer-A",
      roles: ["Volunteer"]
    };

    const volunteerB = {
      userId: "security-volunteer-B",
      roles: ["Volunteer"]
    };

    try {
      await seedTestFixture(fixture, "Blankets", 2);

      const claimResult = await invoke(
        "POST",
        `/requests/${fixture.requestId}/claim`,
        undefined,
        volunteerA
      );

      expect(claimResult.statusCode).to.equal(200);

      const claimedData = JSON.parse(claimResult.body);

      expect(claimedData.request.claimedBy)
        .to.equal(volunteerA.userId);

      // Verify the owner was actually saved in DynamoDB.
      const storedRequest = await testDb.send(
        new GetCommand({
          TableName: REQUESTS_TABLE,
          Key: { id: fixture.requestId }
        })
      );

      expect(storedRequest.Item.claimedBy)
        .to.equal(volunteerA.userId);

      // Another volunteer must be rejected.
      const otherVolunteerResult = await invoke(
        "POST",
        `/requests/${fixture.requestId}/delivered`,
        undefined,
        volunteerB
      );

      expect(otherVolunteerResult.statusCode).to.equal(403);

      // The original volunteer can complete the delivery.
      const ownerResult = await invoke(
        "POST",
        `/requests/${fixture.requestId}/delivered`,
        undefined,
        volunteerA
      );

      expect(ownerResult.statusCode).to.equal(200);

    } finally {
      await cleanupTestFixture(fixture);
    }
  });

  // Admin ownership override test

  it("allows Admin to complete another volunteer's delivery", async () => {
    const fixture = makeTestFixture();

    const volunteer = {
      userId: "security-test-volunteer",
      roles: ["Volunteer"]
    };

    const admin = {
      userId: "security-test-admin",
      roles: ["Admin"]
    };

    try {
      await seedTestFixture(fixture, "Jackets", 1);

      const claimResult = await invoke(
        "POST",
        `/requests/${fixture.requestId}/claim`,
        undefined,
        volunteer
      );

      expect(claimResult.statusCode).to.equal(200);

      const adminResult = await invoke(
        "POST",
        `/requests/${fixture.requestId}/delivered`,
        undefined,
        admin
      );

      expect(adminResult.statusCode).to.equal(200);

    } finally {
      await cleanupTestFixture(fixture);
    }
  });

  // Browser preflight test

  it("supports browser OPTIONS requests", async () => {
    const result = await invoke("OPTIONS", "/inventory");

    expect(result.statusCode).to.equal(200);
  });

});
