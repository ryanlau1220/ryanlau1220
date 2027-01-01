module.exports = {
  ci: {
    collect: {
      numberOfRuns: 3,
      url: ["http://127.0.0.1:3310/", "http://127.0.0.1:3311/", "http://127.0.0.1:3313/"],
      settings: {
        onlyCategories: ["performance", "accessibility", "best-practices", "seo"],
        chromeFlags: "--no-sandbox --disable-dev-shm-usage",
        maxWaitForLoad: 30000,
      },
    },
    assert: {
      assertions: {
        "categories:accessibility": ["error", { minScore: 0.9, aggregationMethod: "median" }],
        "categories:best-practices": ["error", { minScore: 0.9, aggregationMethod: "median" }],
        "categories:seo": ["error", { minScore: 0.9, aggregationMethod: "median" }],
      },
    },
    upload: { target: "filesystem" },
  },
};
