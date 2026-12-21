if ("serviceWorker" in navigator && window.isSecureContext) {
  const appBase = new URL("./", document.baseURI);
  const banner = document.querySelector("#pwaUpdateBanner");
  const message = document.querySelector("#pwaUpdateMessage");
  const updateNowButton = document.querySelector("#pwaUpdateNow");
  const updateLaterButton = document.querySelector("#pwaUpdateLater");
  const dismissedKey = `tel_pwa_update_dismissed:${appBase.pathname}`;
  const defaultMessage = "อัปเดตเพื่อใช้งานเวอร์ชันล่าสุด";
  const watchedWorkers = new WeakSet();
  let registration;
  let examInProgress = false;
  let updateRequested = false;
  let activationStarted = false;
  let reloading = false;

  function showUpdateBanner() {
    if (!banner || sessionStorage.getItem(dismissedKey) === "true") return;
    message.textContent = defaultMessage;
    if (updateNowButton) updateNowButton.disabled = false;
    banner.hidden = false;
  }

  function activateWaitingWorker() {
    const waitingWorker = registration && registration.waiting;
    if (!waitingWorker || examInProgress || activationStarted) return;
    activationStarted = true;
    message.textContent = "กำลังอัปเดตเวอร์ชันใหม่...";
    if (updateNowButton) updateNowButton.disabled = true;
    waitingWorker.postMessage({type: "ACTIVATE_UPDATE"});
  }

  updateNowButton?.addEventListener("click", () => {
    updateRequested = true;
    if (examInProgress) {
      message.textContent = "จะอัปเดตหลังจากส่งข้อสอบหรือออกจากหน้าสอบ";
      return;
    }
    activateWaitingWorker();
  });

  updateLaterButton?.addEventListener("click", () => {
    updateRequested = false;
    activationStarted = false;
    if (updateNowButton) updateNowButton.disabled = false;
    sessionStorage.setItem(dismissedKey, "true");
    banner.hidden = true;
  });

  window.addEventListener("teacher-exam-activity-change", event => {
    examInProgress = Boolean(event.detail && event.detail.active);
    if (!examInProgress && updateRequested) {
      message.textContent = "กำลังเตรียมอัปเดตเวอร์ชันใหม่";
      activateWaitingWorker();
    }
  });

  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!updateRequested || reloading) return;
    reloading = true;
    window.location.reload();
  });

  navigator.serviceWorker.register(new URL("service-worker.js", appBase), {
    scope: appBase.pathname,
    updateViaCache: "none"
  }).then(serviceWorkerRegistration => {
    registration = serviceWorkerRegistration;

    function watchInstallingWorker(installingWorker) {
      if (!installingWorker || watchedWorkers.has(installingWorker)) return;
      watchedWorkers.add(installingWorker);
      installingWorker.addEventListener("statechange", () => {
        if (installingWorker.state !== "installed" || !navigator.serviceWorker.controller) return;
        sessionStorage.removeItem(dismissedKey);
        showUpdateBanner();
      });
    }

    registration.addEventListener("updatefound", () => {
      watchInstallingWorker(registration.installing);
    });
    watchInstallingWorker(registration.installing);

    if (registration.waiting && navigator.serviceWorker.controller) {
      showUpdateBanner();
    }

    const checkForUpdates = async () => {
      if (!navigator.onLine || document.visibilityState !== "visible") return;
      try {
        await registration.update();
      } catch (error) {
        console.error("Service worker update check failed:", error);
      }
    };

    checkForUpdates();
    window.addEventListener("online", checkForUpdates);
    document.addEventListener("visibilitychange", checkForUpdates);
  }).catch(error => {
    console.error("Service worker registration failed:", error);
  });
}
