module.exports = {
  ci: {
    collect: {
      numberOfRuns: 3,
      url: ["http://127.0.0.1:3310/", "http://127.0.0.1:3311/", "http://127.0.0.1:3313/"],
      settings: {
        onlyCategories: ["performance"],
        chromeFlags: "--no-sandbox --disable-dev-shm-usage",
        maxWaitForLoad: 30000,
      },
    },
    upload: { target: "filesystem" },
  },
};
