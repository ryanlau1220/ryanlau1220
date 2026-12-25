import { check, group, sleep } from "k6";
import http from "k6/http";

const pages = [
  { app: "portfolio", url: __ENV.PORTFOLIO_URL || "http://127.0.0.1:3000/" },
  { app: "diary", url: __ENV.DIARY_URL || "http://127.0.0.1:3001/" },
  { app: "docs", url: __ENV.DOCS_URL || "http://127.0.0.1:3003/" },
];

export const options = {
  vus: 2,
  duration: "15s",
  thresholds: { checks: ["rate==1"] },
};

export default function () {
  for (const { app, url } of pages) {
    group(app, () => {
      const response = http.get(url, { tags: { app, name: app }, timeout: "10s" });
      check(response, { "HTML page returns HTTP 200": ({ status }) => status === 200 }, { app });
    });
  }
  sleep(0.5);
}
