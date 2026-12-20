
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";

import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  ScanCommand,
  TransactWriteCommand,
  UpdateCommand
} from "@aws-sdk/lib-dynamodb";

// Local testing uses DynamoDB Local.
// Deployed Lambda will use its assigned IAM role.
const clientConfig = {
  region: process.env.AWS_REGION || "us-east-1"
};

if (process.env.DYNAMODB_ENDPOINT) {
  clientConfig.endpoint = process.env.DYNAMODB_ENDPOINT;
  clientConfig.credentials = {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID || "local",
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || "local"
  };
}

const dynamodb = DynamoDBDocumentClient.from(
  new DynamoDBClient(clientConfig),
  {
    marshallOptions: {
      removeUndefinedValues: true
    }
  }
);

const INVENTORY_TABLE =
  process.env.INVENTORY_TABLE || "BlanketRunInventory";

const REQUESTS_TABLE =
  process.env.REQUESTS_TABLE || "BlanketRunRequests";

const HEADERS = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin":
    process.env.CORS_ALLOWED_ORIGIN || "http://localhost:5173",
  "Access-Control-Allow-Headers": "Content-Type,Authorization",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS"
};

class HttpError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

function response(statusCode, data) {
  return {
    statusCode,
    headers: HEADERS,
    body: JSON.stringify(data)
  };
}


