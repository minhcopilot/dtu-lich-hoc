const assert = require("node:assert/strict");
const {before, after, test} = require("node:test");
const {createServer} = require("node:http");
const {readFileSync} = require("node:fs");
const {chromium} = require("playwright");

const key = "dtu-lich-hoc:202602";
const courses = ["CUL 379", "CHI 231"].map((code, i) => ({
  code, name: code, sections: [{
    name: code + " A", code: code.replace(" ", "") + "202602099", teacher: "Teacher",
    times: [], rooms: [], seats: i === 1 ? 2 : 0, status: i === 1 ? "" : "Hết chỗ"
  }]
}));
const server = createServer((req, res) => {
  const file = new URL(req.url, "http://localhost").pathname.split("/").pop() || "index.html";
  if (file === "schedule.json") return res.end(JSON.stringify({updated: new Date(), courses}));
  if (!["index.html", "board.js", "style.css", "notifications-sw.js"].includes(file)) {
    return res.writeHead(404).end();
  }
  res.setHeader("Content-Type", file.endsWith(".js") ? "text/javascript" : file.endsWith(".css") ? "text/css" : "text/html");
  res.end(readFileSync(__dirname + "/site/" + file));
});
let browser;
before(async () => {
  // The headless shell reports Notification.permission as denied even after a grant.
  browser = await chromium.launch({channel: "chromium"});
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
});
after(async () => {
  await browser?.close();
  server.close();
});

async function board(t, options = {}) {
  const page = await browser.newPage();
  t.after(() => page.close());
  page.setDefaultTimeout(3500);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  await page.addInitScript(({key, courses, options}) => {
    if (options.saved && !localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(options.saved));
    window.sent = [];
    window.requests = 0;
    if (options.unsupported) delete window.Notification;
    else if (!options.native) window.Notification = class {
      static permission = options.permission || "default";
      static async requestPermission() {
        if (!navigator.userActivation.isActive) throw Error("Expected a user gesture");
        window.requests++;
        return this.permission = options.answer || "granted";
      }
      constructor() { throw Error("Expected a service worker"); }
    };
    ServiceWorkerRegistration.prototype.showNotification = async function(title, details) {
      window.sent.push({title, ...details});
    };
    window.EventSource = class {
      constructor() { window.feed = this; }
      close() { this.closed = true; }
    };
    let revision = 0;
    window.scan = seats => {
      courses.forEach((course, i) => Object.assign(course.sections[0], {
        seats: seats[i], status: seats[i] ? "" : "Hết chỗ"
      }));
      window.feed.onmessage({data: JSON.stringify({revision: ++revision, updated: new Date(), courses})});
    };
  }, {key, courses, options});
  const origin = "http://127.0.0.1:" + server.address().port;
  if (options.native) await page.context().grantPermissions(["notifications"], {origin});
  await page.goto(origin + "/dtu-lich-hoc/");
  await page.waitForSelector("#rows .track");
  return page;
}

test("retired courses stay out of saved selections and live alerts", async t => {
  const page = await board(t, {saved: ["POS351", "CUL379", "POS351202602005"], permission: "granted"});
  assert.equal(await page.locator("#featured button").count(), 2);
  assert.equal(await page.locator("#POS351").count(), 0);
  assert.equal(await page.locator("header .portal").getAttribute("href"),
    "https://mydtu.duytan.edu.vn/sites/index.aspx?p=home_registeredall&semesterid=96&yearid=94");
  await page.evaluate(() => {
    scan([0, 0]);
    scan([0, 1]);
  });
  await page.click("#edit");
  assert.equal(await page.locator("#codes").inputValue(), "CUL379");
  await page.fill("#codes", "POS351");
  await page.click("#watchlist .portal");
  assert.match(await page.locator("#invalid").innerText(), /Chỉ hỗ trợ CUL 379 và CHI 231/);
  assert.equal(await page.evaluate(() => sent.length), 0);
});

