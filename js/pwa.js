const settingsUpdateButton = document.querySelector("#settingsUpdateNow");
const settingsUpdateStatus = document.querySelector("#settingsUpdateStatus");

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

  function setSettingsUpdateStatus(text,isError=false){
    if(!settingsUpdateStatus) return;
    settingsUpdateStatus.textContent = text;
    settingsUpdateStatus.classList.toggle("is-error",isError);
  }

  function showUpdateBanner(){
    if(!banner || sessionStorage.getItem(dismissedKey) === "true") return;
    message.textContent = defaultMessage;
    if(updateNowButton) updateNowButton.disabled = false;
    banner.hidden = false;
  }

  function activateWaitingWorker(){
    const waitingWorker = registration && registration.waiting;
    if(!waitingWorker || examInProgress || activationStarted) return;
    activationStarted = true;
    message.textContent = "กำลังอัปเดตเวอร์ชันใหม่...";
    if(updateNowButton) updateNowButton.disabled = true;
    try{
      waitingWorker.postMessage({type:"ACTIVATE_UPDATE"});
    }catch(error){
      activationStarted = false;
      updateRequested = false;
      if(updateNowButton) updateNowButton.disabled = false;
      setSettingsUpdateStatus(`เริ่มอัปเดตไม่สำเร็จ: ${error.message}`,true);
      console.error("Service worker activation request failed:",error);
    }
  }

  updateNowButton?.addEventListener("click",()=>{
    updateRequested = true;
    if(examInProgress){
      message.textContent = "จะอัปเดตหลังจากส่งข้อสอบหรือจบการฝึก";
      return;
    }
    activateWaitingWorker();
  });

  updateLaterButton?.addEventListener("click",()=>{
    updateRequested = false;
    activationStarted = false;
    if(updateNowButton) updateNowButton.disabled = false;
    sessionStorage.setItem(dismissedKey,"true");
    banner.hidden = true;
    setSettingsUpdateStatus("เลื่อนการอัปเดตไว้แล้ว");
  });

  window.addEventListener("teacher-exam-activity-change",event=>{
    examInProgress = Boolean(event.detail && event.detail.active);
    if(!examInProgress && updateRequested){
      message.textContent = "กำลังเตรียมอัปเดตเวอร์ชันใหม่";
      activateWaitingWorker();
    }
  });

  navigator.serviceWorker.addEventListener("controllerchange",()=>{
    if(!updateRequested || reloading) return;
    reloading = true;
    window.location.reload();
  });

  navigator.serviceWorker.register(new URL("service-worker.js",appBase),{
    scope: appBase.pathname,
    updateViaCache: "none"
  }).then(serviceWorkerRegistration=>{
    registration = serviceWorkerRegistration;

    function watchInstallingWorker(installingWorker){
      if(!installingWorker || watchedWorkers.has(installingWorker)) return;
      watchedWorkers.add(installingWorker);
      installingWorker.addEventListener("statechange",()=>{
        if(installingWorker.state !== "installed") return;
        if(!navigator.serviceWorker.controller){
          if(updateRequested) updateRequested = false;
          return;
        }
        sessionStorage.removeItem(dismissedKey);
        showUpdateBanner();
        if(updateRequested){
          setSettingsUpdateStatus(examInProgress
            ? "พบเวอร์ชันใหม่แล้ว จะรอจนกว่าจะจบการฝึก"
            : "กำลังติดตั้งเวอร์ชันใหม่");
          activateWaitingWorker();
        }
      });
    }

    registration.addEventListener("updatefound",()=>{
      watchInstallingWorker(registration.installing);
    });
    watchInstallingWorker(registration.installing);

    if(registration.waiting && navigator.serviceWorker.controller){
      showUpdateBanner();
    }

    const checkForUpdates = async(userInitiated=false)=>{
      if(!navigator.onLine){
        if(userInitiated) setSettingsUpdateStatus("เชื่อมต่ออินเทอร์เน็ตก่อนตรวจสอบอัปเดต");
        return;
      }
      try{
        await registration.update();
        if(registration.waiting && navigator.serviceWorker.controller){
          if(userInitiated){
            updateRequested = true;
            sessionStorage.removeItem(dismissedKey);
          }
          showUpdateBanner();
          if(userInitiated){
            setSettingsUpdateStatus(examInProgress
              ? "พบเวอร์ชันใหม่แล้ว จะอัปเดตเมื่อจบการฝึก"
              : "พบเวอร์ชันใหม่ กำลังอัปเดต");
            activateWaitingWorker();
          }
          return;
        }
        if(registration.installing){
          if(userInitiated){
            updateRequested = true;
            setSettingsUpdateStatus("พบเวอร์ชันใหม่ กำลังดาวน์โหลดและเตรียมติดตั้ง");
          }
          return;
        }
        if(userInitiated){
          updateRequested = false;
          setSettingsUpdateStatus("คุณใช้ Teacher Exam Lab เวอร์ชันล่าสุดแล้ว");
        }
      }catch(error){
        if(userInitiated){
          updateRequested = false;
          setSettingsUpdateStatus(`ตรวจสอบอัปเดตไม่สำเร็จ: ${error.message}`,true);
        }
        console.error("Service worker update check failed:",error);
      }
    };

    if(settingsUpdateButton){
      settingsUpdateButton.disabled = false;
      setSettingsUpdateStatus("พร้อมตรวจสอบและติดตั้งเวอร์ชันล่าสุด");
      settingsUpdateButton.addEventListener("click",async()=>{
        settingsUpdateButton.disabled = true;
        setSettingsUpdateStatus("กำลังตรวจสอบเวอร์ชันล่าสุด...");
        await checkForUpdates(true);
        settingsUpdateButton.disabled = false;
      });
    }

    checkForUpdates();
    window.addEventListener("online",()=>checkForUpdates());
    document.addEventListener("visibilitychange",()=>{
      if(document.visibilityState === "visible") checkForUpdates();
    });
  }).catch(error=>{
    setSettingsUpdateStatus(`เชื่อมต่อระบบอัปเดตไม่สำเร็จ: ${error.message}`,true);
    console.error("Service worker registration failed:",error);
  });
}else{
  if(settingsUpdateButton) settingsUpdateButton.disabled = true;
  if(settingsUpdateStatus) settingsUpdateStatus.textContent = "เบราว์เซอร์นี้ไม่รองรับ Service Worker หรือไม่ได้เปิดผ่าน HTTPS";
}