// Normalize Cognito's cognito:groups claim across common
// JWT/API Gateway representations.
function normalizeCognitoGroups(rawGroups) {
  if (Array.isArray(rawGroups)) {
    return rawGroups
      .filter(role => typeof role === "string")
      .map(role => role.trim())
      .filter(Boolean);
  }

  if (typeof rawGroups !== "string") return [];

  const value = rawGroups.trim();
  if (!value) return [];

  try {
    const parsed = JSON.parse(value);

    if (Array.isArray(parsed)) {
      return parsed
        .filter(role => typeof role === "string")
        .map(role => role.trim())
        .filter(Boolean);
    }

    if (typeof parsed === "string") {
      return parsed
        .split(",")
        .map(role => role.trim())
        .filter(Boolean);
    }
  } catch {
    // Continue with plain/comma-separated claim parsing.
  }

  return value
    .replace(/^\s*\[/, "")
    .replace(/\]\s*$/, "")
    .split(",")
    .map(role => role.trim().replace(/^['"]|['"]$/g, ""))
    .filter(Boolean);
}


// Read identity and roles from verified API Gateway JWT claims.
function getAuthenticatedUser(event) {
  const authorizer = event.requestContext?.authorizer;

  const claims =
    authorizer?.jwt?.claims ||
    authorizer?.claims;

  if (
    !claims ||
    typeof claims.sub !== "string" ||
    !claims.sub
  ) {
    throw new HttpError(
      401,
      "Authentication required. Please log in."
    );
  }

  const rawGroups = claims["cognito:groups"];
  const roles = normalizeCognitoGroups(rawGroups);

  // Temporary diagnostic logging.
  // Never log JWTs, passwords, email addresses or user identifiers.
  console.info(
    "BlanketRun authorization diagnostic",
    JSON.stringify({
      method:
        event.requestContext?.http?.method ||
        event.httpMethod ||
        null,

      path:
        event.rawPath ||
        event.path ||
        null,

      groupClaimPresent:
        rawGroups !== undefined &&
        rawGroups !== null,

      groupClaimType:
        Array.isArray(rawGroups)
          ? "array"
          : typeof rawGroups,

      normalizedRoles: roles
    })
  );

  return {
    userId: claims.sub,
    roles
  };
}


// Check whether the authenticated user has permission.
function requireRole(event, allowedRoles) {
  const user = getAuthenticatedUser(event);

  const hasPermission = allowedRoles.some(role =>
    user.roles.includes(role)
  );

  if (!hasPermission) {
    throw new HttpError(
      403,
      "You do not have permission to perform this action."
    );
  }

  return user;
}


function readBody(event) {
  if (!event.body) return {};

  const rawBody = event.isBase64Encoded
    ? Buffer.from(event.body, "base64").toString("utf8")
    : event.body;

  try {
    return typeof rawBody === "string"
      ? JSON.parse(rawBody)
      : rawBody;
  } catch {
    throw new HttpError(
      400,
      "Request body must contain valid JSON."
    );
  }
}


function validateText(value, field) {
  if (typeof value !== "string" || !value.trim()) {
    throw new HttpError(400, `${field} is required.`);
  }

  const result = value.trim();

  if (result.length > 100) {
    throw new HttpError(400, `${field} is too long.`);
  }

  return result;
}


function validateCategory(category) {
  if (!["Blankets", "Jackets"].includes(category)) {
    throw new HttpError(400, "Invalid item category.");
  }

  return category;
}


function validateQuantity(value) {
  const quantity = Number(value);

  if (
    !Number.isSafeInteger(quantity) ||
    quantity < 1 ||
    quantity > 500
  ) {
    throw new HttpError(
      400,
      "Quantity must be a whole number between 1 and 500."
    );
  }

  return quantity;
}


function generateId() {
  return Date.now() * 1000 +
    Math.floor(Math.random() * 1000);
}


// Read all pages of a DynamoDB table.
async function scanAll(tableName) {
  const items = [];
  let lastKey;

  do {
    const result = await dynamodb.send(
      new ScanCommand({
        TableName: tableName,
        ExclusiveStartKey: lastKey
      })
    );

    items.push(...(result.Items || []));
    lastKey = result.LastEvaluatedKey;

  } while (lastKey);

  return items;
}

async function getInventory() {
  const allItems = await scanAll(INVENTORY_TABLE);

  // Show only donations with available stock.
  const items = allItems.filter(
    item => Number(item.quantity) > 0
  );

  items.sort((a, b) => Number(a.id) - Number(b.id));

  return response(200, { items });
}


async function addDonation(event) {
  const body = readBody(event);

  const source = validateText(
    body.name,
    "Donation centre/source"
  );

  const category = validateCategory(body.category);
  const quantity = validateQuantity(body.quantity);

  const location = validateText(
    body.location,
    "Location"
  );

  const item = {
    id: generateId(),
    category,
    name: `${category} donation`,
    source,
    quantity,
    location,
    date: "Just added"
  };

  await dynamodb.send(
    new PutCommand({
      TableName: INVENTORY_TABLE,
      Item: item,
      ConditionExpression: "attribute_not_exists(id)"
    })
  );

  return response(201, {
    message: "Donation added successfully.",
    item
  });
}


async function getRequests() {
  const requests = await scanAll(REQUESTS_TABLE);

  requests.sort((a, b) => Number(a.id) - Number(b.id));

  return response(200, { requests });
}


async function addRequest(event) {
  const body = readBody(event);

  const shelter = validateText(
    body.shelter ?? body.name,
    "Shelter name"
  );

  const category = validateCategory(body.category);
  const quantity = validateQuantity(body.quantity);

  const location = validateText(
    body.location,
    "Location"
  );

  const request = {
    id: generateId(),
    shelter,
    category,
    quantity,
    location,
    status: "Open"
  };

  await dynamodb.send(
    new PutCommand({
      TableName: REQUESTS_TABLE,
      Item: request,
      ConditionExpression: "attribute_not_exists(id)"
    })
  );

  return response(201, {
    message: "Shelter request created successfully.",
    request
  });
}


async function claimRequest(id, userId) {
  const requestId = Number(id);

  if (!Number.isSafeInteger(requestId) || requestId <= 0) {
    throw new HttpError(400, "Invalid request ID.");
  }

  const requestResult = await dynamodb.send(
    new GetCommand({
      TableName: REQUESTS_TABLE,
      Key: { id: requestId }
    })
  );

  const request = requestResult.Item;

  if (!request) {
    throw new HttpError(404, "Shelter request not found.");
  }

  if (request.status !== "Open") {
    throw new HttpError(
      409,
      "This request is no longer open for claiming."
    );
  }

  // Find available inventory belonging to the same category.
  const allInventory = await scanAll(INVENTORY_TABLE);

  const matchingStock = allInventory
    .filter(item =>
      item.category === request.category &&
      Number(item.quantity) > 0
    )
    .sort((a, b) => Number(a.id) - Number(b.id));

  let remaining = Number(request.quantity);
  const allocations = [];

  for (const item of matchingStock) {
    const available = Number(item.quantity);
    const taken = Math.min(available, remaining);

    if (taken > 0) {
      allocations.push({
        id: item.id,
        quantity: taken
      });

      remaining -= taken;
    }

    if (remaining === 0) break;
  }

  if (remaining > 0) {
    throw new HttpError(
      409,
      "Not enough stock available for this request yet."
    );
  }

  if (allocations.length + 1 > 100) {
    throw new HttpError(
      409,
      "Too many inventory records to claim in one transaction."
    );
  }

  const claimedAt = new Date().toISOString();

  // Reserve inventory and assign the request atomically.
  const transactions = allocations.map(allocation => ({
    Update: {
      TableName: INVENTORY_TABLE,
      Key: { id: allocation.id },

      UpdateExpression:
        "SET #quantity = #quantity - :taken",

      ConditionExpression:
        "#quantity >= :taken",

      ExpressionAttributeNames: {
        "#quantity": "quantity"
      },

      ExpressionAttributeValues: {
        ":taken": allocation.quantity
      }
    }
  }));

  // Only an OPEN request can become ASSIGNED.
  transactions.push({
    Update: {
      TableName: REQUESTS_TABLE,
      Key: { id: requestId },

      UpdateExpression:
        "SET #status = :assigned, claimedAt = :claimedAt, claimedBy = :claimedBy",

      ConditionExpression:
        "#status = :open",

      ExpressionAttributeNames: {
        "#status": "status"
      },

      ExpressionAttributeValues: {
        ":open": "Open",
        ":assigned": "Assigned",
        ":claimedAt": claimedAt,
        ":claimedBy": userId
      }
    }
  });

  try {
    await dynamodb.send(
      new TransactWriteCommand({
        TransactItems: transactions
      })
    );

  } catch (error) {
    if (
      error.name === "TransactionCanceledException" ||
      error.name === "ConditionalCheckFailedException"
    ) {
      throw new HttpError(
        409,
        "Stock or request status changed. Refresh and try again."
      );
    }

    throw error;
  }

  return response(200, {
    message: "Delivery claimed successfully.",
    request: {
      ...request,
      status: "Assigned",
      claimedAt,
      claimedBy: userId
    }
  });
}


async function markDelivered(id, user) {
  const requestId = Number(id);

  if (!Number.isSafeInteger(requestId) || requestId <= 0) {
    throw new HttpError(400, "Invalid request ID.");
  }

  const existing = await dynamodb.send(
    new GetCommand({
      TableName: REQUESTS_TABLE,
      Key: { id: requestId }
    })
  );

  if (!existing.Item) {
    throw new HttpError(404, "Shelter request not found.");
  }

  if (existing.Item.status !== "Assigned") {
    throw new HttpError(
      409,
      "Only assigned deliveries can be marked delivered."
    );
  }

  // Only the volunteer who claimed the delivery or an Admin
  // can complete it.
  const isAdmin = user.roles.includes("Admin");

  if (
    !isAdmin &&
    existing.Item.claimedBy !== user.userId
  ) {
    throw new HttpError(
      403,
      "Only the volunteer who claimed this delivery can mark it delivered."
    );
  }

  const deliveredAt = new Date().toISOString();

  try {
    const result = await dynamodb.send(
      new UpdateCommand({
        TableName: REQUESTS_TABLE,
        Key: { id: requestId },

        UpdateExpression:
          "SET #status = :delivered, deliveredAt = :deliveredAt",

        ConditionExpression: isAdmin
          ? "#status = :assigned"
          : "#status = :assigned AND claimedBy = :claimedBy",

        ExpressionAttributeNames: {
          "#status": "status"
        },

        ExpressionAttributeValues: {
          ":assigned": "Assigned",
          ":delivered": "Delivered",
          ":deliveredAt": deliveredAt,
          ...(!isAdmin && {
            ":claimedBy": user.userId
          })
        },

        ReturnValues: "ALL_NEW"
      })
    );

    return response(200, {
      message: "Delivery marked as completed.",
      request: result.Attributes
    });

  } catch (error) {
    if (
      error.name === "ConditionalCheckFailedException"
    ) {
      throw new HttpError(
        409,
        "Request status changed. Refresh and try again."
      );
    }

    throw error;
  }
}


// Main Lambda handler.
export const lambdaHandler = async (event) => {
  try {
    const method = (
      event.requestContext?.http?.method ||
      event.httpMethod ||
      "GET"
    ).toUpperCase();

    const path = (
      event.rawPath ||
      event.path ||
      "/"
    ).replace(/\/+$/, "") || "/";

    if (method === "OPTIONS") {
      return response(200, { message: "OK" });
    }

    if (method === "GET" && path === "/inventory") {
      return await getInventory();
    }

    if (method === "POST" && path === "/inventory") {
      requireRole(event, ["Donor", "Admin"]);
      return await addDonation(event);
    }

    if (method === "GET" && path === "/requests") {
      return await getRequests();
    }

    if (method === "POST" && path === "/requests") {
      requireRole(event, ["ShelterStaff", "Admin"]);
      return await addRequest(event);
    }

    const claimMatch = path.match(
      /^\/requests\/(\d+)\/claim$/
    );

    if (method === "POST" && claimMatch) {
      const user = requireRole(
        event,
        ["Volunteer", "Admin"]
      );

      return await claimRequest(
        claimMatch[1],
        user.userId
      );
    }

    const deliveredMatch = path.match(
      /^\/requests\/(\d+)\/delivered$/
    );

    if (method === "POST" && deliveredMatch) {
      const user = requireRole(
        event,
        ["Volunteer", "Admin"]
      );

      return await markDelivered(
        deliveredMatch[1],
        user
      );
    }

    return response(404, {
      message: "API route not found."
    });

  } catch (error) {
    if (error instanceof HttpError) {
      return response(error.statusCode, {
        message: error.message
      });
    }

    console.error("Blanket Run API error:", error);

    return response(500, {
      message: "An unexpected server error occurred."
    });
  }
};