test("one gesture enables all courses, only new openings trigger, including in a hidden tab", async t => {
  const page = await board(t);
  assert.equal(await page.locator('.track[aria-pressed="true"]').count(), 2);
  assert.equal(await page.evaluate(() => requests), 0);
  await page.click("#notify");
  assert.equal(await page.evaluate(() => requests), 1);
  await page.click("#CHI231");
  await page.evaluate(() => {
    scan([0, 3]);
    Object.defineProperty(document, "hidden", {value: true});
    document.dispatchEvent(new Event("visibilitychange"));
    if (feed.closed) throw Error("Lost background stream");
    scan([1, 3]);
    scan([2, 3]);
  });
  await page.waitForFunction(() => sent.length > 0);
  assert.equal(await page.evaluate(() => sent.length), 1);
  assert.match(await page.evaluate(() => sent[0].body), /CUL379202602099/);
  await page.evaluate(() => { scan([0, 3]); scan([1, 3]); });
  await page.waitForFunction(() => sent.length === 2);
});

test("custom choices survive, fallback cannot reset live state, and muting persists", async t => {
  const page = await board(t, {saved: [courses[0].sections[0].code], permission: "granted"});
  assert.equal(await page.locator('.track[aria-pressed="true"]').count(), 1);
  await page.evaluate(() => {
    scan([1, 0]);
    feed.onerror();
  });
  await page.click("#refresh");
  await page.evaluate(() => { scan([1, 0]); scan([0, 0]); scan([2, 0]); });
  await page.waitForFunction(() => sent.length > 0);
  assert.equal(await page.evaluate(() => sent.length), 1);
  await page.click("#watch-all");
  assert.equal(await page.locator('.track[aria-pressed="true"]').count(), 2);
  await page.click("#notify");
  await page.reload();
  await page.waitForSelector("#rows .track");
  assert.equal(await page.locator('.track[aria-pressed="true"]').count(), 2);
  assert.equal(await page.locator("#notify").innerText(), "Bật thông báo");
  assert.equal(await page.evaluate(() => requests), 0);
});

test("denial gives instructions without asking again or changing an empty list", async t => {
  const page = await board(t, {saved: [], answer: "denied"});
  await page.click("#notify");
  assert.match(await page.locator("#alert-status").innerText(), /bị chặn/i);
  assert.equal(await page.evaluate(() => requests), 1);
  assert.equal(await page.locator('.track[aria-pressed="true"]').count(), 0);
  assert.equal(await page.locator("#notify").isVisible(), false);
});

test("pre-granted browser permission respects individual opt-outs and works on a narrow screen", async t => {
  const page = await board(t, {native: true});
  await page.setViewportSize({width: 360, height: 740});
  assert.equal(await page.locator("#notify").isVisible(), true);
  assert.equal(await page.locator("#notify").innerText(), "Tắt thông báo");
  await page.locator(".track").first().click();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
  await page.evaluate(() => { scan([0, 0]); scan([1, 1]); });
  await page.waitForFunction(() => sent.length > 0);
  assert.equal(await page.evaluate(() => sent.length), 1);
  assert.match(await page.evaluate(() => sent[0].body), /CHI231202602099/);
});

test("dismissing the prompt keeps notifications off and permits a later retry", async t => {
  const page = await board(t, {answer: "default"});
  await page.click("#notify");
  assert.equal(await page.locator("#notify").innerText(), "Bật thông báo");
  await page.evaluate(() => { scan([0, 0]); scan([1, 1]); });
  assert.deepEqual(await page.evaluate(() => [requests, sent.length]), [1, 0]);
});

test("unsupported browsers still show the board and an alternative", async t => {
  const page = await board(t, {unsupported: true});
  assert.match(await page.locator("#alert-status").innerText(), /Telegram/);
  assert.equal(await page.locator("#notify").isVisible(), false);
  assert.equal(await page.locator('.track[aria-pressed="true"]').count(), 2);
});
