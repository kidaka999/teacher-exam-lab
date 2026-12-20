if ("serviceWorker" in navigator && window.isSecureContext) {
  const appBase = new URL("./", document.baseURI);
  navigator.serviceWorker.register(new URL("service-worker.js", appBase), {
    scope: appBase.pathname
  }).catch(error => {
    console.error("Service worker registration failed:", error);
  });
}
