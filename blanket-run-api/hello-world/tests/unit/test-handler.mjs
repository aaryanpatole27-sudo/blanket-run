
import { lambdaHandler } from "../../app.mjs";
import { expect } from "chai";

async function invoke(method, path, body) {
  return lambdaHandler({
    version: "2.0",
    rawPath: path,
    requestContext: {
      http: { method }
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    isBase64Encoded: false
  });
}

describe("Blanket Run API", function () {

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

  it("rejects an invalid donation category", async () => {
    const result = await invoke("POST", "/inventory", {
      name: "Test Donation Centre",
      category: "Food",
      quantity: 10,
      location: "Pune"
    });

    expect(result.statusCode).to.equal(400);
  });

  it("rejects an invalid shelter request quantity", async () => {
    const result = await invoke("POST", "/requests", {
      shelter: "Test Shelter",
      category: "Blankets",
      quantity: 0,
      location: "Pune"
    });

    expect(result.statusCode).to.equal(400);
  });

  it("returns 404 for a nonexistent shelter request", async () => {
    const result = await invoke("POST", "/requests/999999/claim");

    expect(result.statusCode).to.equal(404);
  });

  it("prevents an Open request from being marked delivered", async () => {
    const result = await invoke("POST", "/requests/101/delivered");

    expect(result.statusCode).to.equal(409);
  });

  it("supports browser OPTIONS requests", async () => {
    const result = await invoke("OPTIONS", "/inventory");

    expect(result.statusCode).to.equal(200);
  });

});
